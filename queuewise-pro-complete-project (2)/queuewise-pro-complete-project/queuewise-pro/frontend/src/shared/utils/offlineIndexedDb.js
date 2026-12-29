const DATABASE_NAME = "queuewise-pro";
const DATABASE_VERSION = 1;
const TOKEN_STORE = "offline-tokens";

let databasePromise;

function openDatabase() {
  if (!("indexedDB" in window)) {
    return Promise.reject(new Error("This browser does not support offline ticket storage."));
  }
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(TOKEN_STORE)) {
          database.createObjectStore(TOKEN_STORE, { keyPath: "clientSyncId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Unable to open offline ticket storage."));
      request.onblocked = () => reject(new Error("Offline ticket storage is blocked by another open tab."));
    });
  }
  return databasePromise;
}

async function transact(mode, operation) {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(TOKEN_STORE, mode);
    const store = transaction.objectStore(TOKEN_STORE);
    let result;
    try {
      result = operation(store);
    } catch (error) {
      transaction.abort();
      reject(error);
      return;
    }

    let value;
    if (result && typeof result === "object" && "onsuccess" in result) {
      result.onsuccess = () => { value = result.result; };
      result.onerror = () => reject(result.error || new Error("Offline ticket storage request failed."));
    }
    transaction.oncomplete = () => resolve(value);
    transaction.onerror = () => reject(transaction.error || new Error("Offline ticket storage transaction failed."));
    transaction.onabort = () => reject(transaction.error || new Error("Offline ticket storage transaction was aborted."));
  });
}

function createSyncId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return `OFF-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export async function queueOfflineToken(item) {
  const list = await getOfflineTokens();
  const orgTokens = list.filter((token) => token.orgCode === item.orgCode);
  const sequence = orgTokens.reduce((highest, token) => {
    const match = String(token.localTokenNo || "").match(/^OFF-(\d+)$/);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0) + 1;
  const entry = {
    ...item,
    clientSyncId: item.clientSyncId || createSyncId(),
    localTokenNo: `OFF-${String(sequence).padStart(3, "0")}`,
    offlineIssuedAt: new Date().toISOString(),
  };
  await transact("readwrite", (store) => store.add(entry));
  return entry;
}

export async function getOfflineTokens() {
  const result = await transact("readonly", (store) => store.getAll());
  return (result || []).sort((a, b) => a.offlineIssuedAt.localeCompare(b.offlineIssuedAt));
}

export async function removeOfflineTokens(clientSyncIds) {
  if (!clientSyncIds.length) return;
  await transact("readwrite", (store) => {
    clientSyncIds.forEach((id) => store.delete(id));
  });
}

export async function clearOfflineTokens() {
  await transact("readwrite", (store) => store.clear());
}
