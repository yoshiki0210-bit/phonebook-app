// 把三個 store 疊成畫面要用的一份清單。
// 疊法:匯入的資料打底,使用者改過的蓋上去,統計掛旁邊。使用者改過的永遠贏。

import { CONTACTS, STATS, OVERRIDES, getAll, put, putMany } from "./lib/db.js";
import { primaryPhone, sortByDialOrder } from "./lib/phone.js";

/** 業主的公司名一律取前兩字當鍵,免得「詮宏工程」跟「詮宏企業」被當成兩家。 */
export const orgKey = (org) => (org ? String(org).slice(0, 2) : "");

/** 清單左格顯示的兩個字:業主秀公司,其餘秀分類。 */
export function tagText(c) {
  if (c.category === "業主" && c.org) return orgKey(c.org);
  return c.category || "其他";
}

/** 只挑有值的欄位覆蓋,才不會讓 override 裡沒填的欄位把原資料清成空白。 */
function overlay(base, ov) {
  if (!ov) return { ...base };
  const out = { ...base };
  for (const [k, v] of Object.entries(ov)) {
    if (k === "id" || v === undefined || v === null || v === "") continue;
    out[k] = v;
  }
  return out;
}

export async function loadAll() {
  const [contacts, stats, overrides] = await Promise.all([
    getAll(CONTACTS),
    getAll(STATS),
    getAll(OVERRIDES),
  ]);

  const statById = new Map(stats.map((s) => [s.id, s]));
  const ovById = new Map(overrides.map((o) => [o.id, o]));
  const seen = new Set();
  const out = [];

  const build = (base, ov) => {
    const c = overlay(base, ov);
    const st = statById.get(c.id) || {};
    const phones = sortByDialOrder(c.phones || []);
    return {
      ...c,
      phones,
      primary: primaryPhone(phones, c.preferredPhone),
      callCount: st.callCount || 0,
      lastCalled: st.lastCalled || 0,
      pinned: !!st.pinned,
    };
  };

  for (const base of contacts) {
    const ov = ovById.get(base.id);
    if (ov && ov.deleted) continue;
    seen.add(base.id);
    out.push(build(base, ov));
  }

  // 使用者自己在 App 裡新增的人,匯入的資料裡沒有,要單獨補進來
  for (const ov of overrides) {
    if (seen.has(ov.id) || ov.deleted || !ov.addedByUser) continue;
    out.push(build({ id: ov.id, phones: [], category: "其他" }, ov));
  }

  return out;
}

/** 使用者的修改一律寫這裡,匯入不會碰到。 */
export async function saveOverride(patch) {
  const existing = (await getAll(OVERRIDES)).find((o) => o.id === patch.id);
  await put(OVERRIDES, { ...(existing || {}), ...patch });
}

/** 批次歸類。關鍵字是使用者自己下的、名單也是他看過才按的,不是程式在猜。 */
export async function setCategoryMany(ids, category, org) {
  const existing = new Map((await getAll(OVERRIDES)).map((o) => [o.id, o]));
  const items = ids.map((id) => ({
    ...(existing.get(id) || { id }),
    id,
    category,
    ...(category === "業主" ? { org: org || "" } : {}),
  }));
  await putMany(OVERRIDES, items);
}

/**
 * 使用者自己在 App 裡加的人。id 用 u: 開頭,不會跟匯入的號碼撞。
 * 後面要接一段亂數:只用時間戳的話,連續加兩個人會落在同一毫秒,
 * 第二個直接把第一個蓋掉,而且不會報錯。
 */
export async function addContact(data) {
  const id = `u:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await put(OVERRIDES, { id, addedByUser: true, ...data });
  return id;
}

/** 刪除。匯入來的只是標記隱藏,重匯時仍然不會冒出來。 */
export async function removeContact(id) {
  await saveOverride({ id, deleted: true });
}

/** 最近撥出:只算這個 App 裡按過的,系統通話記錄讀不到。 */
export async function recentDials(limit = 50) {
  const stats = (await getAll(STATS)).filter((s) => s.lastCalled);
  stats.sort((a, b) => b.lastCalled - a.lastCalled);
  return stats.slice(0, limit);
}

/**
 * 撥號時累加。這只算「在這個 App 裡按過幾次撥號」——
 * 網頁沒有權限讀 Android 的通話記錄,不要把它說成通話次數。
 */
export async function bumpDial(id) {
  const stats = await getAll(STATS);
  const cur = stats.find((s) => s.id === id) || { id, callCount: 0, pinned: false };
  await put(STATS, { ...cur, callCount: (cur.callCount || 0) + 1, lastCalled: Date.now() });
}

export async function togglePin(id) {
  const stats = await getAll(STATS);
  const cur = stats.find((s) => s.id === id) || { id, callCount: 0 };
  await put(STATS, { ...cur, pinned: !cur.pinned });
  return !cur.pinned;
}

/** 釘選最上面 → 常用度多的在前 → 都一樣時照姓名(筆畫排序在階段四接上)。 */
export function sortContacts(list) {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    if (b.callCount !== a.callCount) return b.callCount - a.callCount;
    // 打不了的排後面:這是電話簿,沒號碼的人擋在前面沒有意義
    const ap = !a.primary, bp = !b.primary;
    if (ap !== bp) return ap ? 1 : -1;
    // 叫不出名字的再往後,不然一開啟就是一排「(未命名)」
    const an = !a.name, bn = !b.name;
    if (an !== bn) return an ? 1 : -1;
    return String(a.name).localeCompare(String(b.name), "zh-Hant");
  });
}
