// Contas da tela Contas (a receber e a pagar). Sem dependências, para poder ser testado fora do app.

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

// Dias até o vencimento ('YYYY-MM-DD'), contando dias de calendário. Negativo = vencido. null = sem data.
export const daysUntil = (due?: string | null, now = new Date()): number | null => {
  if (!due) return null;
  const [y, m, d] = due.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  return Math.round((new Date(y, m - 1, d).getTime() - startOfDay(now).getTime()) / 86400000);
};

export const dueLabel = (due?: string | null, now = new Date()): string => {
  const days = daysUntil(due, now);
  if (days === null) return 'sem data';
  if (days < -1) return `venceu há ${-days} dias`;
  if (days === -1) return 'venceu ontem';
  if (days === 0) return 'vence hoje';
  if (days === 1) return 'vence amanhã';
  if (days <= 7) return `vence em ${days} dias`;
  return `vence ${due!.slice(8, 10)}/${due!.slice(5, 7)}`;
};

export type DueGroup = 'late' | 'soon' | 'later';
export const SOON_DAYS = 7;

export const dueGroup = (due?: string | null, now = new Date()): DueGroup => {
  const days = daysUntil(due, now);
  if (days === null) return 'later';
  if (days < 0) return 'late';
  if (days <= SOON_DAYS) return 'soon';
  return 'later';
};

export interface Grouped<T> { key: DueGroup; items: T[]; total: number }

// Separa em Atrasados / Próximos 7 dias / Mais pra frente, cada grupo ordenado pelo vencimento.
export const groupByDue = <T>(items: T[], getDue: (t: T) => string | null | undefined, getValue: (t: T) => number, now = new Date()): Grouped<T>[] => {
  const order: DueGroup[] = ['late', 'soon', 'later'];
  const sorted = [...items].sort((a, b) => (getDue(a) || '9999').localeCompare(getDue(b) || '9999'));
  return order
    .map(key => {
      const list = sorted.filter(i => dueGroup(getDue(i), now) === key);
      return { key, items: list, total: list.reduce((s, i) => s + (Number(getValue(i)) || 0), 0) };
    })
    .filter(g => g.items.length > 0);
};

export const GROUP_TITLE: Record<DueGroup, string> = {
  late: 'Atrasados',
  soon: 'Próximos 7 dias',
  later: 'Mais pra frente',
};

interface ReceivableLike { status: string; totalValue: number; receivedValue?: number; pendingValue?: number; dueDate?: string }
interface PayableLike { status: string; value: number; due_date: string }

// Mesma regra da lista: frete não pago com saldo pendente (ou nada recebido).
export const isOpenReceivable = (f: ReceivableLike) => f.status !== 'PAID' && ((f.pendingValue || 0) > 0 || (f.receivedValue || 0) === 0);
export const openValue = (f: ReceivableLike) => ((f.pendingValue || 0) > 0 ? f.pendingValue! : Math.max(0, f.totalValue - (f.receivedValue || 0)));

// Próximos 30 dias: o que entra e o que sai, contando também o que já está atrasado.
// Recebível sem data entra na conta (o dinheiro é esperado, só não tem dia marcado).
export const cashflow = (freights: ReceivableLike[], bills: PayableLike[], horizonDays = 30, now = new Date()) => {
  const within = (due?: string | null) => { const d = daysUntil(due, now); return d === null || d <= horizonDays; };
  const entra = freights.filter(f => isOpenReceivable(f) && within(f.dueDate)).reduce((s, f) => s + openValue(f), 0);
  const sai = bills.filter(b => b.status === 'aberto' && within(b.due_date)).reduce((s, b) => s + (Number(b.value) || 0), 0);
  return { entra, sai, sobra: entra - sai };
};
