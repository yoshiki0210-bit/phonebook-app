// 離線快取。只做這件事,不做背景同步。
//
// 版本號一定要跟著改版一起加。少了這步,你推了新程式上去,手機打開還是舊版,
// 而且怎麼重整都不會變 —— 這是 PWA 開發最常卡住的地方。
// activate 時把不是這一版的快取全部刪掉。

// 只放數字。index.html 寫的是 ?v=14,這裡若存成 "v14" 就會拼出 ?v=v14,
// 網址對不上,預先快取的等於是不存在的檔案。
const VERSION = "18";
const CACHE = `phonebook-v${VERSION}`;

// 網址要跟 index.html 裡寫的一模一樣(含 ?v=),不然會變成快取不到還多存一份
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  `./css/style.css?v=${VERSION}`,
  `./js/app.js?v=${VERSION}`,
  "./js/store.js",
  "./js/ui.js",
  "./js/lib/phone.js",
  "./js/lib/vcard.js",
  "./js/lib/csv.js",
  "./js/lib/db.js",
  "./js/lib/import.js",
  "./js/lib/rules.js",
  "./js/views/detail.js",
  "./js/views/batch.js",
  "./js/views/recent.js",
  "./js/views/data.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // 個別抓,有一個檔失敗不要害整包裝不起來。
      // cache:"reload" 不可省 —— 少了它會拿瀏覽器自己的舊副本來填快取,
      // 結果版本號換了、快取名也換了,跑的還是上一版的程式。
      // 只有 app.js 與 css 帶 ?v=,其他模組網址不變,最容易中這一招。
      .then((c) => Promise.all(ASSETS.map((u) =>
        c.add(new Request(u, { cache: "reload" })).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/** 網路優先,但不要讓爛訊號把畫面卡死 —— 逾時就改用快取。 */
function networkFirst(req, timeoutMs = 3000) {
  return new Promise((resolve) => {
    let done = false;
    const fallback = () => {
      if (done) return;
      done = true;
      caches.match(req).then((hit) => resolve(hit || caches.match("./index.html")));
    };
    const timer = setTimeout(fallback, timeoutMs);

    fetch(req)
      .then((res) => {
        clearTimeout(timer);
        if (done) return;
        done = true;
        caches.open(CACHE).then((c) => c.put(req, res.clone()));
        resolve(res);
      })
      .catch(() => { clearTimeout(timer); fallback(); });
  });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== location.origin) return;

  // 開頁面走網路優先,才不會改版後一直看到舊畫面
  if (req.mode === "navigate") {
    e.respondWith(networkFirst(req));
    return;
  }

  // 其他檔案(css/js/圖示)網址都帶版本號,直接吃快取最快
  e.respondWith(
    caches.match(req).then((hit) =>
      hit ||
      fetch(req).then((res) => {
        if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
        return res;
      }).catch(() => hit)
    )
  );
});
