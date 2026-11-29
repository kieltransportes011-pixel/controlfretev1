// Mesma regra de utils/proRenewal.ts (tela), usada pela rotina diária de avisos.
// Dias de calendário no horário de Brasília.

const spDate = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

export const calendarDaysUntil = (target: string | Date, now: Date = new Date()) => {
  const a = Date.parse(spDate(now) + 'T00:00:00Z');
  const b = Date.parse(spDate(new Date(target)) + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
};

// Em quais dias sai notificação: 7, 3 e 1 dia antes, no dia, e 1 dia depois de vencer.
// A rotina roda 1x por dia, então cada aviso sai uma vez só, sem precisar de coluna nova.
export const renewalPushFor = (premiumUntil: string, now: Date = new Date()): { title: string; body: string } | null => {
  const d = calendarDaysUntil(premiumUntil, now);
  if (d === 7 || d === 3) return { title: `⏳ Seu PRO vence em ${d} dias`, body: 'O PRO não renova sozinho. Renove pelo app para continuar com fretes ilimitados e histórico completo.' };
  if (d === 1) return { title: '⏳ Seu PRO vence amanhã', body: 'Renove hoje pelo app para não perder os fretes ilimitados e o recibo com a sua logo.' };
  if (d === 0) return { title: '⚠️ Seu PRO vence hoje', body: 'Renove pelo app para continuar sem limites. Seus dados continuam salvos.' };
  if (d === -1) return { title: 'Seu PRO venceu', body: 'Sua conta voltou para o plano gratuito (5 fretes por mês). Volte para o PRO pelo app quando quiser.' };
  return null;
};
