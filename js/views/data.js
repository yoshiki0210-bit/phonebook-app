// 資料頁:匯入通訊錄、匯出備份、還原備份。
//
// 備份不是可有可無的功能。資料只在這台手機的瀏覽器裡,清掉瀏覽器資料或換手機
// 就全沒了 —— 而且重新匯入通訊錄只會回到「全部未分類」,分類與常用度救不回來。

import { esc } from "../ui.js";
import { CONTACTS, STATS, OVERRIDES, getAll, replaceAll } from "../lib/db.js";

const BACKUP_VERSION = 1;

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export async function makeBackup() {
  const [contacts, stats, overrides] = await Promise.all([
    getAll(CONTACTS), getAll(STATS), getAll(OVERRIDES),
  ]);
  return {
    backupVersion: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    counts: { contacts: contacts.length, stats: stats.length, overrides: overrides.length },
    contacts, stats, overrides,
  };
}

export async function restoreBackup(data) {
  if (!data || data.backupVersion !== BACKUP_VERSION || !Array.isArray(data.contacts)) {
    throw new Error("這個檔不是電話簿的備份");
  }
  await replaceAll(CONTACTS, data.contacts);
  await replaceAll(STATS, data.stats || []);
  await replaceAll(OVERRIDES, data.overrides || []);
  return data.contacts.length;
}

function download(obj, name) {
  const blob = new Blob([JSON.stringify(obj)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function mountData(el, ctx) {
  const all = ctx.all();
  const stats = await getAll(STATS);
  const overrides = await getAll(OVERRIDES);
  const dialed = stats.filter((s) => s.callCount).length;
  const edited = overrides.filter((o) => !o.deleted).length;

  el.innerHTML = `
    <p class="lab" style="padding:0 12px">通訊錄</p>
    <div class="data-block">
      <span class="big-file">選檔案匯入<input type="file"></span>
      <p class="hint">從手機或 Drive 選一個 vcf(或 csv)。匯入會覆蓋通訊錄,
        但<b>不會動到</b>你改過的分類、常用度、自己新增的人。</p>
    </div>

    <p class="lab" style="padding:0 12px">備份</p>
    <div class="data-block">
      <p class="hint">資料只存在這台手機。清掉瀏覽器資料或換手機就全沒了,
        重新匯入通訊錄也救不回分類與常用度。<b>整理過就備份一份。</b></p>
      <ul class="panel-list">
        <li>聯絡人 <b>${all.length}</b> 筆</li>
        <li>你改過或自己加的 <b>${edited}</b> 筆</li>
        <li>撥過電話的 <b>${dialed}</b> 人</li>
      </ul>
      <div class="detail-actions" style="padding-left:0;padding-right:0">
        <button id="do-export" class="btn btn-main" type="button">匯出備份</button>
        <span class="big-file big-file-plain">還原備份<input type="file" data-role="restore"></span>
      </div>
      <p class="hint">還原會<b>整個蓋掉</b>目前手機上的資料,包含分類與常用度。</p>
    </div>
    <p class="hint">版本 ${esc(window.APP_VERSION || "")}</p>`;

  el.querySelector("#do-export").addEventListener("click", async () => {
    const data = await makeBackup();
    download(data, `電話簿備份-${stamp()}.json`);
    const box = document.createElement("p");
    box.className = "hint";
    box.innerHTML = `已產生備份檔(${data.counts.contacts} 筆聯絡人)。
      手機通常會存到「下載」資料夾,建議再把它丟一份到雲端。`;
    el.querySelector("#do-export").closest(".data-block").append(box);
  });
}
