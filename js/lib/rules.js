// 使用者自己講的記法。只有他明講過的才放進來,不要自己加規則。
//
//   業主 —— 名字裡直接寫公司名(詮宏 / 漢威 / 帆宣 / 精誠)
//   同事 —— 含「亞昌」
//   下包 —— 名字第一個字是「工」
//   家人 —— 沒有規則,他說自己點
//
// 兩個地方會用到:分類整理頁的快速規則按鈕、新增聯絡人時自動帶入分類。

export const PRESETS = [
  { key: "工", label: "開頭是「工」", category: "下包", org: "",
    test: (h, name) => name.startsWith("工") },
  { key: "詮宏", label: "詮宏", category: "業主", org: "詮宏", test: (h) => h.includes("詮宏") },
  { key: "漢威", label: "漢威", category: "業主", org: "漢威", test: (h) => h.includes("漢威") },
  { key: "帆宣", label: "帆宣", category: "業主", org: "帆宣", test: (h) => h.includes("帆宣") },
  { key: "精誠", label: "精誠", category: "業主", org: "精誠", test: (h) => h.includes("精誠") },
  { key: "亞昌", label: "亞昌", category: "同事", org: "", test: (h) => h.includes("亞昌") },
];

/** 拿來比對的字串:姓名 + 公司 + 備註。 */
export const haystack = (c) => `${c.name || ""} ${c.org || ""} ${c.note || ""}`;

export const matchPreset = (p, c) => p.test(haystack(c), String(c.name || ""));

/**
 * 依規則判斷分類。對不到就回 null —— 不要猜,讓它留在「其他」。
 * 規則之間目前不重疊(實測 2075 筆,零筆同時符合兩條),先命中的優先。
 */
export function guessCategory(c) {
  for (const p of PRESETS) {
    if (matchPreset(p, c)) return { category: p.category, org: p.org, by: p.label };
  }
  return null;
}
