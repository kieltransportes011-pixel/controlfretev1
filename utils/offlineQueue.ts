// Lançar sem internet: guarda o frete/despesa no aparelho e envia quando o sinal voltar.
// Cada lançamento recebe o id na hora (no aparelho), então reenviar nunca duplica:
// o envio usa "upsert ignorando repetidos" pelo id.

export const OFFLINE_QUEUE_KEY = 'control_frete_fila_offline';

export interface QueuedInsert {
  qid: string;
  table: 'freights' | 'expenses' | 'vehicle_odometer_readings';
  row: Record<string, any> & { id: string };
  label: string;          // ex.: "Frete Cerâmica Boa Vista R$ 3.200,00"
  createdAt: number;
}

export interface Storage { getItem(k: string): string | null; setItem(k: string, v: string): void; }

export const readQueue = (s: Storage): QueuedInsert[] => {
  try { const v = s.getItem(OFFLINE_QUEUE_KEY); return v ? JSON.parse(v) : []; } catch { return []; }
};
const writeQueue = (s: Storage, q: QueuedInsert[]) => { try { s.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(q)); } catch { /* sem espaço */ } };

export const enqueue = (s: Storage, item: Omit<QueuedInsert, 'qid' | 'createdAt'>, now = Date.now()) => {
  const q = readQueue(s);
  if (q.some(x => x.table === item.table && x.row.id === item.row.id)) return q; // já está na fila
  const next = [...q, { ...item, qid: `${item.table}:${item.row.id}`, createdAt: now }];
  writeQueue(s, next);
  return next;
};

// Erro de rede (sem sinal), diferente de erro do banco (ex.: limite do plano gratuito).
export const isNetworkError = (err: any, online = true) => {
  if (!online) return true;
  const msg = String(err?.message || err || '');
  return err instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(msg);
};

export interface FlushResult { sent: QueuedInsert[]; rejected: Array<{ item: QueuedInsert; message: string }>; remaining: QueuedInsert[]; }

// Envia na ordem em que foram lançados. Para no primeiro erro de rede (o resto espera o próximo sinal).
// Erro do banco descarta o item e avisa (não adianta tentar de novo).
export const flushQueue = async (s: Storage, send: (item: QueuedInsert) => Promise<{ error: any }>): Promise<FlushResult> => {
  const q = readQueue(s);
  const sent: QueuedInsert[] = [];
  const rejected: FlushResult['rejected'] = [];
  let i = 0;
  for (; i < q.length; i++) {
    let error: any = null;
    try { ({ error } = await send(q[i])); } catch (e) { error = e; }
    if (!error) { sent.push(q[i]); continue; }
    if (isNetworkError(error)) break;
    rejected.push({ item: q[i], message: String(error?.message || error) });
  }
  const remaining = q.slice(i);
  writeQueue(s, remaining);
  return { sent, rejected, remaining };
};

export const newId = () =>
  (globalThis.crypto && 'randomUUID' in globalThis.crypto)
    ? globalThis.crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16); });
