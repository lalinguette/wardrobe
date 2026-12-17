// Thin IndexedDB wrapper. All data lives in the browser on the phone.
const DB = (() => {
  let db;
  function open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('wardrobe', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('items', { keyPath: 'id' });
        d.createObjectStore('outfits', { keyPath: 'id' });
        d.createObjectStore('photos', { keyPath: 'id' });
        d.createObjectStore('meta', { keyPath: 'key' });
      };
      r.onsuccess = () => { db = r.result; res(db); };
      r.onerror = () => rej(r.error);
    });
  }
  function run(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req ? req.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  return {
    open,
    all: s => run(s, 'readonly', st => st.getAll()),
    keys: s => run(s, 'readonly', st => st.getAllKeys()),
    get: (s, id) => run(s, 'readonly', st => st.get(id)),
    put: (s, obj) => run(s, 'readwrite', st => st.put(obj)),
    del: (s, id) => run(s, 'readwrite', st => st.delete(id)),
    clear: s => run(s, 'readwrite', st => st.clear()),
  };
})();
