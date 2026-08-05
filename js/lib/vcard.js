// vCard(.vcf)解析。三星手機的聯絡人 App 直接匯出的就是這種格式。
//
// 三個一定要處理的坑,少一個就會出現「有些人名字是亂碼或空的」:
//   1. 規格折行 —— 超過 75 字元會換行,續行以空白或 tab 開頭
//   2. QUOTED-PRINTABLE 的軟換行 —— 整行以 = 結尾表示下一行接續(跟折行是兩回事)
//   3. QUOTED-PRINTABLE 編碼 —— 中文會變成 =E7=8E=8B 這種,要先解碼

import { normalizePhone } from "./phone.js";

/**
 * 先當 UTF-8 讀;替換字元太多就改用 BIG5 重試(舊機或舊備份會是 BIG5)。
 */
export function decodeBytes(buffer) {
  const utf8 = new TextDecoder("utf-8").decode(buffer);
  const bad = (utf8.match(/�/g) || []).length;
  if (bad > 0 && bad / Math.max(utf8.length, 1) > 0.002) {
    try {
      return new TextDecoder("big5").decode(buffer);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

/** 把折行與 QP 軟換行都接回去,還原成一行一個欄位。 */
export function unfold(text) {
  const raw = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const line = raw[i];
    if (out.length && /^[ \t]/.test(line)) {
      out[out.length - 1] += line.slice(1);   // 規格折行
      continue;
    }
    out.push(line);
    // QP 軟換行:以 = 結尾就把下一行整條接上來
    let last = out.length - 1;
    while (
      /ENCODING=QUOTED-PRINTABLE/i.test(out[last]) &&
      out[last].endsWith("=") &&
      i + 1 < raw.length
    ) {
      i += 1;
      out[last] = out[last].slice(0, -1) + raw[i];
    }
  }
  return out;
}

/** =E7=8E=8B → 王。charset 沒給就當 UTF-8。 */
export function decodeQuotedPrintable(value, charset) {
  const bytes = [];
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(value.slice(i + 1, i + 3))) {
      bytes.push(parseInt(value.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(value.charCodeAt(i) & 0xff);
    }
  }
  try {
    return new TextDecoder(charset || "utf-8").decode(new Uint8Array(bytes));
  } catch {
    return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
  }
}

/** NAME;PARAM=VAL:value —— 值裡面可能有冒號,所以只切第一個。 */
function parseLine(line) {
  const colon = line.indexOf(":");
  if (colon < 0) return null;

  const head = line.slice(0, colon);
  let value = line.slice(colon + 1);

  const segs = head.split(";");
  const name = segs[0].toUpperCase();
  const params = {};
  for (const seg of segs.slice(1)) {
    const eq = seg.indexOf("=");
    if (eq < 0) {
      // TYPE= 可以省略,例如 TEL;CELL:
      (params.TYPE ||= []).push(seg.toUpperCase());
    } else {
      const k = seg.slice(0, eq).toUpperCase();
      const v = seg.slice(eq + 1);
      if (k === "TYPE") (params.TYPE ||= []).push(...v.toUpperCase().split(","));
      else params[k] = v;
    }
  }

  if (/QUOTED-PRINTABLE/i.test(params.ENCODING || "")) {
    value = decodeQuotedPrintable(value, params.CHARSET);
  }
  // 規格的跳脫字元
  value = value.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\");

  return { name, params, value };
}

const TEL_LABELS = [
  [/CELL|MOBILE/, "手機"],
  [/WORK/, "公司"],
  [/HOME/, "住家"],
  [/MAIN/, "總機"],
  [/FAX/, "傳真"],
  [/PAGER/, "呼叫器"],
];

function telLabel(types = []) {
  const joined = types.join(",");
  for (const [re, label] of TEL_LABELS) if (re.test(joined)) return label;
  return "其他";
}

/** N 欄是 姓;名;中間名;稱謂;後綴 —— 中文不加空白直接接起來。 */
function nameFromN(value) {
  const [last = "", first = "", middle = ""] = value.split(";");
  return [last, middle, first].map((s) => s.trim()).filter(Boolean).join("");
}

/**
 * 解析整份 vcf,回傳原始聯絡人陣列。
 * 這裡只負責「把檔案讀對」,分類與 id 的決定交給 import.js。
 */
export function parseVCard(text) {
  const contacts = [];
  let cur = null;

  for (const line of unfold(text)) {
    const t = line.trim();
    if (!t) continue;

    if (/^BEGIN:VCARD$/i.test(t)) {
      cur = { name: "", fn: "", n: "", nickname: "",
              phones: [], emails: [], org: "", note: "", categories: [] };
      continue;
    }
    if (/^END:VCARD$/i.test(t)) {
      if (cur) {
        // 暱稱是最後一道防線:三星匯出的檔裡有一大批人只有暱稱沒有姓名欄,
        // 少了這一步他們會整批變成無名氏
        cur.name = cur.fn || nameFromN(cur.n) || cur.nickname || "";
        contacts.push(cur);
      }
      cur = null;
      continue;
    }
    if (!cur) continue;

    const f = parseLine(line);
    if (!f) continue;

    switch (f.name) {
      case "FN":
        cur.fn = f.value.trim();
        break;
      case "N":
        cur.n = f.value;
        break;
      case "TEL": {
        const value = normalizePhone(f.value);
        if (value && !cur.phones.some((p) => p.value === value)) {
          cur.phones.push({ label: telLabel(f.params.TYPE), value });
        }
        break;
      }
      case "EMAIL":
        if (f.value.trim()) cur.emails.push(f.value.trim());
        break;
      case "ORG":
        // ORG 是 公司;部門,只取公司
        cur.org = f.value.split(";")[0].trim();
        break;
      case "NOTE":
        cur.note = f.value.trim();
        break;
      case "CATEGORIES":
        cur.categories = f.value.split(",").map((s) => s.trim()).filter(Boolean);
        break;
      case "NICKNAME":
        cur.nickname = f.value.trim();
        break;
      case "X-ANDROID-CUSTOM": {
        // 三星把暱稱塞在這裡:vnd.android.cursor.item/nickname;值;;;…
        const parts = f.value.split(";");
        if (/\/nickname$/i.test(parts[0]) && parts[1]) cur.nickname = parts[1].trim();
        break;
      }
      default:
        break;
    }
  }

  return contacts;
}
