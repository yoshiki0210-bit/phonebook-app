// Google 通訊錄匯出的 CSV。欄位有 80 幾欄,實際有資料的通常不到十欄。
// vcf 才是主力,這裡是相容選項。

import { normalizePhone } from "./phone.js";

/** 逗號分隔、雙引號跳脫的標準格式,值裡面可能含逗號與換行。 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  const src = text.replace(/^﻿/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; }
        else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }

  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Google 的多值分隔符是 :::,順手清掉控制字元。 */
function clean(s) {
  return String(s || "")
    .replace(/ ::: | :::|::: |:::/g, " / ")
    .replace(/[\u0000-\u001F\uFFFD]/g, "")
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .trim();
}

/**
 * 轉成跟 parseVCard 一樣的形狀,後面的流程就不用管來源是哪一種。
 * 欄名靠表頭動態找,不寫死欄號 —— Google 改版時欄序會變。
 */
export function parseGoogleCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];

  const header = rows[0].map((h) => h.trim());
  const idx = (name) => header.findIndex((h) => h.toLowerCase() === name.toLowerCase());
  const at = (row, name) => {
    const i = idx(name);
    return i >= 0 ? clean(row[i]) : "";
  };
  /** Phone 1 - Value、E-mail 2 - Value 這種一組一組的欄位。 */
  const series = (row, prefix, max = 6) => {
    const out = [];
    for (let n = 1; n <= max; n++) {
      const value = at(row, `${prefix} ${n} - Value`);
      const label = at(row, `${prefix} ${n} - Label`) || at(row, `${prefix} ${n} - Type`);
      if (value) out.push({ label, value });
    }
    return out;
  };

  const contacts = [];
  for (const row of rows.slice(1)) {
    const full = ["Last Name", "Middle Name", "First Name"]
      .map((c) => at(row, c))
      .filter(Boolean)
      .join("");
    const name = full || at(row, "File As") || at(row, "Name") || at(row, "Nickname");

    const phones = [];
    for (const p of series(row, "Phone")) {
      // 一格裡可能塞了好幾支,用 / 分開
      for (const one of p.value.split("/")) {
        const value = normalizePhone(one);
        if (value && !phones.some((x) => x.value === value)) {
          phones.push({ label: p.label || "其他", value });
        }
      }
    }

    const labels = at(row, "Labels") || at(row, "Group Membership");
    const categories = labels
      .split("/")
      .map((s) => s.replace("* myContacts", "").trim())
      .filter(Boolean);

    if (!name && !phones.length) continue;   // 空殼資料留著沒意義

    contacts.push({
      name,
      phones,
      emails: series(row, "E-mail", 3).map((e) => e.value),
      org: at(row, "Organization Name"),
      note: at(row, "Notes"),
      categories,
    });
  }

  return contacts;
}
