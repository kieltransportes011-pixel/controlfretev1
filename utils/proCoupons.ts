// Cupons de 30 dias PRO: regras de texto usadas no app e no painel admin.
// A conferência de verdade (limite, validade, 1 por pessoa) é feita no banco,
// pela função redeem_pro_coupon.

export const SITE_URL = 'https://www.controlfrete.com.br';

export interface ProCoupon {
  id: string;
  code: string;
  note: string | null;
  days: number;
  max_uses: number;
  uses_count: number;
  expires_at: string;
  active: boolean;
  created_at: string;
  paid_after: number;
}

export type CouponError =
  | 'not_logged' | 'not_found' | 'inactive' | 'expired'
  | 'sold_out' | 'already_used' | 'already_pro';

export type CouponStatus = 'ativo' | 'esgotado' | 'vencido' | 'desativado';

// Tira espaços e deixa em maiúsculas: " fretesp 30 " -> "FRETESP30".
export const normalizeCouponCode = (code: string) =>
  (code || '').replace(/\s+/g, '').toUpperCase();

// Mesma regra do banco: 3 a 30 letras, números ou hífen.
export const isValidCouponCode = (code: string) =>
  /^[A-Z0-9-]{3,30}$/.test(normalizeCouponCode(code));

export const formatDateBR = (iso: string | Date) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Sao_Paulo' });

export const couponErrorMessage = (error: string, expiresAt?: string | null): string => {
  switch (error as CouponError) {
    case 'not_found': return 'Código não encontrado. Confira se digitou certo.';
    case 'inactive': return 'Este cupom não está mais valendo.';
    case 'expired': return expiresAt ? `Este cupom venceu em ${formatDateBR(expiresAt)}.` : 'Este cupom já venceu.';
    case 'sold_out': return 'Este cupom já foi usado por todas as pessoas permitidas.';
    case 'already_used': return 'Você já usou um cupom de PRO nesta conta.';
    case 'already_pro': return 'Sua conta já está no PRO. O cupom é para quem ainda não é PRO.';
    case 'not_logged': return 'Entre na sua conta para usar o cupom.';
    default: return 'Não foi possível usar o cupom agora. Tente de novo em instantes.';
  }
};

export const couponStatus = (c: Pick<ProCoupon, 'active' | 'expires_at' | 'uses_count' | 'max_uses'>, now: number = Date.now()): CouponStatus => {
  if (!c.active) return 'desativado';
  if (new Date(c.expires_at).getTime() < now) return 'vencido';
  if (c.uses_count >= c.max_uses) return 'esgotado';
  return 'ativo';
};

// Link para mandar no grupo: abre o cadastro com o cupom já preenchido.
export const couponLink = (code: string) => `${SITE_URL}/?cupom=${encodeURIComponent(normalizeCouponCode(code))}`;

// Mensagem pronta para colar no WhatsApp do grupo.
export const couponShareText = (code: string, days = 30) =>
  `🚚 Ganhe ${days} dias do Control Frete PRO, de graça!\n` +
  `Controle seus fretes, recibos e contas pelo celular.\n\n` +
  `Cupom: *${normalizeCouponCode(code)}*\n` +
  `Cadastre-se pelo link: ${couponLink(code)}`;

// Validade padrão de um cupom novo: daqui a 30 dias, no fim do dia (horário de Brasília).
export const defaultCouponExpiry = (now: Date = new Date()) => {
  const d = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10); // yyyy-mm-dd para o campo de data
};

// "2026-12-31" (campo de data) -> fim do dia em Brasília (UTC-3).
export const endOfDayBrasilia = (yyyyMmDd: string) => new Date(`${yyyyMmDd}T23:59:59-03:00`).toISOString();

// Cupom guardado entre o link (?cupom=) e o fim do cadastro.
export const PENDING_COUPON_KEY = 'cf_pending_coupon';
