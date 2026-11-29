// Regras das notificações de retorno ao app (resumo do mês e lembrete de lançamento).
// Sem dependências, para poder ser testado fora do servidor.

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v || 0).replace(/\u00a0/g, ' ');

const spDate = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

// Mês anterior ao "agora" (no horário de Brasília): início e fim em YYYY-MM-DD e o nome.
export const previousMonth = (now: Date = new Date()) => {
  const [y, m] = spDate(now).split('-').map(Number);
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  const name = new Date(Date.UTC(py, pm - 1, 15)).toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' });
  return { start: `${py}-${pad(pm)}-01`, end: `${py}-${pad(pm)}-${pad(last)}`, name };
};

export interface MonthTotals { freightCount: number; income: number; expenses: number; }

export const monthlySummaryPush = (t: MonthTotals, monthName: string, isFreePlan: boolean) => {
  if (t.freightCount === 0) return null; // quem não lançou nada recebe o lembrete, não o resumo
  const profit = t.income - t.expenses;
  const fretes = t.freightCount === 1 ? '1 frete' : `${t.freightCount} fretes`;
  const title = `📊 Seu ${monthName}: ${brl(t.income)} faturados`;
  let body = `${fretes} e ${profit >= 0 ? 'lucro' : 'prejuízo'} de ${brl(Math.abs(profit))} depois das despesas. Toque para ver o fechamento completo.`;
  if (isFreePlan) body += ' No PRO você baixa o PDF e a planilha para o contador.';
  return { title, body };
};

// Lembrete para quem parou de lançar: 7, 14 e 21 dias sem lançar nada, e depois para.
export const REMINDER_DAYS = [7, 14, 21];
export const daysBetween = (from: string | Date, now: Date = new Date()) =>
  Math.round((Date.parse(spDate(now) + 'T00:00:00Z') - Date.parse(spDate(new Date(from)) + 'T00:00:00Z')) / 86400000);

export const inactivityPush = (lastEntryAt: string | null, totalFreights: number, now: Date = new Date()) => {
  if (!lastEntryAt || totalFreights === 0) return null; // nunca lançou: isso é tarefa do "Comece por aqui"
  const d = daysBetween(lastEntryAt, now);
  if (!REMINDER_DAYS.includes(d)) return null;
  if (d === 7) return { title: '🚚 Teve frete essa semana?', body: 'Lançar leva 20 segundos e mantém seu lucro do mês certinho.' };
  if (d === 14) return { title: 'Seu controle está parado há 2 semanas', body: 'Lance os fretes e gastos dessas semanas para não perder a conta do mês.' };
  return { title: 'Sentimos sua falta no Control Frete', body: 'Seus dados estão salvos. Volte quando quiser e lance o que rodou.' };
};
