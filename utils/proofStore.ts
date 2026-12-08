// Comprovantes de entrega (foto + quem recebeu), guardados só no celular (IndexedDB).
// Não vai para o servidor: fica 7 dias, para o entregador mostrar se alguém reclamar.

export interface ProofRecord {
  key: string; // `${routeId}:${stopId}`
  at: string; // ISO da entrega
  routeDate: string; // YYYY-MM-DD
  client: string;
  address: string;
  receivedText?: string;
  phone?: string;
  contactName?: string;
  photo?: Blob;
}

export const PROOF_DAYS = 7;
const DB = 'cf-proofs';
const STORE = 'proofs';

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  if (typeof indexedDB === 'undefined') { reject(new Error('sem IndexedDB')); return; }
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'key' }); };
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
  });
};

export const proofKey = (routeId: string, stopId: string) => `${routeId}:${stopId}`;

export const saveProof = async (rec: ProofRecord) => { await run('readwrite', s => { s.put(rec); }); };
export const getProof = async (key: string) => run<ProofRecord>('readonly', s => s.get(key));
export const deleteProof = async (key: string) => { await run('readwrite', s => { s.delete(key); }); };

export const listProofs = async (): Promise<ProofRecord[]> => {
  const all = (await run<ProofRecord[]>('readonly', s => s.getAll())) || [];
  return all.sort((a, b) => b.at.localeCompare(a.at));
};

// Apaga os mais velhos que 7 dias. Chamado ao abrir a rota.
export const pruneProofs = async (now: Date = new Date()) => {
  try {
    const limit = new Date(now.getTime() - PROOF_DAYS * 86400000).toISOString();
    const all = await listProofs();
    const old = all.filter(p => p.at < limit);
    if (old.length) await run('readwrite', s => { old.forEach(p => s.delete(p.key)); });
  } catch { /* sem IndexedDB: nada a fazer */ }
};

// Diminui a foto (lado maior 1280px, JPEG) para caber bem no celular.
export const compressPhoto = async (file: Blob, max = 1280, quality = 0.62): Promise<Blob> => {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const out = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', quality));
    return out && out.size < file.size ? out : file;
  } catch {
    return file;
  }
};
