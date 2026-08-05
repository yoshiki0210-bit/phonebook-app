// 匯入流程:讀檔 → 依副檔名分流解析 → 決定 id 與分類 → 只覆蓋 contacts。
// stats 與 overrides 一律不碰,否則使用者累積的常用度與手動修改會一夕歸零。

import { idPhone } from "./phone.js";
import { decodeBytes, parseVCard } from "./vcard.js";
import { parseGoogleCsv } from "./csv.js";
import { CONTACTS, replaceAll } from "./db.js";

export const CATEGORIES = ["家人", "同事", "業主", "下包", "其他"];

/**
 * 手機上的「群組」對應到分類。對不到的一律「其他」,
 * 不要拿姓名或公司名去猜 —— 猜錯的成本高於讓使用者手動點一次。
 */
const GROUP_RULES = [
  [/家人|家族|家庭|family/i, "家人"],
  [/同事|公司|同仁|work|colleague/i, "同事"],
  [/業主|客戶|甲方|client|customer/i, "業主"],
  [/下包|協力|包商|廠商|vendor/i, "下包"],
];

function categoryOf(categories = []) {
  const joined = categories.join(",");
  for (const [re, cat] of GROUP_RULES) if (re.test(joined)) return cat;
  return "其他";
}

/**
 * id 用正規化後的電話,因為姓名會重複、也會被改,電話才是穩定的識別。
 * 撞號時加序號保留兩筆 —— 夫妻共用、公司總機很常見,直接覆蓋會默默弄丟人。
 * 完全沒電話的另外給一組鍵,不然這種聯絡人整批進不來。
 */
function assignIds(raw) {
  const used = new Map();
  return raw.map((c, i) => {
    let base = idPhone(c.phones);
    if (!base) base = `n:${c.name || "無名"}:${i}`;

    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    const id = n === 1 ? base : `${base}#${n}`;

    return { ...c, id, dupOf: n === 1 ? null : base };
  });
}

/** 解析結果 → 要寫進 contacts store 的形狀。 */
function toRecords(raw) {
  return assignIds(raw).map((c) => ({
    id: c.id,
    name: c.name || "",
    phones: c.phones,
    category: categoryOf(c.categories),
    org: c.org || "",
    note: c.note || "",
    emails: c.emails || [],
    // 同一支號碼底下還有別人時記著,詳細頁要提示
    sharesPhoneWith: c.dupOf,
    // 注音/拼音索引與筆畫在階段四才建
    searchKeys: null,
    strokeKey: null,
  }));
}

/**
 * 先看內容再看副檔名。
 * 從 Google Drive 選的檔常常拿不到副檔名(或被改成別的),只信檔名會判錯格式。
 */
export async function parseFile(file) {
  const buffer = await file.arrayBuffer();
  const text = decodeBytes(buffer);

  const looksVcard = /BEGIN:VCARD/i.test(text);
  const looksCsv = /^[^\n]*,[^\n]*\n/.test(text) && /Phone|Name|E-mail|姓名|電話/i.test(text.slice(0, 2000));

  let kind;
  if (looksVcard) kind = "vcf";
  else if (looksCsv || /\.csv$/i.test(file.name)) kind = "csv";
  else {
    throw new Error(
      `這個檔看起來不是通訊錄(${file.name || "沒有檔名"},${Math.round(file.size / 1024)} KB)。` +
      `vcf 檔裡面應該要有 BEGIN:VCARD。`
    );
  }

  const raw = kind === "csv" ? parseGoogleCsv(text) : parseVCard(text);
  return { kind, records: toRecords(raw.filter((c) => c.name || c.phones.length)) };
}

/** 整批覆蓋 contacts。這裡刻意只碰一個 store。 */
export async function commitImport(records) {
  await replaceAll(CONTACTS, records);
  return records.length;
}

/** 匯入前給使用者看的摘要。 */
export function summarize(records) {
  const withTel = records.filter((r) => r.phones.length).length;
  const shortCodes = records.filter((r) => r.phones.some((p) => /^[678]\d{6}$/.test(p.value))).length;
  const dups = records.filter((r) => r.sharesPhoneWith).length;
  const byCat = {};
  for (const c of CATEGORIES) byCat[c] = records.filter((r) => r.category === c).length;
  return { total: records.length, withTel, shortCodes, dups, byCat };
}
