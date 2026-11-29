// Contas da tela Histórico. Sem dependências, para poder ser testado fora do app.
// Datas vêm como 'YYYY-MM-DD'; comparamos pelo texto para não sofrer com fuso.
import { isOpenReceivable, openValue } from './finance.ts';

export type HistKind = 'FREIGHT' | 'EXTRA' | 'EXPENSE' | 'BILL';
export type HistFilter = 'ALL' | 'FREIGHTS' | 'EXPENSES' | 'RECEIVABLE';

export interface HistItem {
  id: string;
  kind: HistKind;
  date: string;       // 'YYYY-MM-DD'
  value: number;      // sempre positivo; o sinal vem do tipo
  isIncome: boolean;
  title: string;
  search: string;     // texto já normalizado para a busca
  raw: any;
}

export const CATEGORY_LABEL: Record<string, string> = {
  FUEL: 'Combustível', MAINTENANCE: 'Manutenção', TOLL: 'Pedágio', FOOD: 'Alimentação', OTHER: 'Outros',
};
export const SOURCE_LABEL: Record<string, string> = { COMPANY: 'Empresa', DRIVER: 'Motorista', RESERVE: 'Reserva' };

const pad = (n: number) => String(n).padStart(2, '0');
export const monthKeyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const shiftMonthKey = (key: string, delta: number) => {
  const [y, m] = key.split('-').map(Number);
  return monthKeyOf(new Date(y, m - 1 + delta, 1));
};

const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

// "Hoje", "Ontem" ou "Qui, 26 nov"
export const dayLabel = (date: string, now = new Date()) => {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  const day = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  return `${WEEKDAYS[day.getDay()]}, ${d} ${MONTHS_SHORT[m - 1]}`;
};

export const normalize = (s: string) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export const routeOf = (f: { origin?: string; destination?: string }) =>
  f.origin && f.destination ? `${f.origin} → ${f.destination}` : (f.origin || f.destination || '');

// Junta as quatro fontes numa lista só, do mais novo para o mais antigo.
export const buildItems = (
  freights: any[], expenses: any[], extras: any[] = [], bills: any[] = [],
): HistItem[] => {
  const items: HistItem[] = [
    ...freights.map(f => ({
      id: f.id, kind: 'FREIGHT' as const, date: (f.date || '').slice(0, 10), value: Number(f.totalValue) || 0, isIncome: true,
      title: f.client || 'Cliente avulso', search: normalize([f.client, f.origin, f.destination, f.description].filter(Boolean).join(' ')), raw: f,
    })),
    ...extras.map(e => ({
      id: e.id, kind: 'EXTRA' as const, date: (e.date || '').slice(0, 10), value: Number(e.value) || 0, isIncome: true,
      title: e.description || 'Entrada extra', search: normalize(`${e.description || ''} entrada extra`), raw: e,
    })),
    ...expenses.map(e => ({
      id: e.id, kind: 'EXPENSE' as const, date: (e.date || '').slice(0, 10), value: Number(e.value) || 0, isIncome: false,
      title: e.description || 'Gasto', search: normalize(`${e.description || ''} ${CATEGORY_LABEL[e.category] || ''}`), raw: e,
    })),
    ...bills.filter(b => b.status === 'pago').map(b => ({
      id: b.id, kind: 'BILL' as const, date: (b.due_date || '').slice(0, 10), value: Number(b.value) || 0, isIncome: false,
      title: b.description || 'Conta paga', search: normalize(`${b.description || ''} conta paga`), raw: b,
    })),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date));
};

export type Period = { kind: 'MONTH'; month: string } | { kind: 'CUSTOM'; start: string; end: string };

export const inPeriod = (date: string, p: Period) =>
  p.kind === 'MONTH' ? date.slice(0, 7) === p.month : (!p.start || date >= p.start) && (!p.end || date <= p.end);

export const matchesFilter = (i: HistItem, f: HistFilter) => {
  if (f === 'FREIGHTS') return i.kind === 'FREIGHT' || i.kind === 'EXTRA';
  if (f === 'EXPENSES') return !i.isIncome;
  if (f === 'RECEIVABLE') return i.kind === 'FREIGHT' && isOpenReceivable(i.raw);
  return true;
};

export const matchesSearch = (i: HistItem, q: string) => {
  const words = normalize(q).split(/\s+/).filter(Boolean);
  return words.every(w => i.search.includes(w));
};

// Entrou (fretes + entradas extras), saiu (gastos + contas pagas) e o resultado.
// "aReceber" é a parte dos fretes do período que ainda não entrou no caixa.
export const periodSummary = (items: HistItem[]) => {
  const entrou = items.filter(i => i.isIncome).reduce((s, i) => s + i.value, 0);
  const saiu = items.filter(i => !i.isIncome).reduce((s, i) => s + i.value, 0);
  const aReceber = items.filter(i => i.kind === 'FREIGHT' && isOpenReceivable(i.raw)).reduce((s, i) => s + openValue(i.raw), 0);
  return { entrou, saiu, resultado: entrou - saiu, aReceber };
};

export interface DayGroup { date: string; items: HistItem[]; total: number }

// Agrupa por dia (mais novo primeiro), com o saldo do dia.
export const groupByDay = (items: HistItem[]): DayGroup[] => {
  const map = new Map<string, HistItem[]>();
  [...items].sort((a, b) => b.date.localeCompare(a.date)).forEach(i => {
    if (!map.has(i.date)) map.set(i.date, []);
    map.get(i.date)!.push(i);
  });
  return [...map.entries()].map(([date, list]) => ({
    date, items: list, total: list.reduce((s, i) => s + (i.isIncome ? i.value : -i.value), 0),
  }));
};

export type FreightTag = 'pago' | 'parcial' | 'a receber';
export const freightTag = (f: { status?: string; receivedValue?: number; pendingValue?: number; totalValue: number }): FreightTag => {
  if (!f.status || f.status === 'PAID') return 'pago';
  if (f.status === 'PARTIAL' || (f.receivedValue || 0) > 0) return 'parcial';
  return 'a receber';
};

// Plano grátis: o mês todo ficou antes do limite?
export const monthFullyLocked = (month: string, cutoff: string) => `${month}-31` < cutoff;
