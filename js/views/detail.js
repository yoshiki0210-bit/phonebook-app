// 第二層:一個人的詳細資料,以及編輯 / 新增的表單。

import { esc, pickSheet, promptSheet } from "../ui.js";
import { formatTel } from "../lib/phone.js";
import { CATEGORIES } from "../lib/import.js";
import { saveOverride, addContact, removeContact, togglePin, orgKey } from "../store.js";

/** 分類選單。選「業主」會再問是哪一家。 */
export async function pickCategory(current, knownOrgs) {
  const cat = await pickSheet("選分類", CATEGORIES.map((c) => ({
    value: c, label: c, hint: c === current ? "目前" : "",
  })));
  if (!cat) return null;
  if (cat !== "業主") return { category: cat, org: "" };

  const opts = [...knownOrgs].map((o) => ({ value: o, label: o }));
  opts.push({ value: "__new__", label: "輸入新的業主名稱…" });
  const org = await pickSheet("哪一家業主", opts);
  if (!org) return null;
  if (org === "__new__") {
    const typed = await promptSheet("業主名稱", "例如 某某工程有限公司");
    if (!typed) return null;
    return { category: "業主", org: typed };
  }
  return { category: "業主", org };
}

function phoneRow(p, isPrimary, i) {
  return `
    <li class="tel-row${isPrimary ? " is-primary" : ""}">
      <button class="tel-info" type="button" data-edit-tel="${i}"
              aria-label="修改 ${esc(p.label || "號碼")}">
        <span class="tel-label">${esc(p.label || "其他")}${isPrimary ? " · 優先" : ""}</span>
        <span class="tel-value">${esc(formatTel(p.value))}</span>
      </button>
      ${isPrimary ? "" : `<button class="btn btn-slim" type="button"
          data-prefer="${esc(p.value)}">設為優先</button>`}
      <button class="btn btn-main btn-slim" type="button" data-dial="${esc(p.value)}">撥打</button>
    </li>`;
}

export function renderDetail(c, sameNumber) {
  const phones = c.phones || [];
  const primary = c.primary ? c.primary.value : "";
  return `
    <div class="detail-head" data-cat="${esc(c.category || "其他")}">
      <h2 class="detail-name">${esc(c.name || "(未命名)")}</h2>
      <p class="detail-sub">
        <button class="chip" type="button" data-act="cat">${esc(c.category || "其他")}${
          c.category === "業主" && c.org ? " · " + esc(orgKey(c.org)) : ""}</button>
        <button class="chip" type="button" data-act="pin">${c.pinned ? "★ 已釘選" : "☆ 釘選"}</button>
      </p>
    </div>

    ${sameNumber.length ? `<p class="warn-box">這支號碼還有其他人在用:
      ${sameNumber.map((o) => esc(o.name || "(未命名)")).join("、")}</p>` : ""}

    ${phones.length
      ? `<ul class="tel-list">${phones.map((p, i) => phoneRow(p, p.value === primary, i)).join("")}</ul>
         <p class="hint">點號碼就能直接改,不用先按修改。</p>`
      : `<p class="empty">這個人沒有號碼。</p>`}
    <div class="detail-actions" style="padding-bottom:0">
      <button class="btn btn-slim" type="button" data-act="add-tel">＋ 加一支號碼</button>
    </div>

    <dl class="meta">
      ${c.org ? `<dt>公司</dt><dd>${esc(c.org)}</dd>` : ""}
      ${(c.emails || []).length ? `<dt>Email</dt><dd>${esc(c.emails.join(" / "))}</dd>` : ""}
      ${c.note ? `<dt>備註</dt><dd>${esc(c.note)}</dd>` : ""}
      <dt>常用度</dt><dd>在這個 App 裡撥出過 ${c.callCount} 次</dd>
    </dl>

    <div class="detail-actions">
      <button class="btn" type="button" data-act="edit">修改</button>
      <button class="btn btn-danger" type="button" data-act="delete">刪除</button>
    </div>`;
}

/** 編輯與新增共用一張表單。 */
export function renderForm(c, isNew) {
  const phones = c.phones && c.phones.length ? c.phones : [{ label: "手機", value: "" }];
  return `
    <h2 class="detail-name">${isNew ? "新增聯絡人" : "修改資料"}</h2>
    <form id="form" class="form">
      <label class="lab">姓名
        <input class="field" name="name" value="${esc(c.name || "")}" required>
      </label>
      <label class="lab">分類
        <button class="field field-btn" type="button" id="cat-btn"
                data-cat="${esc(c.category || "其他")}" data-org="${esc(c.org || "")}">
          ${esc(c.category || "其他")}${c.category === "業主" && c.org ? " · " + esc(c.org) : ""}
        </button>
      </label>
      <p class="hint" id="cat-auto" hidden></p>
      <label class="lab">備註
        <input class="field" name="note" value="${esc(c.note || "")}">
      </label>

      <p class="lab">號碼</p>
      <ul class="tel-edit">
        ${phones.map((p, i) => `
          <li>
            <input class="field field-narrow" name="label${i}" value="${esc(p.label || "")}"
                   placeholder="標籤" aria-label="號碼標籤">
            <input class="field" name="tel${i}" value="${esc(p.value || "")}"
                   inputmode="tel" placeholder="號碼" aria-label="號碼">
            <button class="btn btn-slim" type="button" data-del-tel="${i}" aria-label="刪除這支">✕</button>
          </li>`).join("")}
      </ul>
      <button class="btn btn-slim" type="button" id="add-tel">＋ 再加一支</button>

      <div class="detail-actions">
        <button class="btn btn-main" type="submit">儲存</button>
        <button class="btn" type="button" data-act="cancel">取消</button>
      </div>
      <p class="hint">你在這裡改的東西存在另一區,下次重新匯入通訊錄不會被蓋掉。</p>
    </form>`;
}

/** 把表單讀回成資料。空號碼直接丟掉。 */
export function readForm(form) {
  const data = new FormData(form);
  const phones = [];
  for (let i = 0; ; i++) {
    if (!data.has(`tel${i}`)) break;
    const value = String(data.get(`tel${i}`) || "").trim();
    if (value) phones.push({ label: String(data.get(`label${i}`) || "").trim() || "其他", value });
  }
  const btn = form.querySelector("#cat-btn");
  return {
    name: String(data.get("name") || "").trim(),
    note: String(data.get("note") || "").trim(),
    category: btn.dataset.cat,
    org: btn.dataset.org,
    phones,
  };
}

export { saveOverride, addContact, removeContact, togglePin };
