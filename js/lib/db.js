// IndexedDB 的薄封裝。用 localStorage 存聯絡人會撞容量上限,而且它是同步的,
// 幾百筆加上注音索引就會卡住畫面,所以這裡不留那條路。
//
// 三個 store 是刻意分開的:
//   contacts  —— 從手機匯進來的,每次匯入整批覆蓋
//   stats     —— 撥號次數、釘選,匯入絕對不動
//   overrides —— 使用者自己改的、自己加的,匯入絕對不動
// 統計或修改只要混進 contacts,重匯就會被洗掉,而且不會報錯。

const DB_NAME = "phonebook";
const DB_VERSION = 1;

export const CONTACTS = "contacts";
export const STATS = "stats";
export const OVERRIDES = "overrides";

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [CONTACTS, STATS, OVERRIDES]) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(storeName, mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, mode);
        const req = fn(tx.objectStore(storeName));
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

export const getAll = (store) => run(store, "readonly", (s) => s.getAll());
export const get = (store, id) => run(store, "readonly", (s) => s.get(id));
export const put = (store, item) => run(store, "readwrite", (s) => s.put(item));
export const del = (store, id) => run(store, "readwrite", (s) => s.delete(id));
export const count = (store) => run(store, "readonly", (s) => s.count());

/** 整批寫入。只有 contacts 會用到 clear,stats 與 overrides 永遠不清。 */
export function replaceAll(store, items) {
  return run(store, "readwrite", (s) => {
    s.clear();
    for (const item of items) s.put(item);
    return null;
  });
}

export function putMany(store, items) {
  return run(store, "readwrite", (s) => {
    for (const item of items) s.put(item);
    return null;
  });
}
