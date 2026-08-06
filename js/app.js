import { $, esc, closeSheet, editSheet } from "./ui.js";
import { loadAll, sortContacts, orgKey, tagText, bumpDial, saveOverride,
         addContact, removeContact, togglePin } from "./store.js";
import { parseFile, commitImport, summarize } from "./lib/import.js";
import { displayTel, normalizePhone } from "./lib/phone.js";
import { renderDetail, renderForm, readForm, pickCategory } from "./views/detail.js";
import { mountBatch } from "./views/batch.js";
import { mountRecent } from "./views/recent.js";
import { mountData, restoreBackup } from "./views/data.js";
import { guessCategory } from "./lib/rules.js";

const search = $("#search");
const back = $("#back");
const viewTitle = $("#view-title");
const cats = $("#cats");
const subs = $("#subs");
const list = $("#list");
const empty = $("#empty");
const panel = $("#panel");

/** 業主底下常用的幾家固定排最前面,其餘照聯絡人的公司欄自動長出來。 */
const PINNED_ORGS = ["詮宏", "漢威", "帆宣", "精誠"];

let all = [];
let activeCat = null;
let activeOrg = null;
let pending = null;      // 已解析但還沒確認寫入的匯入結果

const byId = (id) => all.find((c) => c.id === id);

/** 資料裡實際出現過的業主,加上固定那四家。 */
function knownOrgs() {
  const set = new Set(PINNED_ORGS);
  for (const c of all) if (c.category === "業主" && c.org) set.add(orgKey(c.org));
  return set;
}

const ctx = {
  all: () => all,
  knownOrgs,
  refresh: async () => { await reload(); },
};

async function reload() {
  all = sortContacts(await loadAll());
  renderList();
}

// ---------- 路由 ----------
// 用 hash 換頁,Android 的返回鍵才會照預期一層一層退回去。

const VIEWS = ["list", "detail", "batch", "recent", "data"];

function showView(name, title) {
  for (const v of VIEWS) $(`#view-${v}`).hidden = v !== name;
  const isList = name === "list";
  search.hidden = !isList;
  back.hidden = isList;
  viewTitle.hidden = isList;
  viewTitle.textContent = title || "";
  for (const t of document.querySelectorAll(".tab")) {
    t.setAttribute("aria-current", String(t.dataset.go === location.hash ||
      (isList && (location.hash === "" || location.hash === "#/"))));
  }
  window.scrollTo(0, 0);
}

async function route() {
  closeSheet();
  const hash = location.hash || "#/";
  const detailEl = $("#view-detail");

  if (hash.startsWith("#/c/")) {
    const id = decodeURIComponent(hash.slice(4));
    const c = byId(id);
    if (!c) return (location.hash = "#/");
    const same = c.primary
      ? all.filter((o) => o.id !== c.id && o.phones.some((p) => p.value === c.primary.value))
      : [];
    detailEl.innerHTML = renderDetail(c, same);
    detailEl.dataset.id = id;
    detailEl.dataset.mode = "view";
    showView("detail", "詳細資料");
    return;
  }

  if (hash.startsWith("#/edit/")) {
    const id = decodeURIComponent(hash.slice(7));
    const c = byId(id);
    if (!c) return (location.hash = "#/");
    detailEl.innerHTML = renderForm(c, false);
    detailEl.dataset.id = id;
    detailEl.dataset.mode = "edit";
    showView("detail", "修改資料");
    return;
  }

  if (hash === "#/add") {
    detailEl.innerHTML = renderForm({ category: "其他", phones: [] }, true);
    detailEl.dataset.id = "";
    detailEl.dataset.mode = "add";
    showView("detail", "新增聯絡人");
    return;
  }

  if (hash === "#/batch") {
    mountBatch($("#view-batch"), ctx);
    showView("batch", "分類整理");
    return;
  }

  if (hash === "#/recent") {
    await mountRecent($("#view-recent"), ctx);
    showView("recent", "最近撥出");
    return;
  }

  if (hash === "#/data") {
    await mountData($("#view-data"), ctx);
    showView("data", "匯入與備份");
    return;
  }

  showView("list");
  renderList();
}

window.addEventListener("hashchange", route);
back.addEventListener("click", () => history.back());
for (const t of document.querySelectorAll(".tab[data-go]")) {
  t.addEventListener("click", () => { location.hash = t.dataset.go; });
}

// ---------- 清單 ----------

/**
 * 搜尋結果分三段,開頭符合的排最前面。
 *
 * 實測他那份 2000 多筆:打「陳」命中 129 人,但真正姓陳的只有 22 個,
 * 其餘都是「詮宏陳經理」這種夾在中間的。不分段的話要找的人埋在一百多筆裡。
 * 每一段內部維持原本的排序(釘選 → 常用度 → 姓名)。
 */
function searchGroups(q) {
  const s = q.toLowerCase();
  const digits = s.replace(/\D/g, "");
  const head = [], mid = [], other = [];

  for (const c of all) {
    const name = String(c.name).toLowerCase();
    if (name.startsWith(s)) head.push(c);
    else if (name.includes(s)) mid.push(c);
    else if (String(c.org || "").toLowerCase().includes(s)) other.push(c);
    else if (digits && c.phones.some((p) => p.value.includes(digits))) other.push(c);
  }

  return [["開頭符合", head], ["名字裡有", mid], ["公司或號碼", other]]
    .filter(([, arr]) => arr.length);
}

/** 攤平成一串:分段標題與人混在同一個陣列,分批畫的邏輯才不用改。 */
function visibleItems() {
  const q = search.value.trim();

  if (!q) {
    let rows = all;
    if (activeCat) rows = rows.filter((c) => (c.category || "其他") === activeCat);
    if (activeCat === "業主" && activeOrg) {
      rows = rows.filter((c) => (orgKey(c.org) || "未指定") === activeOrg);
    }
    return rows.map((c) => ({ c }));
  }

  const groups = searchGroups(q);
  const withHeaders = groups.length > 1;   // 只有一段的話標題是廢話
  const items = [];
  for (const [label, arr] of groups) {
    if (withHeaders) items.push({ header: `${label}(${arr.length})` });
    for (const c of arr) items.push({ c });
  }
  return items;
}

function renderSubs() {
  const show = activeCat === "業主" && !search.value.trim();
  subs.hidden = !show;
  if (!show) return;

  const counts = new Map();
  for (const c of all.filter((x) => x.category === "業主")) {
    const k = orgKey(c.org) || "未指定";
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const extra = [...counts.keys()]
    .filter((k) => !PINNED_ORGS.includes(k))
    .sort((a, b) => counts.get(b) - counts.get(a));

  subs.innerHTML = [...PINNED_ORGS, ...extra].map((k) => `
    <button class="sub" type="button" data-org="${esc(k)}"
            aria-pressed="${k === activeOrg}">${esc(k)}<span class="sub-count">${counts.get(k) || 0}</span></button>`).join("");
}

/** 兩千多筆一次全畫出來,每打一個字就要重排半秒。先畫一批,捲到底再續。 */
const PAGE = 120;
let shown = PAGE;
let currentRows = [];

const itemHtml = (item) => {
  if (item.header) return `<li class="group">${esc(item.header)}</li>`;
  const c = item.c;
  return `
    <li class="row" data-cat="${esc(c.category || "其他")}" data-id="${esc(c.id)}">
      <button class="row-tag" type="button" aria-label="更改分類">${esc(tagText(c))}</button>
      <button class="row-name" type="button">${esc(c.name || "(未命名)")}${
        c.pinned ? '<span class="pin">★</span>' : ""}</button>
      <button class="row-tel" type="button" data-dial="${esc(c.primary ? c.primary.value : "")}"
              ${c.primary ? "" : "disabled"}
              aria-label="${c.primary ? "撥打" : "沒有號碼"}">${
        c.primary ? esc(displayTel(c.primary.value)) : "—"}</button>
    </li>`;
};

function appendMore() {
  if (shown >= currentRows.length) return;
  const next = currentRows.slice(shown, shown + PAGE);
  list.insertAdjacentHTML("beforeend", next.map(itemHtml).join(""));
  shown += next.length;
}

window.addEventListener("scroll", () => {
  if ($("#view-list").hidden) return;
  const nearBottom = window.innerHeight + window.scrollY > document.body.offsetHeight - 600;
  if (nearBottom) appendMore();
}, { passive: true });

function renderList() {
  const q = search.value.trim();
  document.body.classList.toggle("searching", q !== "");

  const rows = visibleItems();
  currentRows = rows;
  shown = Math.min(PAGE, rows.length);
  list.innerHTML = rows.slice(0, shown).map(itemHtml).join("");

  empty.hidden = rows.length > 0;
  if (!rows.length) {
    empty.innerHTML = all.length
      ? "這裡目前沒有人。"
      : `還沒有資料,選一個 vcf 或 csv 檔匯入。<br>
         <span class="big-file">選檔案匯入<input type="file"></span>
         <span class="ver">${esc(window.APP_VERSION || "")}</span>`;
  }

  for (const b of cats.querySelectorAll(".cat")) {
    const n = all.filter((c) => (c.category || "其他") === b.dataset.cat).length;
    b.querySelector(".cat-count").textContent = String(n);
    b.setAttribute("aria-pressed", String(b.dataset.cat === activeCat));
  }
  renderSubs();
}

// ---------- 互動 ----------

async function dial(id, number) {
  if (!number) return;
  await bumpDial(id);       // 只記這個 App 裡按過幾次,不是系統通話記錄
  await reload();
  location.href = `tel:${number}`;
}

async function changeCategory(id) {
  const c = byId(id);
  const picked = await pickCategory(c.category, knownOrgs());
  if (!picked) return;
  await saveOverride({ id, category: picked.category, org: picked.org });
  await reload();
  if (!location.hash.startsWith("#/c/")) return;
  route();
}

list.addEventListener("click", async (e) => {
  const row = e.target.closest(".row");
  if (!row) return;
  const id = row.dataset.id;

  const tel = e.target.closest(".row-tel");
  if (tel) return dial(id, tel.dataset.dial);

  if (e.target.closest(".row-tag")) return changeCategory(id);
  if (e.target.closest(".row-name")) location.hash = `#/c/${encodeURIComponent(id)}`;
});

$("#view-recent").addEventListener("click", async (e) => {
  const row = e.target.closest(".row");
  if (!row) return;
  const tel = e.target.closest(".row-tel");
  if (tel) return dial(row.dataset.id, tel.dataset.dial);
  if (e.target.closest(".row-name")) location.hash = `#/c/${encodeURIComponent(row.dataset.id)}`;
});

/**
 * 在詳細頁點號碼就直接改那一支,不用先進編輯頁。
 * 改完寫進 overrides,重新匯入通訊錄不會被蓋掉。
 */
async function editPhone(id, index) {
  const c = byId(id);
  const phones = [...(c.phones || [])];
  const p = phones[index];
  if (!p) return;

  const res = await editSheet("改號碼",
    [{ name: "label", label: "標籤", value: p.label },
     { name: "value", label: "號碼", value: p.value, inputmode: "tel" }],
    "刪掉這支號碼");
  if (!res) return;

  const wasPreferred = c.preferredPhone === p.value ||
                       (c.primary && c.primary.value === p.value);

  if (res.action === "delete") {
    phones.splice(index, 1);
  } else {
    const value = normalizePhone(res.values.value);
    if (!value) return alert("號碼不能空白。要刪掉的話按「刪掉這支號碼」。");
    phones[index] = { label: res.values.label || "其他", value };
  }

  const patch = { id, phones };
  // 原本指定的優先號碼被改掉或刪掉的話要一起更新,否則會指到不存在的號碼
  if (wasPreferred) patch.preferredPhone = res.action === "delete" ? "" : phones[index].value;

  await saveOverride(patch);
  await reload();
  route();
}

async function addPhone(id) {
  const c = byId(id);
  const res = await editSheet("加一支號碼",
    [{ name: "label", label: "標籤", value: "手機" },
     { name: "value", label: "號碼", value: "", inputmode: "tel" }]);
  if (!res || res.action) return;
  const value = normalizePhone(res.values.value);
  if (!value) return;
  await saveOverride({ id, phones: [...(c.phones || []), { label: res.values.label || "其他", value }] });
  await reload();
  route();
}

// 詳細頁 / 編輯頁
$("#view-detail").addEventListener("click", async (e) => {
  const host = $("#view-detail");
  const id = host.dataset.id;

  const editTel = e.target.closest("[data-edit-tel]");
  if (editTel) return editPhone(id, Number(editTel.dataset.editTel));

  const dialBtn = e.target.closest("[data-dial]");
  if (dialBtn) return dial(id, dialBtn.dataset.dial);

  const prefer = e.target.closest("[data-prefer]");
  if (prefer) {
    await saveOverride({ id, preferredPhone: prefer.dataset.prefer });
    await reload();
    return route();
  }

  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "add-tel") return addPhone(id);
  if (act === "cat") return changeCategory(id);
  if (act === "pin") { await togglePin(id); await reload(); return route(); }
  if (act === "edit") { location.hash = `#/edit/${encodeURIComponent(id)}`; return; }
  if (act === "cancel") { history.back(); return; }
  if (act === "delete") {
    if (!confirm("確定要刪掉這個人嗎?下次重新匯入也不會再出現。")) return;
    await removeContact(id);
    await reload();
    location.hash = "#/";
    return;
  }

  // 編輯表單裡的按鈕
  const catBtn = e.target.closest("#cat-btn");
  if (catBtn) {
    const picked = await pickCategory(catBtn.dataset.cat, knownOrgs());
    if (!picked) return;
    catBtn.dataset.cat = picked.category;
    catBtn.dataset.org = picked.org || "";
    catBtn.dataset.touched = "1";     // 自己選過就不要再被規則蓋掉
    catBtn.textContent = picked.category + (picked.org ? ` · ${picked.org}` : "");
    const hint = $("#cat-auto");
    if (hint) hint.hidden = true;
    return;
  }
  if (e.target.closest("#add-tel")) {
    const ul = host.querySelector(".tel-edit");
    const i = ul.children.length;
    const li = document.createElement("li");
    li.innerHTML = `
      <input class="field field-narrow" name="label${i}" placeholder="標籤" aria-label="號碼標籤">
      <input class="field" name="tel${i}" inputmode="tel" placeholder="號碼" aria-label="號碼">
      <button class="btn btn-slim" type="button" data-del-tel="${i}" aria-label="刪除這支">✕</button>`;
    ul.append(li);
    return;
  }
  const delTel = e.target.closest("[data-del-tel]");
  if (delTel) { delTel.closest("li").remove(); return; }
});

/**
 * 打名字的時候順手把分類帶進去,用的是「分類整理」那一頁同一套規則。
 * 只在還是「其他」而且使用者沒自己選過的時候才動,而且會在下面說明是哪條規則帶的 ——
 * 帶錯一眼就看得到,按一下分類就能改掉。
 */
$("#view-detail").addEventListener("input", (e) => {
  const nameInput = e.target.closest('input[name="name"], input[name="note"]');
  if (!nameInput) return;
  const form = nameInput.closest("form");
  const btn = form && form.querySelector("#cat-btn");
  const hint = form && form.querySelector("#cat-auto");
  if (!btn || btn.dataset.touched) return;

  const name = String(form.name.value || "");
  const note = form.note ? String(form.note.value || "") : "";
  const hit = guessCategory({ name, note });

  if (hit) {
    btn.dataset.cat = hit.category;
    btn.dataset.org = hit.org || "";
    btn.dataset.auto = "1";
    btn.textContent = hit.category + (hit.org ? ` · ${hit.org}` : "");
    if (hint) {
      hint.textContent = `依「${hit.by}」自動帶入,不對的話點上面改掉。`;
      hint.hidden = false;
    }
    return;
  }

  // 名字改到不再符合規則就退回「其他」。只退「上一次是規則帶進來的」那種,
  // 使用者自己選的、或是這個人本來就有的分類都不要動。
  if (btn.dataset.auto) {
    delete btn.dataset.auto;
    btn.dataset.cat = "其他";
    btn.dataset.org = "";
    btn.textContent = "其他";
  }
  if (hint) hint.hidden = true;
});

$("#view-detail").addEventListener("submit", async (e) => {
  e.preventDefault();
  const host = $("#view-detail");
  const data = readForm(e.target);
  if (!data.name && !data.phones.length) return alert("至少要有姓名或一支號碼。");

  data.phones = data.phones
    .map((p) => ({ label: p.label, value: normalizePhone(p.value) }))
    .filter((p) => p.value);

  if (host.dataset.mode === "add") {
    await addContact(data);
  } else {
    await saveOverride({ id: host.dataset.id, ...data });
  }
  await reload();
  location.hash = "#/";
});

// ---------- 匯入 ----------

function showPanel(html) { panel.innerHTML = html; panel.hidden = false; }

// 用委派接:底部那顆跟空狀態那顆大的是兩個 input,走同一段流程
document.addEventListener("change", async (e) => {
  const input = e.target.closest('input[type="file"]');
  if (!input) return;
  const file = input.files[0];
  if (!file) return;

  // 還原備份走另一條路:它會整個蓋掉,包含分類與常用度
  if (input.dataset.role === "restore") {
    input.value = "";
    try {
      const data = JSON.parse(await file.text());
      const n = data.counts ? data.counts.contacts : (data.contacts || []).length;
      if (!confirm(`這份備份有 ${n} 筆聯絡人(${String(data.exportedAt || "").slice(0, 10)})。\n\n` +
                   `還原會整個蓋掉目前手機上的資料,包含分類與常用度。要繼續嗎?`)) return;
      await restoreBackup(data);
      await reload();
      location.hash = "#/";
      showPanel(`<p class="panel-title">已還原 ${n} 筆</p>
        <div class="panel-actions"><button id="cancel" class="btn" type="button">關閉</button></div>`);
    } catch (err) {
      alert(`還原失敗:${err.message}`);
    }
    return;
  }

  location.hash = "#/";      // 選完檔才切回清單,不要卡在使用者的點擊手勢中間
  showPanel("<p>讀取中…</p>");
  try {
    const result = await parseFile(file);
    pending = result.records;
    const s = summarize(pending);
    showPanel(`
      <p class="panel-title">解析完成(${result.kind === "csv" ? "CSV" : "vCard"})</p>
      <ul class="panel-list">
        <li>共 <b>${s.total}</b> 筆,其中 <b>${s.withTel}</b> 筆有號碼</li>
        <li>認到簡碼的有 <b>${s.shortCodes}</b> 筆</li>
        <li>號碼撞號另存的有 <b>${s.dups}</b> 筆</li>
      </ul>
      <p class="panel-warn">按確定會<b>覆蓋</b>目前的 ${all.length} 筆聯絡人。
        你手動改過的分類、加的人、常用度統計都不受影響。</p>
      <div class="panel-actions">
        <button id="ok" class="btn btn-main" type="button">確定匯入</button>
        <button id="cancel" class="btn" type="button">取消</button>
      </div>`);
  } catch (err) {
    showPanel(`<p class="panel-warn">讀不到這個檔:${esc(err.message)}</p>
      <div class="panel-actions"><button id="cancel" class="btn" type="button">關閉</button></div>`);
  }
  input.value = "";     // 清掉才能重選同一個檔
});

panel.addEventListener("click", async (e) => {
  if (e.target.id === "cancel") { panel.hidden = true; pending = null; return; }
  if (e.target.id === "ok" && pending) {
    const n = await commitImport(pending);
    pending = null;
    await reload();
    showPanel(`<p class="panel-title">匯入完成,共 ${n} 筆</p>
      <div class="panel-actions"><button id="cancel" class="btn" type="button">關閉</button></div>`);
  }
});

// ---------- 篩選 ----------

let debounce;
search.addEventListener("input", () => {
  clearTimeout(debounce);
  debounce = setTimeout(renderList, 150);
});

cats.addEventListener("click", (e) => {
  const btn = e.target.closest(".cat");
  if (!btn) return;
  activeCat = activeCat === btn.dataset.cat ? null : btn.dataset.cat;
  activeOrg = null;
  renderList();
});

subs.addEventListener("click", (e) => {
  const btn = e.target.closest(".sub");
  if (!btn) return;
  activeOrg = activeOrg === btn.dataset.org ? null : btn.dataset.org;
  renderList();
});

await reload();
await route();

// 離線快取。開頁面走網路優先,所以改版後不會卡在舊畫面;沒網路才吃快取。
//
// 不能只掛在 load 事件上:這個檔用了頂層 await(上面那兩行),模組跑完的時候
// load 早就發生過了,監聽器再掛也等不到,結果就是 Service Worker 靜靜地沒註冊。
if ("serviceWorker" in navigator) {
  const register = () => navigator.serviceWorker.register("./sw.js").catch(() => {
    // 註冊失敗只是不能離線用,不影響其他功能,不要吵使用者
  });
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register);
}
