import React, { useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { PushPermission } from '../hooks/usePushNotifications';

// Cartão "Ativar avisos": aparece no app do celular depois do primeiro frete,
// para quem ainda não respondeu ao pedido de notificação.
// "Agora não" esconde por 14 dias.
const HIDE_KEY = 'control_frete_avisos_adiado_ate';
const HIDE_DAYS = 14;

export const shouldShowPushOptIn = (permission: PushPermission, freightCount: number, hiddenUntil: number | null, now = Date.now()) =>
  permission === 'prompt' && freightCount >= 1 && !(hiddenUntil && now < hiddenUntil);

interface Props {
  permission: PushPermission;
  freightCount: number;
  onActivate: () => Promise<PushPermission>;
}

export const PushOptInCard: React.FC<Props> = ({ permission, freightCount, onActivate }) => {
  const [hiddenUntil, setHiddenUntil] = useState<number | null>(() => {
    try { return Number(localStorage.getItem(HIDE_KEY)) || null; } catch { return null; }
  });
  const [busy, setBusy] = useState(false);
  if (!shouldShowPushOptIn(permission, freightCount, hiddenUntil)) return null;

  const later = () => {
    const until = Date.now() + HIDE_DAYS * 86400000;
    try { localStorage.setItem(HIDE_KEY, String(until)); } catch { /* só esconde agora */ }
    setHiddenUntil(until);
  };

  return (
    <div data-testid="push-optin" className="relative p-4 rounded-2xl border border-blue-200 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-800">
      <button onClick={later} aria-label="Fechar" className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:bg-blue-100 dark:hover:bg-slate-800">
        <X className="w-4 h-4" />
      </button>
      <div className="flex items-start gap-3 pr-8">
        <div className="p-2 rounded-xl bg-brand-secondary text-white shrink-0"><BellRing className="w-5 h-5" /></div>
        <div>
          <p className="text-sm font-black uppercase tracking-tight text-slate-800 dark:text-white">Quer que a gente te avise?</p>
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mt-1">
            Avisamos no celular quando um cliente tiver que te pagar, quando uma conta estiver vencendo e quando o documento do caminhão estiver perto de vencer.
          </p>
        </div>
      </div>
      <div className="flex gap-2 mt-3 pl-12">
        <button
          disabled={busy}
          onClick={async () => { setBusy(true); try { await onActivate(); } finally { setBusy(false); } }}
          className="px-4 py-2 rounded-lg text-[11px] font-black uppercase tracking-widest text-white bg-brand-secondary hover:opacity-90 disabled:opacity-60"
        >
          Ativar avisos
        </button>
        <button onClick={later} className="px-3 py-2 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-blue-100 dark:hover:bg-slate-800">
          Agora não
        </button>
      </div>
    </div>
  );
};
