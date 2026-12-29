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

// Lembretes para quem parou de lançar ou nunca lançou um frete.
export interface Push { title: string; body: string; }

// Contados do último frete ou despesa lançado. Depois do último prazo, para.
export const STOPPED_REMINDERS: Record<number, Push> = {
  7: { title: '🚚 Teve frete essa semana?', body: 'Lançar leva 20 segundos e mantém seu lucro do mês certinho.' },
  14: { title: 'Seu controle está parado há 2 semanas', body: 'Lance os fretes e gastos dessas semanas para não perder a conta do mês.' },
  21: { title: 'Sentimos sua falta no Control Frete', body: 'Seus dados estão salvos. Volte quando quiser e lance o que rodou.' },
  45: { title: 'Voltou a rodar?', body: 'Seus fretes continuam salvos. Lance o próximo e siga de onde parou.' },
  90: { title: 'Seu histórico está guardado', body: 'Abra o Control Frete e veja seus fretes anteriores.' },
};

// Contados do cadastro, para quem nunca lançou um frete.
export const NEVER_REMINDERS: Record<number, Push> = {
  2: { title: '🚚 Lance seu primeiro frete', body: 'Leva uns 20 segundos. Coloque o valor e veja quanto sobra no seu bolso.' },
  7: { title: 'Quanto sobrou do último frete?', body: 'Lance o valor e os gastos. O Control Frete faz a conta para você.' },
  30: { title: 'Sua conta continua pronta', body: 'Quando pegar o próximo frete, lance aqui e acompanhe seu lucro.' },
};

// Estreia dos lembretes de 45 e 90 dias e dos de quem nunca lançou. Nesse dia, quem já
// passou de algum desses prazos recebe um aviso só: o do último prazo que passou.
export const NEW_REMINDERS_START = '2027-01-05';
const NEW_STOPPED_FROM = 45;

const dayNumber = (day: string) => Date.parse(day + 'T00:00:00Z') / 86400000;
const previousDay = (day: string) => new Date((dayNumber(day) - 1) * 86400000).toISOString().slice(0, 10);
export const brasiliaDay = (d: Date | string) => spDate(new Date(d));

export interface ReminderUser { createdAt: string | null; lastEntryAt: string | null; totalFreights: number; }

const reminderForDay = (u: ReminderUser, day: string): Push | null => {
  const never = u.totalFreights === 0;
  const from = never ? u.createdAt : u.lastEntryAt;
  if (!from) return null;
  const reminders = never ? NEVER_REMINDERS : STOPPED_REMINDERS;
  const isNew = (d: number) => never || d >= NEW_STOPPED_FROM;
  const elapsed = dayNumber(day) - dayNumber(brasiliaDay(from));

  if (reminders[elapsed] && (!isNew(elapsed) || day >= NEW_REMINDERS_START)) return reminders[elapsed];
  if (day === NEW_REMINDERS_START) {
    const passed = Object.keys(reminders).map(Number).filter(d => isNew(d) && d < elapsed);
    if (passed.length) return reminders[Math.max(...passed)];
  }
  return null;
};

// Em dia de campanha ninguém recebe lembrete. No primeiro dia sem campanha saem também os
// que ficaram para trás, no máximo um por pessoa (o mais recente).
export const reminderPush = (u: ReminderUser, campaignDays: Set<string>, now: Date = new Date()): Push | null => {
  let day = brasiliaDay(now);
  if (campaignDays.has(day)) return null;
  do {
    const push = reminderForDay(u, day);
    if (push) return push;
    day = previousDay(day);
  } while (campaignDays.has(day));
  return null;
};
