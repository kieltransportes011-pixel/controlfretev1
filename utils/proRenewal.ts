// Aviso de renovação do PRO.
// O PRO é uma compra avulsa (não renova sozinho), então o app avisa antes de vencer
// e logo depois que venceu. As contas são feitas em dias de calendário no horário de Brasília.

export const RENEWAL_WARN_DAYS = 7;      // começa a avisar 7 dias antes
export const RENEWAL_EXPIRED_DAYS = 30;  // mostra "seu PRO venceu" por 30 dias

const spDate = (d: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

// Dias de calendário entre hoje e a data (positivo = no futuro, 0 = hoje, negativo = passou).
export const calendarDaysUntil = (target: string | Date, now: Date = new Date()) => {
  const a = Date.parse(spDate(now) + 'T00:00:00Z');
  const b = Date.parse(spDate(new Date(target)) + 'T00:00:00Z');
  return Math.round((b - a) / 86400000);
};

export type RenewalState =
  | { kind: 'none' }
  | { kind: 'expiring'; daysLeft: number; until: Date }
  | { kind: 'expired'; daysAgo: number; until: Date };

export const getRenewalState = (premiumUntil: string | null | undefined, now: Date = new Date()): RenewalState => {
  if (!premiumUntil) return { kind: 'none' }; // PRO sem data não vence
  const until = new Date(premiumUntil);
  if (isNaN(until.getTime())) return { kind: 'none' };
  if (now.getTime() <= until.getTime()) {
    const daysLeft = calendarDaysUntil(until, now);
    return daysLeft <= RENEWAL_WARN_DAYS ? { kind: 'expiring', daysLeft, until } : { kind: 'none' };
  }
  const daysAgo = -calendarDaysUntil(until, now);
  return daysAgo <= RENEWAL_EXPIRED_DAYS ? { kind: 'expired', daysAgo, until } : { kind: 'none' };
};

export const renewalTitle = (s: RenewalState) => {
  if (s.kind === 'expiring') {
    if (s.daysLeft <= 0) return 'Seu PRO vence hoje';
    if (s.daysLeft === 1) return 'Seu PRO vence amanhã';
    return `Seu PRO vence em ${s.daysLeft} dias`;
  }
  if (s.kind === 'expired') return 'Seu PRO venceu';
  return '';
};
