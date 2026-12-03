import React, { useState } from 'react';
import { Navigation, X } from 'lucide-react';
import { isEntryCardHidden, loadRoute, routeStats, setEntryCardHidden } from '../utils/deliveryRoute';

// Cartão do Início para a "Minha rota de hoje".
// Rota em andamento: mostra o progresso. Sem rota: convida a começar
// (e pode ser escondido por quem não faz entregas).
export const RouteEntryCard: React.FC<{ userId: string; onOpen: () => void }> = ({ userId, onOpen }) => {
  const [hidden, setHidden] = useState(() => isEntryCardHidden(userId));
  const route = loadRoute(userId);
  const stats = route ? routeStats(route) : null;

  if (route && stats) {
    return (
      <button onClick={onOpen} data-testid="cartao-rota" className="w-full text-left rounded-2xl p-4 bg-gradient-to-r from-blue-700 to-brand text-white shadow-lg shadow-brand/20 flex items-center gap-3">
        <div className="bg-white/20 p-2 rounded-xl shrink-0"><Navigation className="w-5 h-5" /></div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-black uppercase tracking-tight">Rota {route.client} em andamento</p>
          <p className="text-[11px] opacity-90 font-bold">{stats.doneStops} de {stats.totalStops} paradas · {stats.deliveredPackages} pacotes entregues</p>
        </div>
        <span className="bg-white text-brand px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest shrink-0">Continuar</span>
      </button>
    );
  }

  if (hidden) return null;
  return (
    <div data-testid="cartao-rota" className="relative rounded-2xl p-4 bg-gradient-to-r from-blue-700 to-brand text-white shadow-lg shadow-brand/20">
      <button onClick={() => { setEntryCardHidden(userId, true); setHidden(true); }} className="absolute top-2.5 right-2.5 p-1 rounded-lg bg-white/10 hover:bg-white/20" aria-label="Não faço entregas">
        <X className="w-4 h-4" />
      </button>
      <span className="text-[9px] font-black tracking-widest bg-emerald-500 px-2 py-0.5 rounded-full">NOVO</span>
      <p className="text-lg font-black mt-2">Minha rota de hoje</p>
      <p className="text-sm text-blue-100 mt-0.5 pr-6">Faz entregas porta a porta? Monte a lista de paradas, vá de uma em uma e veja quanto sobrou no fim do dia.</p>
      <button onClick={onOpen} className="mt-3 w-full bg-white text-brand py-3 rounded-xl text-xs font-black uppercase tracking-widest">Começar rota</button>
    </div>
  );
};
