// 分類整理:用關鍵字撈出一批人,看過名單再一次歸類。
//
// 這不是程式在猜分類 —— 規則是使用者自己訂的、名單是他看過才按確定的。
// 規格禁止的是「拿姓名或公司名自動猜」,不是禁止使用者自己下規則批次操作。

import { esc } from "../ui.js";
import { setCategoryMany, orgKey } from "../store.js";
import { pickCategory } from "./detail.js";

/**
 * 使用者自己講的記法。只有他明講過的才放進來,不要自己加。
 *   業主 —— 名字裡直接寫公司名
 *   同事 —— 含「亞昌」
 *   下包 —— 名字第一個字是「工」
 *   家人 —— 他自己點,沒有規則
 */
const PRESETS = [
  { key: "工", label: "開頭是「工」", category: "下包", org: "",
    test: (h, name) => name.startsWith("工") },
  { key: "詮宏", label: "詮宏", category: "業主", org: "詮宏", test: (h) => h.includes("詮宏") },
  { key: "漢威", label: "漢威", category: "業主", org: "漢威", test: (h) => h.includes("漢威") },
  { key: "帆宣", label: "帆宣", category: "業主", org: "帆宣", test: (h) => h.includes("帆宣") },
  { key: "精誠", label: "精誠", category: "業主", org: "精誠", test: (h) => h.includes("精誠") },
  { key: "亞昌", label: "亞昌", category: "同事", org: "", test: (h) => h.includes("亞昌") },
];

const hay = (c) => `${c.name} ${c.org || ""} ${c.note || ""}`;
const matchPreset = (p, c) => p.test(hay(c), String(c.name || ""));
const targetText = (p) => p.category + (p.org ? ` · ${p.org}` : "");

export function mountBatch(el, ctx) {
  let hits = [];
  let target = null;          // 目前這批要歸到哪(用快速規則時才有)
  const chosen = new Set();

  el.innerHTML = `
    <p class="hint">照你講的記法做成按鈕。點一下先把人撈出來,
      名單看過、不對的取消勾選,再按下面那顆確定。</p>
    <div id="presets" class="presets"></div>
    <div class="batch-bar">
      <input id="bq" class="field" type="search" placeholder="或自己打關鍵字" aria-label="關鍵字">
      <button id="bgo" class="btn" type="button">找</button>
    </div>
    <div id="bsum" class="batch-sum"></div>
    <ul id="bhits" class="list"></ul>`;

  const q = el.querySelector("#bq");
  const sum = el.querySelector("#bsum");
  const listEl = el.querySelector("#bhits");
  const presetBox = el.querySelector("#presets");

  /** 只算還沒歸過的,已經分好的就不用再撈一次。 */
  const pendingOf = (p) =>
    ctx.all().filter((c) => matchPreset(p, c) &&
      !(c.category === p.category && (!p.org || orgKey(c.org) === p.org)));

  function paintPresets() {
    const totals = PRESETS.map((p) => ({ p, n: pendingOf(p).length }));
    const left = totals.reduce((a, b) => a + b.n, 0);
    presetBox.innerHTML = totals.map(({ p, n }) => `
      <button class="preset${n ? "" : " is-done"}" type="button" data-key="${esc(p.key)}" ${n ? "" : "disabled"}>
        <span class="preset-label">${esc(p.label)}</span>
        <span class="preset-to">→ ${esc(targetText(p))}</span>
        <span class="preset-n">${n}</span>
      </button>`).join("") +
      (left ? `<button id="ballrules" class="btn btn-main preset-all" type="button">
                 一次套用全部規則(${left} 人)</button>` : `<p class="hint">規則涵蓋的人都歸好了。</p>`);
  }

  function paint() {
    listEl.innerHTML = hits.map((c) => `
      <li class="row batch-row" data-cat="${esc(c.category || "其他")}">
        <label class="batch-pick">
          <input type="checkbox" data-id="${esc(c.id)}" ${chosen.has(c.id) ? "checked" : ""}>
        </label>
        <span class="row-tag">${esc(c.category === "業主" && c.org ? orgKey(c.org) : c.category || "其他")}</span>
        <span class="row-name">${esc(c.name || "(未命名)")}</span>
      </li>`).join("");

    sum.innerHTML = hits.length
      ? `找到 <b>${hits.length}</b> 人,已勾 <b>${chosen.size}</b> 人
         <div class="batch-actions">
           <button id="ball" class="btn btn-slim" type="button">全選</button>
           <button id="bnone" class="btn btn-slim" type="button">全不選</button>
           <button id="bapply" class="btn btn-main" type="button" ${chosen.size ? "" : "disabled"}>
             ${target ? `歸到「${esc(targetText(target))}」(${chosen.size} 人)` : `歸類這 ${chosen.size} 人`}
           </button>
         </div>`
      : (q.value.trim() ? "沒有符合的人。" : "");
  }

  function show(rows, tgt) {
    hits = rows;
    target = tgt;
    chosen.clear();
    for (const c of hits) chosen.add(c.id);   // 預設全勾,不對的取消比較快
    paint();
  }

  presetBox.addEventListener("click", async (e) => {
    if (e.target.closest("#ballrules")) {
      const parts = PRESETS.map((p) => ({ p, rows: pendingOf(p) })).filter((x) => x.rows.length);
      const brief = parts.map((x) => `${x.p.label} → ${targetText(x.p)}:${x.rows.length} 人`).join("\n");
      const total = parts.reduce((a, b) => a + b.rows.length, 0);
      if (!confirm(`一次套用全部規則,共 ${total} 人:\n\n${brief}\n\n之後還是可以一個一個改。要繼續嗎?`)) return;
      for (const { p, rows } of parts) {
        await setCategoryMany(rows.map((c) => c.id), p.category, p.org);
      }
      await ctx.refresh();
      hits = []; chosen.clear(); target = null;
      listEl.innerHTML = "";
      sum.innerHTML = `已歸好 <b>${total}</b> 人。`;
      paintPresets();
      return;
    }
    const btn = e.target.closest(".preset");
    if (!btn) return;
    const p = PRESETS.find((x) => x.key === btn.dataset.key);
    q.value = "";
    show(pendingOf(p), p);
  });

  function search() {
    const s = q.value.trim().toLowerCase();
    show(s ? ctx.all().filter((c) => hay(c).toLowerCase().includes(s)) : [], null);
  }

  el.querySelector("#bgo").addEventListener("click", search);
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") search(); });

  listEl.addEventListener("change", (e) => {
    const box = e.target.closest("input[type=checkbox]");
    if (!box) return;
    box.checked ? chosen.add(box.dataset.id) : chosen.delete(box.dataset.id);
    paint();
  });

  sum.addEventListener("click", async (e) => {
    if (e.target.id === "ball") { for (const c of hits) chosen.add(c.id); return paint(); }
    if (e.target.id === "bnone") { chosen.clear(); return paint(); }
    if (e.target.id !== "bapply") return;

    const picked = target
      ? { category: target.category, org: target.org }
      : await pickCategory(null, ctx.knownOrgs());
    if (!picked) return;

    const n = chosen.size;
    await setCategoryMany([...chosen], picked.category, picked.org);
    await ctx.refresh();
    hits = []; chosen.clear(); target = null;
    q.value = "";
    listEl.innerHTML = "";
    sum.innerHTML = `已把 <b>${n}</b> 人歸到「${esc(picked.category)}${
      picked.org ? " · " + esc(orgKey(picked.org)) : ""}」。`;
    paintPresets();
  });

  paintPresets();
}
