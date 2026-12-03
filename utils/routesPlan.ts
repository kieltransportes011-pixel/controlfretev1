// PRO Entregas: PRO + gestor de rotas ("Minha rota de hoje" com ordenação automática).
//
// Preços aprovados pelo Kiel em 03/12/2026:
//   mensal R$ 19,90 · anual R$ 199,90
//   upgrade de quem já é PRO: R$ 12,50 por mês que falta do PRO (mínimo R$ 10,00)
// O valor COBRADO sai do servidor (supabase/functions/_shared/pricing.ts),
// que usa as mesmas contas. Se mudar aqui, mude lá também.
//
// Lançamento: tudo fica escondido até VITE_ROTAS=on na Vercel.
// Administradores (role = admin) já enxergam, para testar antes do lançamento.

export const ROUTES_MONTHLY_PRICE = 19.9;
export const ROUTES_ANNUAL_PRICE = 199.9;
export const UPGRADE_PER_MONTH = 12.5;
export const UPGRADE_MIN = 10;
export const UPGRADE_MAX_MONTHS = 12;

export const formatBRL = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const routesFeatureEnabled = (role?: string) =>
  (import.meta as any).env?.VITE_ROTAS === 'on' || role === 'admin';

// Quantos meses de PRO ainda faltam (arredondado; sem data = 12 meses).
export const remainingProMonths = (premiumUntil: string | null | undefined, now: number = Date.now()) => {
  if (!premiumUntil) return UPGRADE_MAX_MONTHS;
  const until = new Date(premiumUntil).getTime();
  if (!Number.isFinite(until) || until <= now) return 0;
  const days = (until - now) / 86400000;
  return Math.min(UPGRADE_MAX_MONTHS, Math.max(1, Math.round(days / 30.4)));
};

export const upgradePrice = (premiumUntil: string | null | undefined, now: number = Date.now()) => {
  const months = remainingProMonths(premiumUntil, now);
  if (months <= 0) return null; // PRO vencido: compra o PRO Entregas normal
  return { months, price: months <= 1 ? UPGRADE_MIN : Math.round(months * UPGRADE_PER_MONTH * 100) / 100 };
};

export const hasRoutesPlan = (u: { isPremium?: boolean; rotasUntil?: string | null } | null | undefined, now: number = Date.now()) =>
  !!u && !!u.isPremium && !!u.rotasUntil && new Date(u.rotasUntil).getTime() >= now;
