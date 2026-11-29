import React, { useEffect, useState } from 'react';
import { CreditCard, X } from 'lucide-react';
import { supabase } from '../supabase';
import { CHECKOUT_STARTED_KEY, getRecoveryState, PendingPayment, RecoveryState, StartedCheckout } from '../utils/checkoutRecovery';

// "Seu PRO está quase lá": para quem começou a pagar e não terminou (até 3 dias).
const DISMISS_KEY = 'control_frete_recuperar_pagamento_adiado';
const read = <T,>(k: string): T | null => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };

interface Props { userId: string; isPro: boolean; onFinish: () => void; }

export const CheckoutRecoveryCard: React.FC<Props> = ({ userId, isPro, onFinish }) => {
  const [state, setState] = useState<RecoveryState>({ kind: 'none' });

  useEffect(() => {
    if (isPro) { setState({ kind: 'none' }); return; }
    let cancelled = false;
    (async () => {
      const since = new Date(Date.now() - 4 * 86400000).toISOString();
      const { data } = await supabase.from('payment_history').select('status, created_at, amount').eq('user_id', userId).gte('created_at', since);
      if (cancelled) return;
      setState(getRecoveryState({ isPro, started: read<StartedCheckout>(CHECKOUT_STARTED_KEY), payments: (data ?? []) as PendingPayment[], dismissedAt: read<number>(DISMISS_KEY) }));
    })();
    return () => { cancelled = true; };
  }, [userId, isPro]);

  if (state.kind === 'none') return null;
  const dismiss = () => { try { localStorage.setItem(DISMISS_KEY, JSON.stringify(Date.now())); } catch { /* só esconde */ } setState({ kind: 'none' }); };
  const pix = state.kind === 'pix_pending';

  return (
    <div data-testid="recuperar-pagamento" className="relative p-4 rounded-2xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 dark:border-emerald-800">
      <button onClick={dismiss} aria-label="Fechar" className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:bg-emerald-100 dark:hover:bg-slate-800"><X className="w-4 h-4" /></button>
      <div className="flex items-start gap-3 pr-8">
        <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0"><CreditCard className="w-5 h-5" /></div>
        <div>
          <p className="text-sm font-black uppercase tracking-tight text-slate-800 dark:text-white">Seu PRO está quase lá</p>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">
            {pix
              ? 'O seu PIX foi gerado, mas ainda não recebemos o pagamento. Se já pagou, o PRO libera em alguns minutos. Se não, é só gerar de novo.'
              : 'Você começou a assinatura e não terminou. Se aconteceu algum problema no pagamento, tente de novo ou fale com o suporte.'}
          </p>
        </div>
      </div>
      <div className="flex gap-2 mt-3 pl-12">
        <button onClick={onFinish} className="px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest text-white bg-emerald-600 hover:bg-emerald-700">Concluir pagamento</button>
        <button onClick={dismiss} className="px-3 py-2 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-emerald-100 dark:hover:bg-slate-800">Agora não</button>
      </div>
    </div>
  );
};
