// 最近撥出。
//
// 講清楚:這只有「在這個 App 裡按過撥打」的記錄。
// 網頁沒有權限讀 Android 的系統通話記錄,用內建電話 App 打的不會出現在這裡。

import { esc } from "../ui.js";
import { displayTel } from "../lib/phone.js";
import { recentDials, orgKey } from "../store.js";

function when(ts) {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const hhmm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (sameDay) return `今天 ${hhmm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`;
}

export async function mountRecent(el, ctx) {
  const stats = await recentDials(50);
  const byId = new Map(ctx.all().map((c) => [c.id, c]));

  const rows = stats
    .map((s) => ({ s, c: byId.get(s.id) }))
    .filter((x) => x.c);

  el.innerHTML = `
    <p class="hint">只記你在這個 App 裡按過的撥打。
      用手機內建電話 App 打的不會出現在這裡 —— 網頁讀不到系統通話記錄。</p>
    ${rows.length ? `<ul class="list">${rows.map(({ s, c }) => `
      <li class="row" data-cat="${esc(c.category || "其他")}" data-id="${esc(c.id)}">
        <span class="row-tag">${esc(c.category === "業主" && c.org ? orgKey(c.org) : c.category || "其他")}</span>
        <button class="row-name" type="button">
          ${esc(c.name || "(未命名)")}
          <span class="row-when">${esc(when(s.lastCalled))} · ${s.callCount} 次</span>
        </button>
        <button class="row-tel" type="button" data-dial="${esc(c.primary ? c.primary.value : "")}"
                ${c.primary ? "" : "disabled"}>
          ${c.primary ? esc(displayTel(c.primary.value)) : "—"}
        </button>
      </li>`).join("")}</ul>`
      : `<p class="empty">還沒有撥出記錄。</p>`}`;
}
