// 共用的小零件:HTML 跳脫、從底部滑上來的選單。

export const $ = (sel) => document.querySelector(sel);

/** 姓名與備註是使用者資料,一律跳脫再塞進 innerHTML。 */
export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const sheet = $("#sheet");

export function closeSheet() {
  sheet.hidden = true;
  sheet.innerHTML = "";
}

/**
 * 從底部滑上來的選項清單。回傳被選到的值,按背景或取消則是 null。
 * options: [{ value, label, hint }]
 */
export function pickSheet(title, options) {
  return new Promise((resolve) => {
    sheet.innerHTML = `
      <div class="sheet-back"></div>
      <div class="sheet-body" role="dialog" aria-label="${esc(title)}">
        <p class="sheet-title">${esc(title)}</p>
        <div class="sheet-opts">
          ${options.map((o) => `
            <button class="sheet-opt" type="button" data-value="${esc(o.value)}">
              <span>${esc(o.label)}</span>
              ${o.hint ? `<span class="sheet-hint">${esc(o.hint)}</span>` : ""}
            </button>`).join("")}
        </div>
        <button class="btn sheet-cancel" type="button">取消</button>
      </div>`;
    sheet.hidden = false;

    const done = (value) => { closeSheet(); resolve(value); };
    sheet.onclick = (e) => {
      if (e.target.closest(".sheet-back") || e.target.closest(".sheet-cancel")) return done(null);
      const opt = e.target.closest(".sheet-opt");
      if (opt) done(opt.dataset.value);
    };
  });
}

/**
 * 幾個欄位一起改的那種(改一支號碼的標籤與號碼)。
 * fields: [{ name, label, value, inputmode }]
 * 回傳 { values } / { action: "delete" } / null
 */
export function editSheet(title, fields, deleteLabel) {
  return new Promise((resolve) => {
    sheet.innerHTML = `
      <div class="sheet-back"></div>
      <div class="sheet-body" role="dialog" aria-label="${esc(title)}">
        <p class="sheet-title">${esc(title)}</p>
        ${fields.map((f) => `
          <label class="lab">${esc(f.label)}
            <input class="field" data-name="${esc(f.name)}" value="${esc(f.value || "")}"
                   ${f.inputmode ? `inputmode="${esc(f.inputmode)}"` : ""}>
          </label>`).join("")}
        <div class="sheet-actions">
          <button class="btn btn-main sheet-ok" type="button">儲存</button>
          <button class="btn sheet-cancel" type="button">取消</button>
        </div>
        ${deleteLabel ? `<button class="btn btn-danger sheet-del" type="button"
            style="width:100%;margin-top:10px">${esc(deleteLabel)}</button>` : ""}
      </div>`;
    sheet.hidden = false;
    const first = sheet.querySelector(".field");
    if (first) { first.focus(); first.select(); }

    const done = (v) => { closeSheet(); resolve(v); };
    sheet.onclick = (e) => {
      if (e.target.closest(".sheet-back") || e.target.closest(".sheet-cancel")) return done(null);
      if (e.target.closest(".sheet-del")) return done({ action: "delete" });
      if (e.target.closest(".sheet-ok")) {
        const values = {};
        for (const el of sheet.querySelectorAll(".field")) values[el.dataset.name] = el.value.trim();
        return done({ values });
      }
    };
  });
}

/** 需要打字的那種(新的業主名稱)。 */
export function promptSheet(title, placeholder = "") {
  return new Promise((resolve) => {
    sheet.innerHTML = `
      <div class="sheet-back"></div>
      <div class="sheet-body" role="dialog" aria-label="${esc(title)}">
        <p class="sheet-title">${esc(title)}</p>
        <input class="field sheet-input" type="text" placeholder="${esc(placeholder)}">
        <div class="sheet-actions">
          <button class="btn btn-main sheet-ok" type="button">確定</button>
          <button class="btn sheet-cancel" type="button">取消</button>
        </div>
      </div>`;
    sheet.hidden = false;
    const input = sheet.querySelector(".sheet-input");
    input.focus();

    const done = (value) => { closeSheet(); resolve(value); };
    sheet.onclick = (e) => {
      if (e.target.closest(".sheet-back") || e.target.closest(".sheet-cancel")) return done(null);
      if (e.target.closest(".sheet-ok")) return done(input.value.trim() || null);
    };
    input.onkeydown = (e) => { if (e.key === "Enter") done(input.value.trim() || null); };
  });
}
