// 電話號碼的唯一入口。匯入、比對、顯示都只能用這裡的函式,
// 不要在別的檔案各寫一份正規化,否則遲早會出現「同一支號碼比不出來」。

/**
 * 去掉所有非數字,並把國碼換回 0 開頭。
 * +886-912-345-678 / 0912 345 678 / (02)2345-6789 都會歸到同一種寫法。
 */
export function normalizePhone(raw) {
  let s = String(raw || "").replace(/[^\d+]/g, "");
  if (s.startsWith("+886")) s = "0" + s.slice(4);
  else if (s.startsWith("886") && s.length >= 11) s = "0" + s.slice(3);
  return s.replace(/\D/g, "");
}

/**
 * 簡碼:正好 7 碼且開頭是 6/7/8。
 * 它其實是一種手機號,在工地比 09 開頭還常用,所以撥號優先序排第一。
 * 沒帶區碼的市話也長這樣,會被一起認成簡碼 —— 這是講好的取捨,
 * 認錯的自己進詳細頁改優先順位就好。
 */
export const isShortCode = (digits) => /^[678]\d{6}$/.test(digits);

/** 09 開頭十碼的手機。 */
export const isMobile = (digits) => /^09\d{8}$/.test(digits);

/** 撥號優先序:簡碼 → 09 手機 → 其他(市話這類要打時再進詳細頁點)。 */
export function dialRank(digits) {
  if (isShortCode(digits)) return 0;
  if (isMobile(digits)) return 1;
  return 2;
}

/** 依撥號優先序排好的號碼清單,原順序當同級時的次要依據。 */
export function sortByDialOrder(phones) {
  return phones
    .map((p, i) => ({ p, i }))
    .sort((a, b) => dialRank(a.p.value) - dialRank(b.p.value) || a.i - b.i)
    .map((x) => x.p);
}

/** 預設要撥的那一支。使用者在詳細頁指定過的話,由呼叫端覆蓋。 */
export function primaryPhone(phones, preferred) {
  if (preferred && phones.some((p) => p.value === preferred)) {
    return phones.find((p) => p.value === preferred);
  }
  return sortByDialOrder(phones)[0] || null;
}

/**
 * 內部識別用的號碼。這裡刻意跟撥號優先序相反,手機排第一 ——
 * 簡碼是公司給的,換公司就變;手機號跟人比較久,拿來當鍵才不會一換就把統計弄丟。
 */
export function idPhone(phones) {
  const vals = phones.map((p) => p.value).filter(Boolean);
  return vals.find(isMobile) || vals.find(isShortCode) || vals[0] || "";
}

/** 清單右側顯示用:簡碼整組秀,其餘取末 7 碼。 */
export function displayTel(digits) {
  if (!digits) return "";
  return isShortCode(digits) ? digits : digits.slice(-7);
}

/** 詳細頁顯示用:手機切 4-3-3,市話切區碼,簡碼原樣。 */
export function formatTel(digits) {
  if (isMobile(digits)) return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
  if (isShortCode(digits)) return digits;
  if (/^0\d{8,9}$/.test(digits)) {
    const cut = digits.startsWith("02") ? 2 : 3;
    return `${digits.slice(0, cut)}-${digits.slice(cut)}`;
  }
  return digits;
}
