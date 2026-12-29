// Liga a manutenção à tela Contas. A conta nasce com o MESMO id da manutenção:
// é assim que o app sabe que uma pertence à outra, sem coluna nova no banco.
// Sem dependências, para poder ser testado fora do app.
type Source = 'COMPANY' | 'DRIVER' | 'RESERVE';

export type MaintenancePayment =
  | { mode: 'PAID'; source: Source }
  | { mode: 'LATER'; dueDate: string }
  | { mode: 'NONE' };

interface LogLike { id: string; date: string; description: string; cost: number }
interface BillLike { id: string; status: string; description: string; value: number; due_date: string; payment_source?: string | null }

// Conta a gravar para esta manutenção (null = não lançar no Contas).
export const billForMaintenance = (log: LogLike, payment: MaintenancePayment, plate?: string) => {
  if (payment.mode === 'NONE' || !(log.cost > 0)) return null;
  const paid = payment.mode === 'PAID';
  return {
    id: log.id,
    description: `Manutenção${plate ? ` ${plate}` : ''}: ${log.description.trim()}`,
    value: log.cost,
    due_date: payment.mode === 'PAID' ? log.date : payment.dueDate,
    status: paid ? 'pago' as const : 'aberto' as const,
    recurrence: 'unica' as const,
    payment_source: payment.mode === 'PAID' ? payment.source : null,
  };
};

export const billOfLog = <T extends { id: string }>(logId: string, bills: T[]): T | undefined => bills.find(b => b.id === logId);

const paidWithSource = (b: BillLike, ids: Set<string>) => b.status === 'pago' && !!b.payment_source && ids.has(b.id);

// Manutenções já pagas no Contas, no formato de despesa, para o Início descontar
// da empresa, do motorista ou da reserva. As outras contas pagas ficam como estavam.
export const paidMaintenanceExpenses = (bills: BillLike[], logs: Array<{ id: string }>) => {
  const ids = new Set(logs.map(l => l.id));
  return bills.filter(b => paidWithSource(b, ids)).map(b => ({
    id: b.id, date: b.due_date, description: b.description, value: b.value,
    source: b.payment_source as Source, category: 'MAINTENANCE' as const,
  }));
};

// Para o Histórico: a conta de manutenção paga leva a origem e a categoria,
// que o fechamento e a planilha do contador usam.
export const tagMaintenanceBills = <T extends BillLike>(bills: T[], logs: Array<{ id: string }>): T[] => {
  const ids = new Set(logs.map(l => l.id));
  return bills.map(b => paidWithSource(b, ids) ? { ...b, source: b.payment_source, category: 'MAINTENANCE' } : b);
};

const NAME: Record<string, string> = { COMPANY: 'Empresa', DRIVER: 'Motorista', RESERVE: 'Reserva' };
export const billBadge = (b: Pick<BillLike, 'status' | 'due_date' | 'payment_source'>) =>
  b.status === 'pago'
    ? `Pago${b.payment_source ? ` · ${NAME[b.payment_source] || b.payment_source}` : ''}`
    : `A pagar ${b.due_date.slice(8, 10)}/${b.due_date.slice(5, 7)}`;
