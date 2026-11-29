// Contas do painel do Início. Sem dependências, para poder ser testado fora do app.
// Datas dos lançamentos vêm como 'YYYY-MM-DD'; comparamos pelo texto do mês para não sofrer com fuso.

interface FreightLike {
  id: string;
  date: string;
  client?: string;
  totalValue: number;
  status: 'PAID' | 'PARTIAL' | 'PENDING';
  receivedValue?: number;
  pendingValue?: number;
  dueDate?: string;
  origin?: string;
  destination?: string;
  distance_km?: number;
  created_at?: string;
}
interface ValueLike { date: string; value: number; }

const pad = (n: number) => String(n).padStart(2, '0');
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export const todayKey = (d: Date) => `${monthKey(d)}-${pad(d.getDate())}`;
const shiftMonth = (d: Date, delta: number) => new Date(d.getFullYear(), d.getMonth() + delta, 1);
const inMonth = (date: string, key: string) => (date || '').slice(0, 7) === key;
const sum = (rows: number[]) => rows.reduce((s, v) => s + (Number(v) || 0), 0);

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const monthName = (d: Date) => MONTHS[d.getMonth()];

export interface MonthResult {
  income: number;      // fretes + entradas extras
  expenses: number;
  profit: number;
  freightCount: number;
  km: number;
}

export const monthResult = (freights: FreightLike[], expenses: ValueLike[], extras: ValueLike[], key: string): MonthResult => {
  const fr = freights.filter(f => inMonth(f.date, key));
  const income = sum(fr.map(f => f.totalValue)) + sum(extras.filter(e => inMonth(e.date, key)).map(e => e.value));
  const exp = sum(expenses.filter(e => inMonth(e.date, key)).map(e => e.value));
  return { income, expenses: exp, profit: income - exp, freightCount: fr.length, km: sum(fr.map(f => f.distance_km || 0)) };
};

export interface ProfitSummary {
  current: MonthResult;
  previous: MonthResult;
  diff: number;              // lucro deste mês - lucro do mês anterior
  costPerKm: number | null;  // gastos do mês / km rodados nos fretes do mês
  monthName: string;
  previousMonthName: string;
  goalPct: number | null;    // faturamento / meta
}

export const profitSummary = (freights: FreightLike[], expenses: ValueLike[], extras: ValueLike[], goal: number | undefined, now = new Date()): ProfitSummary => {
  const current = monthResult(freights, expenses, extras, monthKey(now));
  const prevDate = shiftMonth(now, -1);
  const previous = monthResult(freights, expenses, extras, monthKey(prevDate));
  return {
    current,
    previous,
    diff: current.profit - previous.profit,
    costPerKm: current.km > 0 ? current.expenses / current.km : null,
    monthName: monthName(now),
    previousMonthName: monthName(prevDate),
    goalPct: goal && goal > 0 ? Math.round((current.income / goal) * 100) : null,
  };
};

// Quanto falta receber de um frete (mesma regra da Agenda).
export const openAmount = (f: FreightLike) => {
  if (f.status === 'PAID') return 0;
  if (typeof f.pendingValue === 'number' && f.pendingValue > 0) return f.pendingValue;
  return Math.max(0, (f.totalValue || 0) - (f.receivedValue || 0));
};

export const receivables = (freights: FreightLike[], now = new Date()) => {
  const today = todayKey(now);
  let total = 0, overdue = 0, overdueCount = 0, count = 0;
  for (const f of freights) {
    const open = openAmount(f);
    if (open <= 0) continue;
    total += open; count++;
    if (f.dueDate && f.dueDate.slice(0, 10) < today) { overdue += open; overdueCount++; }
  }
  return { total, count, overdue, overdueCount };
};

export const lastMonthsSeries = (freights: FreightLike[], expenses: ValueLike[], extras: ValueLike[], months = 6, now = new Date()) =>
  Array.from({ length: months }, (_, i) => {
    const d = shiftMonth(now, i - (months - 1));
    const r = monthResult(freights, expenses, extras, monthKey(d));
    return { key: monthKey(d), name: MONTHS_SHORT[d.getMonth()], faturamento: r.income, gastos: r.expenses };
  });

export type FreightTag = { kind: 'paid' | 'open' | 'late'; label: string };

export const freightTag = (f: FreightLike, now = new Date()): FreightTag => {
  if (openAmount(f) <= 0) return { kind: 'paid', label: 'Pago' };
  const due = f.dueDate ? f.dueDate.slice(0, 10) : '';
  if (due && due < todayKey(now)) return { kind: 'late', label: 'Atrasado' };
  if (due) return { kind: 'open', label: `A receber ${due.slice(8, 10)}/${due.slice(5, 7)}` };
  return { kind: 'open', label: 'A receber' };
};

export const latestFreights = <T extends FreightLike>(freights: T[], n = 3): T[] =>
  [...freights].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || '')).slice(0, n);

export const greeting = (now = new Date()) => {
  const h = now.getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};

export const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';
