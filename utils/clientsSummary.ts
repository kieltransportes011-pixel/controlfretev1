// Resumo dos clientes da tela Clientes: junta os clientes cadastrados com os nomes
// que aparecem nos fretes. Sem dependências, para poder ser testado fora do app.
import { daysUntil, isOpenReceivable, openValue } from './finance.ts';

export const normName = (s?: string | null) =>
  (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

interface FreightLike {
  id: string; date: string; client?: string; totalValue: number; status: string;
  receivedValue?: number; pendingValue?: number; dueDate?: string; origin?: string; destination?: string;
}
interface ClientLike { id: string; name: string; phone?: string | null; doc?: string | null; city?: string | null; state?: string | null }

export interface ClientSummary<F extends FreightLike = FreightLike, C extends ClientLike = ClientLike> {
  key: string;
  name: string;
  record?: C;          // cadastro, se existir
  freights: F[];       // do mais novo para o mais antigo
  open: F[];           // fretes com saldo a receber, do vencimento mais antigo para o mais novo
  total: number;       // faturado em todos os fretes
  monthTotal: number;  // faturado no mês atual
  pending: number;     // falta receber
  overdue: number;     // parte do que falta receber que já venceu
  lastDate?: string;
}

export const summarizeClients = <F extends FreightLike, C extends ClientLike>(clients: C[], freights: F[], now = new Date()) => {
  const map = new Map<string, ClientSummary<F, C>>();
  const get = (name: string) => {
    const key = normName(name);
    if (!key) return null;
    let s = map.get(key);
    if (!s) {
      s = { key, name: name.trim(), freights: [], open: [], total: 0, monthTotal: 0, pending: 0, overdue: 0 };
      map.set(key, s);
    }
    return s;
  };
  for (const c of clients) {
    const s = get(c.name);
    if (s && !s.record) { s.record = c; s.name = c.name.trim(); }
  }
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  for (const f of freights) {
    const s = get(f.client || '');
    if (!s) continue;
    s.freights.push(f);
    const v = Number(f.totalValue) || 0;
    s.total += v;
    if ((f.date || '').slice(0, 7) === ym) s.monthTotal += v;
    if (!s.lastDate || f.date > s.lastDate) s.lastDate = f.date;
    if (isOpenReceivable(f)) {
      const o = openValue(f);
      if (o > 0) {
        s.open.push(f);
        s.pending += o;
        const d = daysUntil(f.dueDate, now);
        if (d !== null && d < 0) s.overdue += o;
      }
    }
  }
  const list = Array.from(map.values());
  for (const s of list) {
    s.freights.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    s.open.sort((a, b) => (a.dueDate || a.date || '9999').localeCompare(b.dueDate || b.date || '9999'));
  }
  return list;
};

export type ClientFilter = 'all' | 'owing' | 'top';

export const filterClients = <S extends ClientSummary<any, any>>(list: S[], filter: ClientFilter, search = '') => {
  const q = normName(search);
  const digits = search.replace(/\D/g, '');
  let out = list.filter(s => !q
    || normName(s.name).includes(q)
    || normName(s.record?.city).includes(q)
    || (digits.length >= 3 && (s.record?.doc || '').replace(/\D/g, '').includes(digits)));
  if (filter === 'owing') out = out.filter(s => s.pending > 0).sort((a, b) => b.overdue - a.overdue || b.pending - a.pending);
  else if (filter === 'top') out = out.filter(s => s.freights.length > 0).sort((a, b) => b.freights.length - a.freights.length || b.total - a.total);
  else out = out.sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || '') || a.name.localeCompare(b.name));
  return out;
};
