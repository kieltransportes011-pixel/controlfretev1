import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2, Map as MapIcon, RefreshCw } from 'lucide-react';
import { supabase } from '../supabase';
import { GOOGLE_FREE_REQUESTS, OptimizationRow, monthStartSaoPaulo, summarizeUsage } from '../utils/routesUsage';

// Quadro "Rotas" do painel: quanto o "Ordenar" do PRO Rotas está gastando do Google
// e onde ver o consumo do Mapbox (desenho do mapa) e o aviso de gasto do Google.

const usd = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'USD' });
const int = (n: number) => n.toLocaleString('pt-BR');

const Box: React.FC<{ label: string; value: string; hint?: string; tone?: string }> = ({ label, value, hint, tone = 'text-white' }) => (
  <div className="bg-[#12283F] p-4 border border-white/10 rounded-md">
    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
    <p className={`mt-1 text-2xl font-black ${tone}`}>{value}</p>
    {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
  </div>
);

export const AdminRoutesUsage: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<OptimizationRow[]>([]);
  const [prevRows, setPrevRows] = useState<OptimizationRow[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [subscribers, setSubscribers] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const now = new Date();
      const start = monthStartSaoPaulo(now).toISOString();
      const prevStart = monthStartSaoPaulo(now, 1).toISOString();
      const [cur, prev, subs] = await Promise.all([
        supabase.from('route_optimizations').select('user_id, created_at, stops_count, requests_count').gte('created_at', start).limit(10000),
        supabase.from('route_optimizations').select('user_id, created_at, stops_count, requests_count').gte('created_at', prevStart).lt('created_at', start).limit(10000),
        supabase.from('profiles').select('id', { count: 'exact', head: true }).gt('rotas_until', now.toISOString()),
      ]);
      if (cur.error) throw cur.error;
      const list = (cur.data ?? []) as OptimizationRow[];
      setRows(list);
      setPrevRows((prev.data ?? []) as OptimizationRow[]);
      setSubscribers(subs.error ? null : subs.count ?? 0);
      const ids = [...new Set(list.map(r => r.user_id))].slice(0, 200);
      if (ids.length) {
        const { data } = await supabase.from('profiles').select('id, name, email').in('id', ids);
        setNames(new Map((data ?? []).map((p: any) => [p.id, p.name || p.email || 'Sem nome'])));
      }
    } catch (e: any) {
      setError(e?.message || 'Não foi possível carregar o consumo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const s = summarizeUsage(rows);
  const prev = summarizeUsage(prevRows);
  const usedPct = Math.min(100, Math.round(s.requests / GOOGLE_FREE_REQUESTS * 100));

  return (
    <div className="space-y-4 animate-in slide-in-from-bottom-5 duration-300" data-testid="admin-rotas">
      <div className="bg-[#12283F] p-4 border border-white/10 rounded-md flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-blue-400 mb-1">
            <MapIcon className="w-5 h-5" />
            <h2 className="text-sm font-bold uppercase tracking-widest text-white">Consumo do Rotas</h2>
          </div>
          <p className="text-[11px] text-slate-400">
            Cada "Ordenar" usa o Google (1 pedido a cada 25 paradas). O Google dá {int(GOOGLE_FREE_REQUESTS)} pedidos grátis por mês; depois, US$ 10 a cada 1.000.
          </p>
        </div>
        <button onClick={load} className="shrink-0 p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/5" title="Atualizar">
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {loading && rows.length === 0 ? (
        <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-blue-400" /></div>
      ) : error ? (
        <p className="text-sm text-red-400" data-testid="rotas-erro">{error}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3" data-testid="rotas-resumo">
            <Box label="Ordenações no mês" value={int(s.optimizations)} hint={`${int(s.users)} ${s.users === 1 ? 'pessoa' : 'pessoas'} · mês passado: ${int(prev.optimizations)}`} />
            <Box label="Pedidos ao Google" value={int(s.requests)} hint={`${int(s.freeLeft)} grátis restantes`} />
            <Box label="Custo no mês" value={usd(s.costUsd)} hint={`Previsão do mês: ${usd(s.projectedCostUsd)}`} tone={s.costUsd > 0 ? 'text-amber-400' : 'text-green-400'} />
            <Box label="Assinantes PRO Rotas" value={subscribers === null ? '–' : int(subscribers)} hint="Com o plano ativo hoje" />
          </div>

          <div className="bg-[#12283F] p-4 border border-white/10 rounded-md">
            <div className="flex justify-between text-[11px] text-slate-400 mb-2">
              <span>Grátis do Google usado</span>
              <span data-testid="rotas-uso">{usedPct}% · previsão do mês: {int(s.projectedRequests)} pedidos</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className={`h-full ${usedPct >= 90 ? 'bg-red-500' : usedPct >= 60 ? 'bg-amber-400' : 'bg-green-500'}`} style={{ width: `${usedPct}%` }} />
            </div>
          </div>

          <div className="bg-[#12283F] p-4 border border-white/10 rounded-md">
            <h3 className="text-[11px] font-bold uppercase tracking-widest text-slate-400 mb-3">Quem mais ordenou no mês</h3>
            {s.topUsers.length === 0 ? (
              <p className="text-sm text-slate-400">Ninguém ordenou rota este mês.</p>
            ) : (
              <ul className="divide-y divide-white/5" data-testid="rotas-usuarios">
                {s.topUsers.slice(0, 10).map(u => (
                  <li key={u.user_id} className="py-2 flex justify-between text-sm">
                    <span className="text-white truncate">{names.get(u.user_id) || 'Usuário'}</span>
                    <span className="text-slate-400 shrink-0">{int(u.count)} {u.count === 1 ? 'ordenação' : 'ordenações'} · {int(u.requests)} {u.requests === 1 ? 'pedido' : 'pedidos'}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <a href="https://console.cloud.google.com/billing/budgets" target="_blank" rel="noreferrer" className="bg-[#12283F] p-4 border border-white/10 rounded-md hover:border-blue-400/50 flex items-center justify-between">
              <span><span className="block text-sm font-bold text-white">Gasto real no Google</span><span className="text-[11px] text-slate-400">Aviso por e-mail em R$ 25, R$ 45 e R$ 50 no mês</span></span>
              <ExternalLink className="w-4 h-4 text-slate-400" />
            </a>
            <a href="https://console.mapbox.com/account/statistics/" target="_blank" rel="noreferrer" className="bg-[#12283F] p-4 border border-white/10 rounded-md hover:border-blue-400/50 flex items-center justify-between">
              <span><span className="block text-sm font-bold text-white">Consumo do mapa (Mapbox)</span><span className="text-[11px] text-slate-400">Desenho do mapa: o Mapbox mostra o uso do mês</span></span>
              <ExternalLink className="w-4 h-4 text-slate-400" />
            </a>
          </div>
        </>
      )}
    </div>
  );
};
