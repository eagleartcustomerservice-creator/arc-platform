const DB_NAME = 'chroma-model-cache';
const STORE_NAME = 'models';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getFromStore(db: IDBDatabase, key: string): Promise<ArrayBuffer | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as ArrayBuffer | undefined);
    req.onerror = () => reject(req.error);
  });
}

function putInStore(db: IDBDatabase, key: string, value: ArrayBuffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(value, key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Load an ONNX model from IndexedDB cache, falling back to network fetch.
 * The cacheKey should include a version (e.g. 'u2net_lite_v1') so that
 * model updates invalidate the cache automatically.
 */
export async function loadModel(url: string, cacheKey: string): Promise<ArrayBuffer> {
  try {
    const db = await openDB();
    try {
      const cached = await getFromStore(db, cacheKey);
      if (cached) {
        db.close();
        return cached;
      }
    } catch {
      // IndexedDB read failed — fall through to fetch
    }

    const response = await fetch(url);
    if (!response.ok) {
      db.close();
      throw new Error(`Failed to fetch model: ${response.status}`);
    }
    const buffer = await response.arrayBuffer();

    try {
      await putInStore(db, cacheKey, buffer);
    } catch {
      // Cache write failed — not critical, model still usable
    }
    db.close();
    return buffer;
  } catch (err) {
    // If IndexedDB is entirely unavailable, try direct fetch
    if (err instanceof Error && err.message.startsWith('Failed to fetch')) {
      throw err;
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch model: ${response.status}`);
    return response.arrayBuffer();
  }
}

/**
 * Clear all cached models. Useful for debugging or forced re-download.
 */
export async function clearModelCache(): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
