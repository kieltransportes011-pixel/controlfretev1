// Recuperar quem começou a pagar e não terminou.
// Duas situações: o PIX/boleto foi gerado e não foi pago (fica "pending" no histórico de pagamentos),
// ou a pessoa abriu a tela do Mercado Pago e voltou sem pagar (guardado só neste aparelho).

export const CHECKOUT_STARTED_KEY = 'control_frete_checkout_iniciado';
export const RECOVERY_WINDOW_DAYS = 3;
const DAY = 86400000;

export interface StartedCheckout { at: number; plan: string; }
export interface PendingPayment { status: string; created_at: string; amount?: number; }

export type RecoveryState =
  | { kind: 'none' }
  | { kind: 'pix_pending'; amount?: number }
  | { kind: 'abandoned'; plan: string };

export const getRecoveryState = (p: { isPro: boolean; started: StartedCheckout | null; payments: PendingPayment[]; dismissedAt?: number | null; now?: number }): RecoveryState => {
  const now = p.now ?? Date.now();
  if (p.isPro) return { kind: 'none' };
  const recent = (t: number) => now - t <= RECOVERY_WINDOW_DAYS * DAY && now >= t;
  if (p.dismissedAt && now - p.dismissedAt < DAY) return { kind: 'none' };
  if (p.payments.some(x => x.status === 'approved' && recent(Date.parse(x.created_at)))) return { kind: 'none' };
  const pending = p.payments
    .filter(x => (x.status === 'pending' || x.status === 'in_process') && recent(Date.parse(x.created_at)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (pending) return { kind: 'pix_pending', amount: pending.amount };
  if (p.started && recent(p.started.at)) return { kind: 'abandoned', plan: p.started.plan };
  return { kind: 'none' };
};
