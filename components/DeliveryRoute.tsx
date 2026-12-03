import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Navigation, Check, X, Plus, Trash2, Lock, Wand2, RotateCcw, Package, ClipboardPaste, Keyboard, Crown, Loader2 } from 'lucide-react';
import { AppSettings, Expense, User } from '../types';
import { supabase } from '../supabase';
import { formatCurrency } from '../utils';
import { useToast } from '../contexts/ToastContext';
import {
  DeliveryRoute as Route,
  FailReason,
  FAIL_REASONS,
  FREE_ROUTE_STOP_LIMIT,
  MAX_ROUTE_STOPS,
  addStops,
  applyOrder,
  closeDaySummary,
  defaultPaymentDate,
  formatDuration,
  loadRoute,
  localDateKey,
  markDelivered,
  markFailed,
  navigationUrl,
  newRoute,
  nextStop,
  parsePastedStops,
  removeStop,
  routeDescription,
  routeStats,
  saveRoute,
  stopLimitFor,
  undoStop,
} from '../utils/deliveryRoute';

export interface CloseDayFreight {
  date: string;
  client: string;
  totalValue: number;
  dueDate: string;
  received: boolean;
  description: string;
  distance_km?: number;
}

interface DeliveryRouteProps {
  user: User;
  hasRoutesPlan: boolean;
  expenses: Expense[];
  settings: AppSettings;
  onBack: () => void;
  onUpgrade: () => void;
  // Grava o frete do dia. Devolve true se deu certo (ou ficou na fila sem internet).
  onCloseDay: (f: CloseDayFreight) => Promise<boolean>;
}

const CLIENTS = ['Shopee', 'Mercado Livre', 'Amazon', 'Loggi', 'J&T'];
const NAV_KEY = 'cf_delivery_nav_app';

const parseMoney = (s: string) => {
  const n = Number(String(s).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const fmtDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });

const Sheet: React.FC<{ onClose: () => void; children: React.ReactNode; testId?: string }> = ({ onClose, children, testId }) => (
  <div className="fixed inset-0 z-[70] flex items-end md:items-center justify-center" data-testid={testId}>
    <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" onClick={onClose} />
    <div className="relative w-full md:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-3xl p-5 pb-8 max-h-[92vh] overflow-y-auto shadow-2xl">
      <div className="w-10 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-4 md:hidden" />
      {children}
    </div>
  </div>
);

export const DeliveryRoute: React.FC<DeliveryRouteProps> = ({ user, hasRoutesPlan, expenses, onBack, onUpgrade, onCloseDay }) => {
  const { success: toastSuccess, error: toastError } = useToast();
  const [route, setRoute] = useState<Route | null>(() => loadRoute(user.id));
  const [clientChoice, setClientChoice] = useState('Shopee');
  const [customClient, setCustomClient] = useState('');
  const [sheet, setSheet] = useState<null | 'add' | 'fail' | 'close'>(null);
  const [addMode, setAddMode] = useState<'paste' | 'type'>('paste');
  const [pasteText, setPasteText] = useState('');
  const [typed, setTyped] = useState({ address: '', packages: '1', note: '' });
  const [failReason, setFailReason] = useState<FailReason>('not_home');
  const [failNote, setFailNote] = useState('');
  const [failStopId, setFailStopId] = useState<string | null>(null);
  const [closeMode, setCloseMode] = useState<'route' | 'package'>('route');
  const [closeValue, setCloseValue] = useState('');
  const [closeKm, setCloseKm] = useState('');
  const [payDate, setPayDate] = useState(defaultPaymentDate());
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  // Resumo do dia fechado: guardado no celular para não sumir se a tela recarregar
  // (o app atualiza os dados logo depois de salvar o frete).
  const closedKey = `cf_delivery_closed_${user.id}`;
  const [closed, setClosedState] = useState<null | { stats: ReturnType<typeof routeStats>; net: number; gross: number; client: string; payDate: string; received: boolean; returns: Route['stops'] }>(() => {
    try { const raw = localStorage.getItem(closedKey); return raw ? JSON.parse(raw) : null; } catch { return null; }
  });
  const setClosed = (v: typeof closed) => {
    setClosedState(v);
    try { if (v) localStorage.setItem(closedKey, JSON.stringify(v)); else localStorage.removeItem(closedKey); } catch { /* ok */ }
  };
  const [navApp, setNavApp] = useState<'waze' | 'google'>(() => {
    try { return localStorage.getItem(NAV_KEY) === 'google' ? 'google' : 'waze'; } catch { return 'waze'; }
  });
  const [, tick] = useState(0);

  // Atualiza o "na rua há" a cada minuto
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { saveRoute(user.id, route); }, [route, user.id]);

  const limit = stopLimitFor(hasRoutesPlan);
  const stats = useMemo(() => (route ? routeStats(route) : null), [route, route?.stops]);
  const next = route ? nextStop(route) : undefined;
  const parsed = useMemo(() => parsePastedStops(pasteText), [pasteText]);

  // Abastecimento e pedágio lançados hoje (Despesas)
  const today = localDateKey();
  const fuelToday = useMemo(() => expenses.filter(e => e.date === today && e.category === 'FUEL').reduce((a, e) => a + Number(e.value || 0), 0), [expenses, today]);
  const otherToday = useMemo(() => expenses.filter(e => e.date === today && e.category === 'TOLL').reduce((a, e) => a + Number(e.value || 0), 0), [expenses, today]);

  const summary = useMemo(() => {
    if (!stats) return null;
    const v = parseMoney(closeValue);
    return closeDaySummary(stats, { mode: closeMode, routeValue: v, perPackage: v, fuelToday, otherToday, km: parseMoney(closeKm) || undefined });
  }, [stats, closeMode, closeValue, closeKm, fuelToday, otherToday]);

  const setNav = (app: 'waze' | 'google') => {
    setNavApp(app);
    try { localStorage.setItem(NAV_KEY, app); } catch { /* ok */ }
  };

  const start = () => {
    const client = clientChoice === 'Outro' ? (customClient.trim() || 'Entregas') : clientChoice;
    setRoute(newRoute(client));
    setSheet('add');
  };

  const handleAdd = (items: ReturnType<typeof parsePastedStops>) => {
    if (!route || items.length === 0) return;
    const r = addStops(route, items, limit);
    setRoute(r.route);
    if (r.skipped > 0) {
      if (hasRoutesPlan) toastError(`A rota vai até ${MAX_ROUTE_STOPS} paradas. ${r.skipped} ficaram de fora.`);
      else toastError(`Sem o PRO Entregas a rota vai até ${FREE_ROUTE_STOP_LIMIT} paradas. ${r.skipped} ficaram de fora.`);
    } else {
      toastSuccess(`${r.added} ${r.added === 1 ? 'parada adicionada' : 'paradas adicionadas'}`);
    }
    setPasteText('');
    setTyped({ address: '', packages: '1', note: '' });
    setSheet(null);
  };

  const openNav = (s: Route['stops'][number]) => window.open(navigationUrl(s, navApp), '_blank');

  const getPosition = () => new Promise<{ lat: number; lng: number } | null>((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 },
    );
  });

  const optimize = async () => {
    if (!route) return;
    if (!hasRoutesPlan) { onUpgrade(); return; }
    const pending = route.stops.filter(s => s.status === 'pending');
    if (pending.length < 2) { toastError('Precisa de pelo menos 2 paradas para ordenar.'); return; }
    setOptimizing(true);
    try {
      const origin = await getPosition();
      const { data, error } = await supabase.functions.invoke('optimize-route', {
        body: { origin, stops: pending.map(s => ({ id: s.id, address: s.address, lat: s.lat, lng: s.lng })) },
      });
      if (error) {
        let msg = 'Não foi possível ordenar agora.';
        try { const b = await (error as any).context?.json?.(); if (b?.error) msg = b.error; } catch { /* ok */ }
        throw new Error(msg);
      }
      if (!data?.order) throw new Error(data?.error || 'Não foi possível ordenar agora.');
      setRoute(applyOrder(route, data.order, data.coords || {}));
      const left = typeof data.remainingToday === 'number' ? ` Você ainda pode ordenar ${data.remainingToday}x hoje.` : '';
      toastSuccess(`Rota ordenada${data.distanceKm ? ` (${String(data.distanceKm).replace('.', ',')} km)` : ''}.${left}`);
    } catch (e: any) {
      toastError(e?.message || 'Não foi possível ordenar agora.');
    } finally {
      setOptimizing(false);
    }
  };

  const confirmFail = () => {
    if (!route || !failStopId) return;
    setRoute(markFailed(route, failStopId, failReason, failNote));
    setFailNote('');
    setFailReason('not_home');
    setFailStopId(null);
    setSheet(null);
  };

  const confirmClose = async () => {
    if (!route || !stats || !summary) return;
    if (summary.gross <= 0) { toastError(closeMode === 'route' ? 'Informe quanto vale a rota.' : 'Informe o valor por pacote.'); return; }
    setSaving(true);
    const km = parseMoney(closeKm) || undefined;
    const ok = await onCloseDay({
      date: route.date,
      client: route.client,
      totalValue: summary.gross,
      dueDate: payDate,
      received: alreadyPaid,
      description: routeDescription(stats, km),
      distance_km: km,
    });
    setSaving(false);
    if (!ok) return;
    setClosed({ stats, net: summary.net, gross: summary.gross, client: route.client, payDate, received: alreadyPaid, returns: route.stops.filter(s => s.status !== 'delivered') });
    saveRoute(user.id, null); // grava já (a tela pode recarregar logo depois de salvar)
    setRoute(null);
    setSheet(null);
    setCloseValue('');
    setCloseKm('');
  };

  // ---------- Dia fechado ----------
  if (closed) {
    return (
      <div className="pb-32 space-y-5 animate-fadeIn" data-testid="rota-fechada">
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-6 text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 flex items-center justify-center mx-auto mb-3"><Check className="w-8 h-8" strokeWidth={3} /></div>
          <h1 className="text-2xl font-black text-slate-800 dark:text-white">Dia fechado!</h1>
          <p className="text-sm text-slate-500 mt-1">Rota {closed.client}</p>
          <div className="mt-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 text-left space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-slate-500">Paradas</span><b>{closed.stats.deliveredStops} de {closed.stats.totalStops}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Pacotes entregues</span><b>{closed.stats.deliveredPackages}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Tempo na rua</span><b>{formatDuration(closed.stats.minutesOnStreet)}</b></div>
            <div className="flex justify-between border-t border-dashed border-slate-200 dark:border-slate-700 pt-2 text-base"><span className="font-black">Sobrou hoje</span><b className={closed.net >= 0 ? 'text-emerald-600' : 'text-red-500'}>{formatCurrency(closed.net)}</b></div>
          </div>
        </div>
        <div>
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2 px-1">Onde isso aparece</p>
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="p-4"><b className="text-slate-800 dark:text-white">Contas</b><p className="text-slate-500">{closed.client} · {formatCurrency(closed.gross)} · {closed.received ? 'já recebido' : `para receber ${fmtDay(closed.payDate)}`}</p></div>
            <div className="p-4"><b className="text-slate-800 dark:text-white">Histórico</b><p className="text-slate-500">Frete "{closed.client}" com os números do dia</p></div>
            <div className="p-4"><b className="text-slate-800 dark:text-white">Início</b><p className="text-slate-500">Entra no lucro do mês, junto com os outros fretes</p></div>
          </div>
        </div>
        {closed.returns.length > 0 && (
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2 px-1">Para devolver no galpão ({closed.returns.length})</p>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {closed.returns.map(s => (
                <div key={s.id} className="p-4"><b className="text-slate-800 dark:text-white">{s.address}</b><p className="text-amber-600">{s.failReason ? FAIL_REASONS[s.failReason].label : 'Não tentei'}{s.packages > 1 ? ` · ${s.packages} pacotes` : ''}</p></div>
              ))}
            </div>
          </div>
        )}
        <button onClick={() => { setClosed(null); onBack(); }} className="w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black">Voltar ao Início</button>
      </div>
    );
  }

  // ---------- Começar ----------
  if (!route) {
    return (
      <div className="pb-32 space-y-5 animate-fadeIn" data-testid="rota-comecar">
        <button onClick={onBack} className="flex items-center gap-2 text-sm font-bold text-slate-500"><ArrowLeft className="w-4 h-4" /> Voltar</button>
        <div>
          <h1 className="text-3xl font-black text-slate-800 dark:text-white tracking-tight">Minha rota de hoje</h1>
          <p className="text-slate-500 mt-1">Monte a lista de paradas, vá de uma em uma e veja quanto sobrou no fim do dia.</p>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-5">
          <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-3">Para quem é a rota?</p>
          <div className="flex flex-wrap gap-2">
            {[...CLIENTS, 'Outro'].map(c => (
              <button key={c} onClick={() => setClientChoice(c)} className={`px-4 py-2.5 rounded-xl text-sm font-bold border ${clientChoice === c ? 'bg-brand dark:bg-blue-600 text-white border-brand' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'}`}>{c}</button>
            ))}
          </div>
          {clientChoice === 'Outro' && (
            <input value={customClient} onChange={e => setCustomClient(e.target.value)} placeholder="Nome de quem paga a rota" className="mt-3 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" />
          )}
          <button onClick={start} className="mt-5 w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black text-base">Começar rota</button>
        </div>
        {!hasRoutesPlan && (
          <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-900/20 p-4 text-sm text-slate-700 dark:text-slate-200" data-testid="rota-aviso-plano">
            <p className="font-black flex items-center gap-2"><Crown className="w-4 h-4 text-brand dark:text-blue-400" /> Seu plano: até {FREE_ROUTE_STOP_LIMIT} paradas por rota</p>
            <p className="mt-1 text-slate-600 dark:text-slate-300">Com o PRO Entregas: até {MAX_ROUTE_STOPS} paradas e o app coloca as paradas na melhor ordem.</p>
            <button onClick={onUpgrade} className="mt-3 text-brand dark:text-blue-400 font-black">Conhecer o PRO Entregas</button>
          </div>
        )}
      </div>
    );
  }

  const failStop = failStopId ? route.stops.find(s => s.id === failStopId) : undefined;
  const done = route.stops.filter(s => s.status !== 'pending');
  const upcoming = route.stops.filter(s => s.status === 'pending' && s.id !== next?.id);
  const pct = stats && stats.totalStops ? Math.round((stats.doneStops / stats.totalStops) * 100) : 0;

  return (
    <div className="pb-44 md:pb-10 animate-fadeIn md:grid md:grid-cols-[420px_1fr] md:gap-8" data-testid="rota-do-dia">
      <div className="space-y-5">
        <div>
          <button onClick={onBack} className="flex items-center gap-2 text-sm font-bold text-slate-500 mb-3"><ArrowLeft className="w-4 h-4" /> Início</button>
          <h1 className="text-3xl font-black text-slate-800 dark:text-white tracking-tight">Minha rota de hoje</h1>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400 mt-1">{route.client} · saiu às {new Date(route.startedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
        </div>

        {stats && (
          <div className="rounded-3xl p-5 text-white bg-gradient-to-br from-slate-900 to-blue-900 shadow-xl shadow-blue-900/20" data-testid="rota-resumo">
            <p className="text-[11px] font-black tracking-[0.18em] text-blue-300 uppercase">Rota {route.client}</p>
            <p className="mt-1 text-4xl font-black">{stats.doneStops} <span className="text-lg font-semibold text-slate-300">de {stats.totalStops} paradas</span></p>
            <div className="h-2 rounded-full bg-white/15 my-3 overflow-hidden"><div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${pct}%` }} /></div>
            <div className="grid grid-cols-3 gap-2 text-sm">
              <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Pacotes</span><b>{stats.deliveredPackages} / {stats.totalPackages}</b></div>
              <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Na rua há</span><b>{formatDuration(stats.minutesOnStreet)}</b></div>
              <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Não entregues</span><b>{stats.failedStops + stats.retryStops}</b></div>
            </div>
          </div>
        )}

        {route.stops.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
            <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-bold text-slate-700 dark:text-slate-200">Nenhuma parada ainda</p>
            <p className="text-sm text-slate-500 mt-1">Cole a lista de endereços ou digite um por um.</p>
            <button onClick={() => setSheet('add')} className="mt-4 px-5 py-3 rounded-xl bg-brand dark:bg-blue-600 text-white font-black">Adicionar paradas</button>
          </div>
        ) : next ? (
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2 px-1">Agora</p>
            <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-brand dark:border-blue-500 p-5" data-testid="proxima-parada">
              <span className="inline-block text-[10px] font-black tracking-widest text-brand dark:text-blue-400 bg-blue-100 dark:bg-blue-900/50 dark:text-blue-200 px-2 py-1 rounded-full">PRÓXIMA{next.attempts > 0 ? ` · ${next.attempts + 1}ª TENTATIVA` : ''}</span>
              <p className="text-lg font-black text-slate-800 dark:text-white mt-2 leading-snug">{next.address}</p>
              <p className="text-sm text-slate-500">{next.packages} {next.packages === 1 ? 'pacote' : 'pacotes'}</p>
              {next.note && <p className="mt-3 text-sm font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 rounded-xl">📝 {next.note}</p>}
              <button onClick={() => openNav(next)} className="mt-4 w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black text-base flex items-center justify-center gap-2" data-testid="botao-ir"><Navigation className="w-5 h-5" /> Ir ({navApp === 'waze' ? 'Waze' : 'Google Maps'})</button>
              <div className="grid grid-cols-2 gap-2 mt-2">
                <button onClick={() => setRoute(markDelivered(route, next.id))} className="py-3.5 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center gap-1.5" data-testid="botao-entregue"><Check className="w-5 h-5" strokeWidth={3} /> Entregue</button>
                <button onClick={() => { setFailStopId(next.id); setSheet('fail'); }} className="py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-black" data-testid="botao-nao-entregue">Não entregue</button>
              </div>
              <div className="flex justify-center gap-4 mt-3 text-xs font-bold text-slate-400">
                <button onClick={() => setNav('waze')} className={navApp === 'waze' ? 'text-brand dark:text-blue-400' : ''}>Waze</button>
                <button onClick={() => setNav('google')} className={navApp === 'google' ? 'text-brand dark:text-blue-400' : ''}>Google Maps</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-3xl p-5 text-center">
            <p className="font-black text-emerald-700 dark:text-emerald-300">Todas as paradas resolvidas! 🎉</p>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">Agora é só fechar o dia.</p>
          </div>
        )}

        {route.stops.length > 0 && (
          <button onClick={() => setSheet('close')} className="hidden md:block w-full py-4 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black">Fechar o dia</button>
        )}
      </div>

      <div className="space-y-5 mt-5 md:mt-0">
        {route.stops.length > 0 && (
          <>
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-[11px] font-black uppercase tracking-widest text-slate-400">Próximas ({upcoming.length})</p>
              <div className="flex items-center gap-3">
                <button onClick={optimize} disabled={optimizing} className="flex items-center gap-1 text-sm font-black text-brand dark:text-blue-400 disabled:opacity-50" data-testid="botao-ordenar">
                  {optimizing ? <Loader2 className="w-4 h-4 animate-spin" /> : hasRoutesPlan ? <Wand2 className="w-4 h-4" /> : <Lock className="w-4 h-4" />} Ordenar
                </button>
                <button onClick={() => setSheet('add')} className="flex items-center gap-1 text-sm font-black text-brand dark:text-blue-400" data-testid="botao-adicionar"><Plus className="w-4 h-4" /> Adicionar</button>
              </div>
            </div>
            {upcoming.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {upcoming.map((s, i) => (
                  <div key={s.id} className="flex items-start gap-3 p-3.5">
                    <span className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs font-black text-slate-600 dark:text-slate-300 shrink-0">{stats!.doneStops + i + 2}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-slate-800 dark:text-white text-[15px] leading-snug">{s.address}</p>
                      <p className="text-xs text-slate-500">{s.packages} {s.packages === 1 ? 'pacote' : 'pacotes'}{s.note ? ` · ${s.note}` : ''}{s.attempts > 0 ? ' · tentar de novo' : ''}</p>
                    </div>
                    <button onClick={() => setRoute(removeStop(route, s.id))} className="p-1.5 text-slate-300 hover:text-red-500" aria-label="Tirar parada"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            )}
            {!hasRoutesPlan && (
              <p className="text-xs text-slate-500 px-1" data-testid="rota-limite">{route.stops.length} de {FREE_ROUTE_STOP_LIMIT} paradas do seu plano. <button onClick={onUpgrade} className="text-brand dark:text-blue-400 font-black">PRO Entregas: até {MAX_ROUTE_STOPS} e ordenar sozinho</button></p>
            )}
            {done.length > 0 && (
              <>
                <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 px-1">Já passei ({done.length})</p>
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                  {done.map(s => (
                    <div key={s.id} className="flex items-start gap-3 p-3.5">
                      <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${s.status === 'delivered' ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30' : 'bg-amber-100 text-amber-600 dark:bg-amber-900/30'}`}>{s.status === 'delivered' ? '✓' : '!'}</span>
                      <div className="flex-1 min-w-0">
                        <p className={`font-bold text-[15px] leading-snug ${s.status === 'delivered' ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-white'}`}>{s.address}</p>
                        <p className={`text-xs ${s.status === 'delivered' ? 'text-emerald-600' : 'text-amber-600'}`}>
                          {s.status === 'delivered' ? `Entregue ${s.doneAt ? new Date(s.doneAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}` : `${s.failReason ? FAIL_REASONS[s.failReason].label : ''} · devolver`}
                        </p>
                      </div>
                      <button onClick={() => setRoute(undoStop(route, s.id))} className="p-1.5 text-slate-300 hover:text-brand" aria-label="Desfazer"><RotateCcw className="w-4 h-4" /></button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <button onClick={async () => { setRoute(null); }} className="text-xs font-bold text-slate-400 hover:text-red-500 px-1" data-testid="descartar-rota">Descartar esta rota</button>
          </>
        )}
      </div>

      {route.stops.length > 0 && (
        <div className="fixed left-4 right-4 bottom-24 z-40 md:hidden">
          <button onClick={() => setSheet('close')} className="w-full py-4 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black shadow-xl" data-testid="botao-fechar-dia">Fechar o dia</button>
        </div>
      )}

      {sheet === 'add' && (
        <Sheet onClose={() => setSheet(null)} testId="sheet-adicionar">
          <h2 className="text-xl font-black text-slate-800 dark:text-white">Adicionar paradas</h2>
          <p className="text-sm text-slate-500 mt-1">Cole uma lista inteira (do WhatsApp, por exemplo), uma parada por linha, ou digite uma por uma.</p>
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1 mt-4">
            <button onClick={() => setAddMode('paste')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 ${addMode === 'paste' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}><ClipboardPaste className="w-4 h-4" /> Colar lista</button>
            <button onClick={() => setAddMode('type')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 ${addMode === 'type' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}><Keyboard className="w-4 h-4" /> Digitar</button>
          </div>
          {addMode === 'paste' ? (
            <>
              <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} rows={8} placeholder={'Rua Tiradentes, 402 apto 32 - 3 pct\nRua XV de Novembro, 980\nRua Santos Dumont, 77 (2 pacotes)'} className="mt-4 w-full p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white text-sm leading-relaxed" data-testid="campo-colar" />
              {parsed.length > 0 && (
                <>
                  <p className="mt-3 text-sm font-black text-emerald-600">✓ {parsed.length} {parsed.length === 1 ? 'endereço encontrado' : 'endereços encontrados'} · {parsed.reduce((a, p) => a + p.packages, 0)} pacotes</p>
                  <div className="mt-2 max-h-44 overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-sm" data-testid="previa-colar">
                    {parsed.map((p, i) => (
                      <div key={i} className="px-3 py-2"><b className="text-slate-700 dark:text-slate-200">{p.address}</b><span className="text-slate-500"> · {p.packages} {p.packages === 1 ? 'pacote' : 'pacotes'}{p.note ? ` · ${p.note}` : ''}</span></div>
                    ))}
                  </div>
                </>
              )}
              {route.stops.length + parsed.length > limit && (
                <p className="mt-2 text-xs font-bold text-amber-600">Seu plano vai até {limit} paradas por rota: {route.stops.length + parsed.length - limit} vão ficar de fora.</p>
              )}
              <button disabled={parsed.length === 0} onClick={() => handleAdd(parsed)} className="mt-4 w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black disabled:opacity-40" data-testid="confirmar-colar">Adicionar {parsed.length || ''} {parsed.length === 1 ? 'parada' : 'paradas'}</button>
            </>
          ) : (
            <div className="space-y-3 mt-4">
              <input value={typed.address} onChange={e => setTyped({ ...typed, address: e.target.value })} placeholder="Endereço (rua, número, complemento)" className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" />
              <div className="grid grid-cols-[110px_1fr] gap-2">
                <input value={typed.packages} onChange={e => setTyped({ ...typed, packages: e.target.value.replace(/\D/g, '') })} inputMode="numeric" placeholder="Pacotes" className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" />
                <input value={typed.note} onChange={e => setTyped({ ...typed, note: e.target.value })} placeholder="Observação (opcional)" className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" />
              </div>
              <button disabled={typed.address.trim().length < 4} onClick={() => handleAdd([{ address: typed.address.trim(), packages: Math.max(1, Number(typed.packages) || 1), ...(typed.note.trim() ? { note: typed.note.trim() } : {}) }])} className="w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black disabled:opacity-40">Adicionar parada</button>
            </div>
          )}
        </Sheet>
      )}

      {sheet === 'fail' && failStop && (
        <Sheet onClose={() => setSheet(null)} testId="sheet-nao-entregue">
          <h2 className="text-xl font-black text-slate-800 dark:text-white">Não entregue</h2>
          <p className="text-sm text-slate-500 mt-1">{failStop.address} · {failStop.packages} {failStop.packages === 1 ? 'pacote' : 'pacotes'}</p>
          <div className="mt-4 space-y-2">
            {(Object.keys(FAIL_REASONS) as FailReason[]).map(r => (
              <button key={r} onClick={() => setFailReason(r)} className={`w-full text-left flex items-center gap-3 p-4 rounded-2xl border ${failReason === r ? 'border-2 border-brand dark:border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-slate-200 dark:border-slate-700'}`}>
                <span className={`w-5 h-5 rounded-full shrink-0 ${failReason === r ? 'border-[6px] border-brand dark:border-blue-400' : 'border-2 border-slate-300'}`} />
                <span><b className="block text-slate-800 dark:text-white">{FAIL_REASONS[r].label}</b><span className="text-xs text-slate-500">{FAIL_REASONS[r].hint}</span></span>
              </button>
            ))}
          </div>
          {failReason === 'other' && (
            <input value={failNote} onChange={e => setFailNote(e.target.value)} placeholder="O que aconteceu?" className="mt-3 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" />
          )}
          <button onClick={confirmFail} className="mt-4 w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black" data-testid="confirmar-nao-entregue">Salvar e ir para a próxima</button>
        </Sheet>
      )}

      {sheet === 'close' && stats && summary && (
        <Sheet onClose={() => setSheet(null)} testId="sheet-fechar-dia">
          <h2 className="text-xl font-black text-slate-800 dark:text-white">Fechar o dia</h2>
          <p className="text-sm text-slate-500 mt-1">{stats.deliveredStops} de {stats.totalStops} paradas · {stats.deliveredPackages} pacotes entregues{stats.returnPackages ? ` · ${stats.returnPackages} para devolver` : ''}</p>
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1 mt-4">
            <button onClick={() => setCloseMode('route')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold ${closeMode === 'route' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}>Valor da rota</button>
            <button onClick={() => setCloseMode('package')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold ${closeMode === 'package' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}>Por pacote</button>
          </div>
          <label className="block mt-4 text-[11px] font-black uppercase tracking-widest text-slate-400">{closeMode === 'route' ? 'Quanto vale a rota' : 'Quanto paga por pacote entregue'}</label>
          <input value={closeValue} onChange={e => setCloseValue(e.target.value)} inputMode="decimal" placeholder="R$ 0,00" className="mt-1.5 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white text-lg font-black" data-testid="campo-valor-rota" />
          <div className="grid grid-cols-2 gap-2 mt-3">
            <div>
              <label className="block text-[11px] font-black uppercase tracking-widest text-slate-400">Quando recebe</label>
              <input type="date" value={payDate} onChange={e => setPayDate(e.target.value)} disabled={alreadyPaid} className="mt-1.5 w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white disabled:opacity-40" />
            </div>
            <div>
              <label className="block text-[11px] font-black uppercase tracking-widest text-slate-400">Km rodados (opcional)</label>
              <input value={closeKm} onChange={e => setCloseKm(e.target.value)} inputMode="decimal" placeholder="0" className="mt-1.5 w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" />
            </div>
          </div>
          <label className="flex items-center gap-2 mt-3 text-sm text-slate-600 dark:text-slate-300"><input type="checkbox" checked={alreadyPaid} onChange={e => setAlreadyPaid(e.target.checked)} /> Já recebi esse valor</label>
          <div className="mt-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-1.5 text-sm" data-testid="resumo-fechar">
            <div className="flex justify-between"><span>{closeMode === 'route' ? 'Rota' : `${stats.deliveredPackages} pacotes`}</span><b>{formatCurrency(summary.gross)}</b></div>
            <div className="flex justify-between"><span>Abastecimento de hoje</span><b className="text-red-500">– {formatCurrency(fuelToday)}</b></div>
            <div className="flex justify-between"><span>Pedágio de hoje</span><b className="text-red-500">– {formatCurrency(otherToday)}</b></div>
            <div className="flex justify-between border-t border-dashed border-slate-200 dark:border-slate-700 pt-2 text-base"><span className="font-black">Sobrou hoje</span><b className={summary.net >= 0 ? 'text-emerald-600' : 'text-red-500'}>{formatCurrency(summary.net)}</b></div>
            <p className="text-xs text-slate-500">Bruto: {formatCurrency(summary.perPackage)} por pacote{summary.perHour ? ` · ${formatCurrency(summary.perHour)} por hora` : ''}{summary.perKm ? ` · ${formatCurrency(summary.perKm)} por km` : ''}</p>
            <p className="text-[11px] text-slate-400">O abastecimento e o pedágio vêm das despesas lançadas hoje.</p>
          </div>
          <button disabled={saving} onClick={confirmClose} className="mt-4 w-full py-4 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black disabled:opacity-50" data-testid="salvar-frete-dia">{saving ? 'Salvando...' : 'Salvar como frete'}</button>
          {stats.pendingStops > 0 && <p className="text-xs text-center text-amber-600 mt-2">{stats.pendingStops} {stats.pendingStops === 1 ? 'parada ainda não foi resolvida e vai' : 'paradas ainda não foram resolvidas e vão'} para a lista de devolução.</p>}
        </Sheet>
      )}
    </div>
  );
};
