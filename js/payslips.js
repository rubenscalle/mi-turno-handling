// Los PDF de las nóminas se quedan en el móvil (IndexedDB). No se suben a ningún sitio ni entran en la copia de seguridad.
const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('miturno-nominas', 1);
  req.onupgradeneeded = () => req.result.createObjectStore('nominas', { keyPath: 'id' });
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('nominas', mode);
      const req = action(tx.objectStore('nominas'));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// mismo mes y mismo nombre de archivo se sustituye; otro documento del mes (la paga, por ejemplo) se añade
export const savePayslip = ({ month, date, kind }, file) => run('readwrite', s => s.put({ id: `${month}|${file.name}`, month, date, kind, name: file.name, file }));
export const updatePayslip = record => run('readwrite', s => s.put(record));
export const removePayslip = id => run('readwrite', s => s.delete(id));
export const getPayslip = id => run('readonly', s => s.get(id));
// la más reciente primero
export const listPayslips = async () => (await run('readonly', s => s.getAll())).sort((a, b) => b.month.localeCompare(a.month) || (b.date ?? '').localeCompare(a.date ?? '') || a.name.localeCompare(b.name));
