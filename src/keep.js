// What has to be there again after a reload: kept in this browser (IndexedDB), never sent anywhere.
// Where the browser offers no storage, nothing is kept and the player chooses again.

const DB = 'dyno-garage';
const STORE = 'handles';

function store(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const transaction = db.transaction(STORE, mode);
        const request = run(transaction.objectStore(STORE));
        transaction.oncomplete = () => { resolve(request.result); db.close(); };
        transaction.onabort = () => { reject(transaction.error); db.close(); };
      } catch (error) {
        // Some values cannot be kept, for instance a stand-in for a file handle.
        db.close();
        reject(error);
      }
    };
  });
}

export const keep = (key, value) => store('readwrite', (s) => s.put(value, key)).then(() => true).catch(() => false);
export const recall = (key) => store('readonly', (s) => s.get(key)).catch(() => undefined);
export const forget = (key) => store('readwrite', (s) => s.delete(key)).catch(() => {});
