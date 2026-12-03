// Un almacén clave-valor mínimo en IndexedDB. Hace falta para lo que localStorage
// no puede guardar: el acceso a un archivo (FileSystemFileHandle) y sus bytes,
// que tienen que sobrevivir a la recarga de la página al cambiar de fuente.

const DB = 'matheditor';
const STORE = 'kv';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror    = () => reject(tx.error);
      tx.onabort    = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Los fallos (navegación privada, almacenamiento bloqueado) no rompen nada: solo
// se pierde la posibilidad de reanudar.
export const idbGet = key => run('readonly',  s => s.get(key)).catch(() => undefined);
export const idbSet = (key, value) => run('readwrite', s => s.put(value, key)).catch(() => {});
export const idbDel = key => run('readwrite', s => s.delete(key)).catch(() => {});
