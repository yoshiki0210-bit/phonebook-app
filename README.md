# 電話簿 PWA

單人使用的離線電話簿,跑在 Android 手機上。純前端,沒有後端、沒有帳號、不呼叫任何外部服務。

## 隱私

**這個 repo 是公開的,裡面只有程式碼,不放任何聯絡人資料。**

- 測試用的 vcf / csv 一律放 `/test-data/`,已被 `.gitignore` 擋住
- 不要用 `git add .`,明確指定檔案
- 程式碼、註解、commit message 裡不寫真實姓名或電話

資料只存在使用者手機的瀏覽器裡(IndexedDB),不會離開裝置。

## 技術

原生 JS(ES modules),沒有框架、沒有建置步驟。直接推靜態檔,GitHub Pages 直接吃。

```
index.html        首頁
manifest.json     PWA 設定
css/style.css
js/app.js
icons/            PWA 圖示
tools/            一次性工具(產圖示、抽字典),不進 App
```

## 開發

本機起一個靜態伺服器就能開(直接開檔案會因為 ES modules 的 CORS 限制而失敗):

```bash
python -m http.server 8000
```

解析器有一頁自動測試,開 `tests.html` 就會跑,全部用捏造的資料:
折行、QUOTED-PRINTABLE(含軟換行)、BIG5 退回、簡碼判定、CSV 引號逗號都涵蓋。
改到 `js/lib/` 底下任何東西之後,先看這頁全綠再推。

## 進度

- [x] 階段一 — 骨架、PWA 設定、上 Pages
- [x] 階段二 — IndexedDB、vCard/CSV 匯入、清單顯示(還缺真機 vcf 實測)
- [x] 階段三 — 撥號、常用度排序、分類、詳細頁、批次歸類、最近撥出
- [ ] 階段四 — 注音/拼音搜尋
- [x] 階段五 — 備份匯出還原、匯出 vcf 回三星、Service Worker 離線、釘選

## 改版時要一起動的三個地方

版本號散在三處,只改一處會出現「推了新版但手機拿到舊的」:

1. `index.html` 的 `?v=NN`(兩處:css 與 app.js)
2. `index.html` 的 `window.APP_VERSION`
3. `sw.js` 的 `VERSION`(**只放數字**,前面的 v 由 `CACHE` 自己加;
   寫成 `"v14"` 會拼出 `?v=v14`,預先快取的就變成不存在的檔案)

## 規則備忘

- **簡碼**:正好 7 碼且開頭是 6/7/8。撥號優先序是 簡碼 → 09 手機 → 其他
- **重匯不能洗掉使用者的修改**:匯入資料、使用統計、手動修改分三區存,匯入只覆蓋第一區
- **`start_url` 用相對路徑**:Pages 掛在子路徑下,寫 `/` 會 404
- **分類五類**:家人 / 同事 / 業主 / 下包 / 其他。匯入時對不到群組的一律丟「其他」,不要用姓名或公司去猜
- **業主有第二層**:常用四家(詮宏/漢威/帆宣/精誠)固定置頂,其餘照聯絡人的公司欄自動長出來。
  公司名一律取前兩字當鍵,免得「詮宏工程」跟「詮宏企業」被當成兩家
- **通話次數只能算 App 內的撥號**:網頁沒有權限讀 Android 系統通話記錄,不要假裝做得到
- **批次歸類的規則是使用者自己訂的**(見 `js/views/batch.js` 的 PRESETS),
  不是程式在猜。要加規則等他開口,不要自己推測他的記法
- **清單分批畫**:兩千多筆一次塞進 DOM,每次篩選要多花半秒。一次 120 筆,捲到底再續
- **CSS 一定要留 `[hidden] { display: none !important }`**:只要寫了 `.foo { display: flex }`,
  就會蓋掉瀏覽器內建的 `[hidden]`。`#sheet` 是整頁浮層,被蓋掉之後全畫面都點不到,
  而且它是透明的、完全看不出來。用 `.click()` 寫的測試也驗不到 —— 那會跳過命中判定。
  驗「按得到」要用 `document.elementFromPoint()`
- **檔案選擇鈕要讓真的 input 蓋在上面**(透明但存在),不要藏起來再用 label 或 JS 觸發,
  部分 Android 瀏覽器打不開檔案選單。也不要寫 `accept`,Drive 裡的 vcf 會變成不能選
- **`js/app.js` 用了頂層 await**,模組跑完時 `load` 事件早就過了。
  要在那之後掛 `window.addEventListener("load", …)` 一律先檢查 `document.readyState`,
  否則監聽器永遠不會被呼叫,而且不會報錯(Service Worker 就這樣靜靜地沒註冊)
