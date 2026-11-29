import React, { useState } from 'react';
import { Crown, Clock, X } from 'lucide-react';
import { RenewalState, renewalTitle } from '../utils/proRenewal';
import { FREE_MONTHLY_FREIGHTS, FREE_HISTORY_DAYS } from '../utils/freePlan';

// Cartão de renovação do PRO no Painel.
// "Agora não" esconde só até o dia seguinte; o aviso volta enquanto o PRO estiver perto de vencer.
const HIDE_KEY = 'control_frete_renovacao_adiada';
const todayKey = () => new Date().toISOString().slice(0, 10);

interface Props {
  state: RenewalState;
  onRenew: () => void;
}

export const ProRenewalCard: React.FC<Props> = ({ state, onRenew }) => {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(HIDE_KEY) === todayKey(); } catch { return false; }
  });
  if (state.kind === 'none' || hidden) return null;

  const hide = () => {
    try { localStorage.setItem(HIDE_KEY, todayKey()); } catch { /* sem armazenamento: só esconde agora */ }
    setHidden(true);
  };

  const expired = state.kind === 'expired';
  const urgent = expired || state.daysLeft <= 1;
  const until = state.until.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

  return (
    <div
      data-testid="pro-renewal-card"
      className={`relative p-4 rounded-2xl border shadow-sm ${urgent
        ? 'bg-amber-50 border-amber-300 dark:bg-amber-900/20 dark:border-amber-700'
        : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800'}`}
    >
      <button onClick={hide} aria-label="Fechar aviso de renovação" className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
        <X className="w-4 h-4" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <div className={`p-2 rounded-xl shrink-0 ${urgent ? 'bg-amber-500 text-white' : 'bg-brand/10 text-brand dark:bg-blue-500/20 dark:text-blue-300'}`}>
          {expired ? <Crown className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-black uppercase tracking-tight text-slate-800 dark:text-white">{renewalTitle(state)}</p>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">
            {expired
              ? `Seu PRO valeu até ${until}. Agora a conta está no plano gratuito: ${FREE_MONTHLY_FREIGHTS} fretes por mês, histórico de ${FREE_HISTORY_DAYS} dias e recibo sem a sua logo. Seus dados continuam salvos.`
              : `Seu PRO vale até ${until} e não renova sozinho. Renove para continuar com fretes ilimitados, histórico completo e recibo com a sua logo.`}
          </p>
        </div>
      </div>
      <div className="flex gap-2 mt-3 pl-12">
        <button onClick={onRenew} className={`px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest text-white ${urgent ? 'bg-amber-600 hover:bg-amber-700' : 'bg-brand dark:bg-blue-600 hover:opacity-90'}`}>
          {expired ? 'Voltar para o PRO' : 'Renovar PRO'}
        </button>
        <button onClick={hide} className="px-3 py-2 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">
          Agora não
        </button>
      </div>
    </div>
  );
};
