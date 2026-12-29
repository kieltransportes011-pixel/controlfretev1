// Notas digitalizadas, guardadas só no aparelho (IndexedDB) por até 30 dias. Não vai para o servidor.
import { isExpired } from './docScan';

export interface ScanRecord {
  id: string;
  userId: string; // o mesmo celular pode ter mais de uma conta
  at: string; // ISO
  name: string;
  pages: number;
  pdf: Blob;
  thumb?: Blob;
}

const DB = 'cf-scans';
const STORE = 'scans';

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  if (typeof indexedDB === 'undefined') { reject(new Error('sem IndexedDB')); return; }
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id' }); };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> => {
  const db = await open();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const r = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(r ? r.result : undefined); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); }; // ex.: celular sem espaço
  });
};

export const saveScan = async (rec: ScanRecord) => { await run('readwrite', s => { s.put(rec); }); };
export const deleteScan = async (id: string) => { await run('readwrite', s => { s.delete(id); }); };

// Lista as notas da conta e, de passagem, apaga as vencidas (de qualquer conta).
export const listScans = async (userId: string, now: Date = new Date()): Promise<ScanRecord[]> => {
  const all = (await run<ScanRecord[]>('readonly', s => s.getAll())) || [];
  const old = all.filter(r => isExpired(r.at, now));
  if (old.length) await run('readwrite', s => { old.forEach(r => s.delete(r.id)); });
  return all.filter(r => r.userId === userId && !old.includes(r)).sort((a, b) => b.at.localeCompare(a.at));
};
