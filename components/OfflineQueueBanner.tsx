import React from 'react';
import { CloudOff, Loader2, RefreshCw } from 'lucide-react';
import type { QueuedInsert } from '../utils/offlineQueue';

// Faixa "lançamentos esperando sinal". Some sozinha quando tudo foi enviado.
export const OfflineQueueBanner: React.FC<{ items: QueuedInsert[]; syncing: boolean; onRetry: () => void }> = ({ items, syncing, onRetry }) => {
  if (items.length === 0) return null;
  const n = items.length;
  return (
    <div data-testid="fila-offline" className="mb-4 p-3 rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 flex items-center gap-3">
      <div className="p-2 rounded-xl bg-amber-500 text-white shrink-0"><CloudOff className="w-4 h-4" /></div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-black uppercase tracking-tight text-slate-800 dark:text-white">
          {n === 1 ? '1 lançamento esperando sinal' : `${n} lançamentos esperando sinal`}
        </p>
        <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
          Está salvo neste celular e vai ser enviado sozinho quando a internet voltar. {items.map(i => i.label).join(' · ')}
        </p>
      </div>
      <button onClick={onRetry} disabled={syncing} className="shrink-0 p-2 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/40" aria-label="Tentar enviar agora">
        {syncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
      </button>
    </div>
  );
};
