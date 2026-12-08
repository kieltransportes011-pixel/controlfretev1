import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Navigation, Check, Plus, Trash2, Lock, Wand2, RotateCcw, Package, ClipboardPaste, Keyboard, Crown, Loader2, Search, Boxes, Maximize2, Map as MapIcon, List, ScanBarcode, MessageCircle, Phone, Settings2, Camera, Share2, BarChart3 } from 'lucide-react';
import { AppSettings, Expense, Freight, User } from '../types';
import { supabase } from '../supabase';
import { formatCurrency } from '../utils';
import { useToast } from '../contexts/ToastContext';
import {
  DeliveryRoute as Route,
  FailReason,
  FAIL_REASONS,
  FREE_ROUTE_STOP_LIMIT,
  LOAD_ZONE_LABEL,
  MAX_ROUTE_STOPS,
  RouteStop,
  ScanMode,
  addStops,
  allCodes,
  findPackage,
  formatClock,
  fullAddress,
  loadingPlan,
  routeEstimate,
  toggleUnitDelivered,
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
  RouteSettings,
  arrivingMessage,
  cleanPhone,
  formatPhone,
  loadRouteSettings,
  proofMessage,
  receivedText,
  saveRouteSettings,
  setProof,
  setStopContact,
  stopContact,
  stopsSignature,
  resolvedSince,
} from '../utils/deliveryRoute';
import { RouteSheet as Sheet, ContactSheet, ProofSheet, ProofThumb, ProofsListSheet, RouteSettingsSheet, sendWhatsApp } from './DeliveryProof';
import { getProof, proofKey, pruneProofs, saveProof } from '../utils/proofStore';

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
  freights?: Freight[];
  settings: AppSettings;
  onBack: () => void;
  onUpgrade: () => void;
  // Grava o frete do dia. Devolve true se deu certo (ou ficou na fila sem internet).
  onCloseDay: (f: CloseDayFreight) => Promise<boolean>;
}

const RouteMap = lazy(() => import('./RouteMap'));
const PackageScanner = lazy(() => import('./PackageScanner'));
const WeeklyEarnings = lazy(() => import('./WeeklyEarnings'));

const Codes: React.FC<{ codes: string[]; max?: number }> = ({ codes, max = 4 }) => (
  codes.length ? (
    <span className="inline-flex flex-wrap gap-1 align-middle">
      {codes.slice(0, max).map(c => <span key={c} className="font-mono text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-1.5 py-0.5 rounded-md">{c}</span>)}
      {codes.length > max && <span className="text-[11px] font-bold text-slate-400">+{codes.length - max}</span>}
    </span>
  ) : null
);

const CLIENTS = ['Shopee', 'Mercado Livre', 'Amazon', 'Loggi', 'J&T'];
const NAV_KEY = 'cf_delivery_nav_app';

const parseMoney = (s: string) => {
  const n = Number(String(s).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const fmtDay = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' });


export const DeliveryRoute: React.FC<DeliveryRouteProps> = ({ user, hasRoutesPlan, expenses, freights = [], settings, onBack, onUpgrade, onCloseDay }) => {
  const { success: toastSuccess, error: toastError } = useToast();
  const [route, setRoute] = useState<Route | null>(() => loadRoute(user.id));
  const [clientChoice, setClientChoice] = useState('Shopee');
  const [customClient, setCustomClient] = useState('');
  const [sheet, setSheet] = useState<null | 'add' | 'fail' | 'close' | 'load' | 'search' | 'prefs' | 'proofs'>(null);
  const [routeSettings, setRouteSettingsState] = useState<RouteSettings>(() => loadRouteSettings(user.id));
  const setRouteSettings = (s: RouteSettings) => { setRouteSettingsState(s); saveRouteSettings(user.id, s); };
  const [proofStopId, setProofStopId] = useState<string | null>(null);
  const [showWeek, setShowWeek] = useState(false);
  const [contactStopId, setContactStopId] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'map'>('list');
  const [scanMode, setScanMode] = useState<ScanMode | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [loadMode, setLoadMode] = useState<'stop' | 'code'>('stop');
  const [addMode, setAddMode] = useState<'paste' | 'type'>('paste');
  const [pasteText, setPasteText] = useState('');
  const [typed, setTyped] = useState({ address: '', packages: '1', note: '', code: '', phone: '' });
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

  // Atualiza o "na rua há" a cada minuto
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { saveRoute(user.id, route); }, [route, user.id]);
  useEffect(() => { pruneProofs(); }, []);

  // Parada que acabou de virar "entregue" (pelo botão, pelo prédio ou bipando): pede o comprovante.
  const deliveredBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    const now = new Set((route?.stops || []).filter(s => s.status === 'delivered').map(s => s.id));
    const before = deliveredBefore.current;
    deliveredBefore.current = now;
    if (!before || !route || (!routeSettings.askPhoto && !routeSettings.askReceiver)) return;
    const fresh = route.stops.find(s => s.status === 'delivered' && !before.has(s.id) && !s.proof);
    if (fresh) setProofStopId(fresh.id);
  }, [route]); // eslint-disable-line react-hooks/exhaustive-deps

  // Piloto automático: resolveu uma parada -> (depois do comprovante) abre o mapa na próxima.
  const sigBefore = useRef<Record<string, string> | null>(null);
  const [autoPending, setAutoPending] = useState(false);
  const [autoGo, setAutoGo] = useState<null | { stopId: string; left: number; opened?: boolean }>(null);
  const [finished, setFinished] = useState(false);
  useEffect(() => {
    const before = sigBefore.current;
    sigBefore.current = stopsSignature(route);
    if (!before || !routeSettings.autopilot || scanMode) return;
    if (resolvedSince(before, route)) { setAutoPending(true); setAutoGo(null); }
  }, [route]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoPending || proofStopId || !route) return;
    setAutoPending(false);
    const n = nextStop(route);
    if (!n) { setFinished(true); return; }
    setSelectedId(null);
    setAutoGo({ stopId: n.id, left: routeSettings.autopilotDelay });
  }, [autoPending, proofStopId, route]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoGo) return;
    if (autoGo.opened) { const t = setTimeout(() => setAutoGo(null), 4000); return () => clearTimeout(t); }
    const stop = route?.stops.find(s => s.id === autoGo.stopId);
    if (!stop || stop.status !== 'pending') { setAutoGo(null); return; }
    if (autoGo.left <= 0) { openNav(stop); setAutoGo({ ...autoGo, opened: true }); return; }
    const t = setTimeout(() => setAutoGo(a => (a && !a.opened ? { ...a, left: a.left - 1 } : a)), 1000);
    return () => clearTimeout(t);
  }, [autoGo, route]); // eslint-disable-line react-hooks/exhaustive-deps

  const limit = stopLimitFor(hasRoutesPlan);
  const [tickN, tick] = useState(0);
  const stats = useMemo(() => (route ? routeStats(route) : null), [route, route?.stops, tickN]);
  const estimate = useMemo(() => (route ? routeEstimate(route) : null), [route, tickN]);
  const mapStops = useMemo(() => (route ? route.stops
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => typeof s.lat === 'number' && typeof s.lng === 'number')
    .map(({ s, i }) => ({ id: s.id, lat: s.lat!, lng: s.lng!, position: i + 1, status: s.status, retry: s.attempts > 0 })) : []), [route]);
  const hasMap = mapStops.length > 0;
  const searchHits = useMemo(() => (route && sheet === 'search' ? findPackage(route, searchQ) : []), [route, sheet, searchQ]);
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
      const m = r.merged ? ` · ${r.merged} ${r.merged === 1 ? 'entrega juntada' : 'entregas juntadas'} no mesmo prédio` : '';
      toastSuccess(`${r.added} ${r.added === 1 ? 'parada adicionada' : 'paradas adicionadas'}${m}`);
    }
    setPasteText('');
    setTyped({ address: '', packages: '1', note: '', code: '', phone: '' });
    setSheet(null);
  };

  // Parada nova vinda do "bipar" (código que não estava na lista)
  const addFromScanner = (items: ReturnType<typeof parsePastedStops>) => {
    if (!route) return null;
    const r = addStops(route, items, limit);
    if (r.added + r.merged === 0) {
      toastError(hasRoutesPlan ? `A rota vai até ${MAX_ROUTE_STOPS} paradas.` : `Sem o PRO Entregas a rota vai até ${FREE_ROUTE_STOP_LIMIT} paradas.`);
      return null;
    }
    setRoute(r.route);
    return r.route;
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
        body: { origin, stops: pending.map(s => ({ id: s.id, address: fullAddress(s), lat: s.lat, lng: s.lng })) },
      });
      if (error) {
        let msg = 'Não foi possível ordenar agora.';
        try { const b = await (error as any).context?.json?.(); if (b?.error) msg = b.error; } catch { /* ok */ }
        throw new Error(msg);
      }
      if (!data?.order) throw new Error(data?.error || 'Não foi possível ordenar agora.');
      setRoute(applyOrder(route, data.order, data.coords || {}, new Date(), data.legs || {}));
      setSelectedId(null);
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

  // ---------- Ganhos da semana ----------
  if (showWeek) {
    return (
      <Suspense fallback={<div className="h-64 rounded-3xl bg-slate-100 dark:bg-slate-800 animate-pulse" />}>
        <WeeklyEarnings freights={freights} expenses={expenses} settings={settings} driverName={user.name} onBack={() => setShowWeek(false)} />
      </Suspense>
    );
  }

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
        <button onClick={() => setShowWeek(true)} className="w-full py-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-white font-black flex items-center justify-center gap-2" data-testid="ver-semana-dia"><BarChart3 className="w-5 h-5" /> Ver ganhos da semana</button>
        <button onClick={() => setSheet('proofs')} className="w-full py-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-white font-black flex items-center justify-center gap-2" data-testid="ver-comprovantes-dia"><Camera className="w-5 h-5" /> Ver comprovantes</button>
        <button onClick={() => { setClosed(null); onBack(); }} className="w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black">Voltar ao Início</button>
        {sheet === 'proofs' && <ProofsListSheet onClose={() => setSheet(null)} />}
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
        <button onClick={() => setShowWeek(true)} className="w-full text-left bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-4 flex items-center gap-3" data-testid="botao-ganhos-semana">
          <span className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-900/30 text-brand dark:text-blue-400 flex items-center justify-center shrink-0"><BarChart3 className="w-5 h-5" /></span>
          <span className="flex-1"><b className="block text-slate-800 dark:text-white">Ganhos da semana</b><span className="text-sm text-slate-500">Pacotes por dia, por pacote, por hora e PDF para conferir</span></span>
        </button>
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
  const positionOf = (id: string) => route.stops.findIndex(s => s.id === id) + 1;
  const selected = selectedId ? route.stops.find(s => s.id === selectedId) : undefined;
  const focus = selected && selected.status === 'pending' ? selected : next;
  const eta = (id: string) => estimate?.etaById[id];

  const deliver = (s: RouteStop) => { setRoute(markDelivered(route, s.id)); if (selectedId === s.id) setSelectedId(null); };

  const proofStop = proofStopId ? route.stops.find(s => s.id === proofStopId) : undefined;
  const contactStop = contactStopId ? route.stops.find(s => s.id === contactStopId) : undefined;

  const saveProofFor = async (s: RouteStop, proof: NonNullable<RouteStop['proof']>, photo: Blob | null) => {
    setProofStopId(null);
    const key = proofKey(route.id, s.id);
    let p = proof;
    try {
      const old = photo ? null : await getProof(key);
      await saveProof({
        key, at: proof.at, routeDate: route.date, client: route.client,
        address: s.address, receivedText: receivedText(proof) || undefined,
        phone: stopContact(s).phone, contactName: s.contactName,
        photo: photo || old?.photo,
      });
    } catch {
      if (photo) toastError('Não deu para guardar a foto neste celular.');
      p = { ...proof, photo: undefined };
    }
    setRoute(r => (r ? setProof(r, s.id, p) : r));
  };

  const sendArriving = (s: RouteStop) => {
    const c = stopContact(s);
    const e = eta(s.id);
    const minutes = e ? (e.getTime() - Date.now()) / 60000 : null;
    sendWhatsApp(c.phone, arrivingMessage(routeSettings.arrivingTemplate, { name: c.name, client: route.client, address: c.label ? `${s.address} ${c.label}` : s.address, minutes }));
  };

  const sendProof = async (s: RouteStop) => {
    let photo: Blob | null | undefined = null;
    try { photo = (await getProof(proofKey(route.id, s.id)))?.photo; } catch { /* ok */ }
    sendWhatsApp(stopContact(s).phone, proofMessage(s, route.client, s.contactName), photo);
  };

  const stopCard = (s: RouteStop, isNext: boolean) => {
    const units = s.units?.length ? s.units : null;
    const left = units ? units.filter(u => !u.delivered).length : 0;
    const someDone = units ? units.some(u => u.delivered) : false;
    const e = eta(s.id);
    const contact = stopContact(s);
    return (
      <div className="bg-white dark:bg-slate-900 rounded-3xl border-2 border-brand dark:border-blue-500 p-5" data-testid="proxima-parada">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-block text-[10px] font-black tracking-widest text-brand dark:text-blue-200 bg-blue-100 dark:bg-blue-900/50 px-2 py-1 rounded-full">{isNext ? 'PRÓXIMA' : 'PARADA'} · Nº {positionOf(s.id)}{s.attempts > 0 ? ` · ${s.attempts + 1}ª TENTATIVA` : ''}</span>
          {units && <span className="inline-block text-[10px] font-black tracking-widest text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 px-2 py-1 rounded-full" data-testid="tag-mesmo-predio">MESMO PRÉDIO · {units.length} ENTREGAS</span>}
          {e && <span className="ml-auto text-xs font-black text-brand dark:text-blue-400" data-testid="eta-proxima">chega {formatClock(e)}{typeof s.driveM === 'number' && s.driveM > 0 ? ` · ${String(Math.round(s.driveM / 100) / 10).replace('.', ',')} km` : ''}</span>}
        </div>
        <p className="text-lg font-black text-slate-800 dark:text-white mt-2 leading-snug">{s.address}</p>
        <p className="text-sm text-slate-500">{s.area ? `${s.area} · ` : ''}{s.packages} {s.packages === 1 ? 'pacote' : 'pacotes'} {!units && <Codes codes={allCodes(s)} />}</p>
        {contact.phone && (
          <button onClick={() => setContactStopId(s.id)} className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-full" data-testid="telefone-cliente"><Phone className="w-3.5 h-3.5" /> {contact.name ? `${contact.name} · ` : ''}{formatPhone(contact.phone)}{contact.label ? ` · ${contact.label}` : ''}</button>
        )}
        {s.note && <p className="mt-3 text-sm font-semibold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 rounded-xl">📝 {s.note}</p>}
        {units && (
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800" data-testid="entregas-predio">
            {units.map(u => (
              <button key={u.id} onClick={() => setRoute(toggleUnitDelivered(route, s.id, u.id))} className="w-full flex items-start gap-3 py-2.5 text-left">
                <span className={`mt-0.5 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 ${u.delivered ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>{u.delivered && <Check className="w-4 h-4" strokeWidth={3} />}</span>
                <span className="flex-1 min-w-0">
                  <span className={`block font-bold text-[15px] ${u.delivered ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-white'}`}>{u.label}</span>
                  <span className="block text-xs text-slate-500">{u.packages} {u.packages === 1 ? 'pacote' : 'pacotes'}{u.note ? ` · ${u.note}` : ''} <Codes codes={u.codes || []} /></span>
                </span>
              </button>
            ))}
          </div>
        )}
        <button onClick={() => openNav(s)} className="mt-4 w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black text-base flex items-center justify-center gap-2" data-testid="botao-ir"><Navigation className="w-5 h-5" /> Ir ({navApp === 'waze' ? 'Waze' : 'Google Maps'})</button>
        {contact.phone && (
          <button onClick={() => sendArriving(s)} className="mt-2 w-full py-3.5 rounded-2xl bg-[#25d366] text-white font-black flex items-center justify-center gap-2" data-testid="botao-estou-chegando"><MessageCircle className="w-5 h-5" /> Estou chegando (WhatsApp)</button>
        )}
        <div className="grid grid-cols-2 gap-2 mt-2">
          {allCodes(s).length > 0 ? (
            <button onClick={() => { setSelectedId(s.id); setScanMode('deliver'); }} className="py-3.5 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center gap-1.5" data-testid="botao-bipar-entregar"><ScanBarcode className="w-5 h-5" /> Bipar e entregar</button>
          ) : (
            <button onClick={() => deliver(s)} className="py-3.5 rounded-2xl bg-emerald-600 text-white font-black flex items-center justify-center gap-1.5" data-testid="botao-entregue"><Check className="w-5 h-5" strokeWidth={3} /> {units && left > 1 ? (someDone ? `Entregar os outros ${left}` : `Entregar os ${left}`) : 'Entregue'}</button>
          )}
          <button onClick={() => { setFailStopId(s.id); setSheet('fail'); }} className="py-3.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-white font-black" data-testid="botao-nao-entregue">Não entregue</button>
        </div>
        <div className="flex justify-center gap-4 mt-3 text-xs font-bold text-slate-400">
          <button onClick={() => setNav('waze')} className={navApp === 'waze' ? 'text-brand dark:text-blue-400' : ''}>Waze</button>
          <button onClick={() => setNav('google')} className={navApp === 'google' ? 'text-brand dark:text-blue-400' : ''}>Google Maps</button>
          {allCodes(s).length > 0 && <button onClick={() => deliver(s)} className="text-slate-500" data-testid="botao-entregue">{units && left > 1 ? (someDone ? `Entregar os outros ${left} sem bipar` : `Entregar os ${left} sem bipar`) : 'Entregue sem bipar'}</button>}
          {!contact.phone && <button onClick={() => setContactStopId(s.id)} className="text-slate-500" data-testid="botao-add-telefone">+ Telefone</button>}
          {!isNext && <button onClick={() => setSelectedId(null)} className="text-slate-500">Voltar para a próxima</button>}
        </div>
      </div>
    );
  };

  const mapBox = (h: string, interactive: boolean) => (
    <Suspense fallback={<div className={`${h} rounded-3xl bg-slate-100 dark:bg-slate-800 animate-pulse`} />}>
      <RouteMap stops={mapStops} selectedId={focus?.id} onSelect={interactive ? (id) => setSelectedId(id) : undefined} interactive={interactive} className={`${h} w-full rounded-3xl overflow-hidden border border-slate-100 dark:border-slate-800`} />
    </Suspense>
  );
  const done = route.stops.filter(s => s.status !== 'pending');
  const upcoming = route.stops.filter(s => s.status === 'pending' && s.id !== next?.id);
  const pct = stats && stats.totalStops ? Math.round((stats.doneStops / stats.totalStops) * 100) : 0;

  return (
    <div className="pb-44 md:pb-10 animate-fadeIn md:grid md:grid-cols-[420px_1fr] md:gap-8" data-testid="rota-do-dia">
      <div className="space-y-5">
        <div>
          <div className="flex items-center justify-between mb-3">
            <button onClick={onBack} className="flex items-center gap-2 text-sm font-bold text-slate-500"><ArrowLeft className="w-4 h-4" /> Início</button>
            <div className="flex items-center gap-4">
              <button onClick={() => setShowWeek(true)} className="flex items-center gap-1.5 text-sm font-bold text-slate-500" data-testid="botao-semana-rota"><BarChart3 className="w-4 h-4" /> Semana</button>
              <button onClick={() => setSheet('prefs')} className="flex items-center gap-1.5 text-sm font-bold text-slate-500" data-testid="botao-ajustes-rota"><Settings2 className="w-4 h-4" /> Ajustes</button>
            </div>
          </div>
          <h1 className="text-3xl font-black text-slate-800 dark:text-white tracking-tight">Minha rota de hoje</h1>
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400 mt-1">{route.client} · saiu às {new Date(route.startedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</p>
        </div>

        {stats && (
          <div className="rounded-3xl p-5 text-white bg-gradient-to-br from-slate-900 to-blue-900 shadow-xl shadow-blue-900/20" data-testid="rota-resumo">
            <p className="text-[11px] font-black tracking-[0.18em] text-blue-300 uppercase">Rota {route.client}</p>
            <p className="mt-1 text-4xl font-black">{stats.doneStops} <span className="text-lg font-semibold text-slate-300">de {stats.totalStops} paradas</span></p>
            <div className="h-2 rounded-full bg-white/15 my-3 overflow-hidden"><div className="h-full bg-emerald-400 rounded-full transition-all" style={{ width: `${pct}%` }} /></div>
            {estimate?.finishAt ? (
              <div className="grid grid-cols-3 gap-2 text-sm" data-testid="rota-previsao">
                <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Termina por volta de</span><b>{formatClock(estimate.finishAt)}</b></div>
                {estimate.perStopMin
                  ? <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Por entrega</span><b>{estimate.perStopMin} min</b></div>
                  : <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Pacotes</span><b>{stats.deliveredPackages} / {stats.totalPackages}</b></div>}
                {estimate.remainingKm !== null
                  ? <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Falta rodar</span><b>{String(estimate.remainingKm).replace('.', ',')} km</b></div>
                  : estimate.perStopMin
                    ? <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Pacotes</span><b>{stats.deliveredPackages} / {stats.totalPackages}</b></div>
                    : <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Na rua há</span><b>{formatDuration(stats.minutesOnStreet)}</b></div>}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-sm">
                <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Pacotes</span><b>{stats.deliveredPackages} / {stats.totalPackages}</b></div>
                <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Na rua há</span><b>{formatDuration(stats.minutesOnStreet)}</b></div>
                <div className="bg-white/10 rounded-xl p-2.5"><span className="block text-[11px] text-slate-300">Não entregues</span><b>{stats.failedStops + stats.retryStops}</b></div>
              </div>
            )}
            {routeSettings.autopilot && <button onClick={() => setSheet('prefs')} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-black tracking-[0.12em] text-emerald-300 bg-emerald-400/15 px-2.5 py-1 rounded-full" data-testid="piloto-ligado"><span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#4ade80]" /> PILOTO AUTOMÁTICO LIGADO</button>}
            {estimate?.finishAt && <p className="mt-2 text-[11px] text-slate-300">{stats.deliveredPackages} de {stats.totalPackages} pacotes · na rua há {formatDuration(stats.minutesOnStreet)}{stats.failedStops + stats.retryStops ? ` · ${stats.failedStops + stats.retryStops} não entregues` : ''}</p>}
          </div>
        )}

        {route.stops.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
            <Package className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="font-bold text-slate-700 dark:text-slate-200">Nenhuma parada ainda</p>
            <p className="text-sm text-slate-500 mt-1">Cole a lista de endereços ou digite um por um.</p>
            <button onClick={() => setSheet('add')} className="mt-4 px-5 py-3 rounded-xl bg-brand dark:bg-blue-600 text-white font-black">Adicionar paradas</button>
          </div>
        ) : (<>
          {hasMap && (
            <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1" data-testid="alternar-mapa">
              <button onClick={() => setView('list')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 ${view === 'list' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}><List className="w-4 h-4" /> Lista</button>
              <button onClick={() => setView('map')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5 ${view === 'map' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`} data-testid="botao-ver-mapa"><MapIcon className="w-4 h-4" /> Mapa</button>
            </div>
          )}
          {hasMap && view === 'list' && (
            <div className="relative">
              {mapBox('h-52', false)}
              <button onClick={() => setView('map')} className="absolute left-3 bottom-3 z-[500] bg-white dark:bg-slate-900 text-slate-800 dark:text-white text-xs font-black px-3 py-1.5 rounded-full shadow flex items-center gap-1"><Maximize2 className="w-3.5 h-3.5" /> Ver mapa inteiro</button>
            </div>
          )}
          {hasMap && view === 'map' && mapBox('h-[55vh] md:h-[480px]', true)}
          {!hasMap && route.stops.filter(s => s.status === 'pending').length >= 2 && (
            <button onClick={optimize} className="w-full text-left rounded-2xl border border-dashed border-blue-300 dark:border-blue-800 bg-blue-50/60 dark:bg-blue-900/10 p-4 flex items-center gap-3" data-testid="dica-ordenar">
              <MapIcon className="w-6 h-6 text-brand dark:text-blue-400 shrink-0" />
              <span className="text-sm text-slate-700 dark:text-slate-200"><b className="block">Veja a rota no mapa</b>Toque em <b>Ordenar</b>: o app coloca as paradas na melhor ordem, mostra o mapa e o horário de chegada em cada uma.</span>
            </button>
          )}
          {(view === 'list' || !hasMap) && (
            <button onClick={() => setScanMode(route.stops.some(x => x.status !== 'pending') ? 'deliver' : 'load')} className="w-full rounded-3xl p-4 flex items-center gap-4 text-left text-white bg-gradient-to-br from-slate-900 to-blue-900 shadow-lg" data-testid="botao-bipar">
              <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0"><ScanBarcode className="w-6 h-6" /></span>
              <span className="flex-1"><b className="block text-lg leading-tight">Bipar pacotes</b><span className="text-sm text-slate-300">Carregar o carro, achar ou entregar com a câmera</span></span>
            </button>
          )}
          {view === 'list' || !hasMap ? <div className="grid grid-cols-3 gap-2" data-testid="ferramentas-rota">
            <button onClick={() => setSheet('load')} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl py-3 px-1 text-xs font-black text-slate-700 dark:text-slate-200 flex flex-col items-center gap-1" data-testid="botao-carregar"><Boxes className="w-5 h-5 text-brand dark:text-blue-400" /> Ordem de carregar</button>
            <button onClick={() => { setSearchQ(''); setSheet('search'); }} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl py-3 px-1 text-xs font-black text-slate-700 dark:text-slate-200 flex flex-col items-center gap-1" data-testid="botao-buscar"><Search className="w-5 h-5 text-brand dark:text-blue-400" /> Buscar pacote</button>
            <button onClick={optimize} disabled={optimizing} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl py-3 px-1 text-xs font-black text-slate-700 dark:text-slate-200 flex flex-col items-center gap-1 disabled:opacity-50" data-testid="botao-ordenar">
              {optimizing ? <Loader2 className="w-5 h-5 animate-spin text-brand dark:text-blue-400" /> : hasRoutesPlan ? <Wand2 className="w-5 h-5 text-brand dark:text-blue-400" /> : <Lock className="w-5 h-5 text-slate-400" />} Ordenar
            </button>
          </div> : null}
          {focus ? (
          <div>
            <p className="text-[11px] font-black uppercase tracking-widest text-slate-400 mb-2 px-1">{focus.id === next?.id ? 'Agora' : 'Parada escolhida no mapa'}</p>
            {stopCard(focus, focus.id === next?.id)}
          </div>
        ) : (
          <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-3xl p-5 text-center">
            <p className="font-black text-emerald-700 dark:text-emerald-300">Todas as paradas resolvidas! 🎉</p>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">Agora é só fechar o dia.</p>
          </div>
        )}
        </>)}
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
                <button onClick={() => setSheet('add')} className="flex items-center gap-1 text-sm font-black text-brand dark:text-blue-400" data-testid="botao-adicionar"><Plus className="w-4 h-4" /> Adicionar</button>
              </div>
            </div>
            {upcoming.length > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {upcoming.map((s) => (
                  <div key={s.id} className="flex items-start gap-3 p-3.5" data-testid="linha-proxima">
                    <button onClick={() => { setSelectedId(s.id); }} className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${focus?.id === s.id ? 'bg-brand dark:bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>{positionOf(s.id)}</button>
                    <button onClick={() => setSelectedId(s.id)} className="flex-1 min-w-0 text-left">
                      <p className="font-bold text-slate-800 dark:text-white text-[15px] leading-snug">{s.address}</p>
                      <p className="text-xs text-slate-500">{s.area ? `${s.area.split(' - ')[0]} · ` : ''}{s.packages} {s.packages === 1 ? 'pacote' : 'pacotes'}{s.units?.length ? ` · ${s.units.length} entregas no prédio` : ''}{s.note ? ` · ${s.note}` : ''}{s.attempts > 0 ? ' · tentar de novo' : ''} <Codes codes={allCodes(s)} max={3} /></p>
                    </button>
                    {eta(s.id) && <span className="text-xs font-black text-brand dark:text-blue-400 whitespace-nowrap pt-0.5">chega {formatClock(eta(s.id)!)}</span>}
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
                          {s.status === 'delivered' ? `Entregue ${s.doneAt ? new Date(s.doneAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''}${s.proof && receivedText(s.proof) ? ` · ${receivedText(s.proof)}` : ''}` : `${s.failReason ? FAIL_REASONS[s.failReason].label : ''} · devolver`}
                        </p>
                        {s.status === 'delivered' && (
                          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5">
                            {(s.proof || stopContact(s).phone) && <button onClick={() => sendProof(s)} className="text-xs font-black text-emerald-600 flex items-center gap-1" data-testid="mandar-comprovante"><Share2 className="w-3.5 h-3.5" /> {s.contactName ? `Mandar comprovante para ${s.contactName.split(/\s+/)[0]}` : 'Mandar comprovante'}</button>}
                            <button onClick={() => setProofStopId(s.id)} className="text-xs font-bold text-slate-400 flex items-center gap-1" data-testid="editar-comprovante"><Camera className="w-3.5 h-3.5" /> {s.proof ? 'Trocar comprovante' : 'Comprovante'}</button>
                          </div>
                        )}
                      </div>
                      {s.proof?.photo && <ProofThumb proofKey={proofKey(route.id, s.id)} className="w-14 h-14 rounded-xl shrink-0" />}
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
          <p className="text-sm text-slate-500 mt-1">Cole uma lista inteira (do WhatsApp, por exemplo), uma parada por linha, ou digite uma por uma. Endereços iguais viram uma parada só, e o código do pacote (BR47, #47) e o telefone do cliente podem vir na mesma linha.</p>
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
                      <div key={i} className="px-3 py-2"><b className="text-slate-700 dark:text-slate-200">{p.address}</b><span className="text-slate-500">{p.area ? ` · ${p.area}` : ''} · {p.packages} {p.packages === 1 ? 'pacote' : 'pacotes'}{p.note ? ` · ${p.note}` : ''}{p.phone ? ` · 📞 ${formatPhone(p.phone)}` : ''}</span> <Codes codes={p.codes || []} /></div>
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
              <input value={typed.code} onChange={e => setTyped({ ...typed, code: e.target.value.toUpperCase() })} placeholder="Código do pacote (opcional, ex.: BR47)" className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white font-mono" data-testid="campo-codigo" />
              <input value={typed.phone} onChange={e => setTyped({ ...typed, phone: e.target.value })} inputMode="tel" placeholder="Telefone do cliente (opcional)" className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white" data-testid="campo-telefone-digitar" />
              <button disabled={typed.address.trim().length < 4} onClick={() => handleAdd([{ address: typed.address.trim(), packages: Math.max(1, Number(typed.packages) || 1), ...(typed.note.trim() ? { note: typed.note.trim() } : {}), ...(typed.code.trim() ? { codes: typed.code.split(/[\s,;]+/).filter(Boolean) } : {}), ...(cleanPhone(typed.phone) ? { phone: cleanPhone(typed.phone) } : {}) }])} className="w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black disabled:opacity-40">Adicionar parada</button>
            </div>
          )}
        </Sheet>
      )}

      {autoGo && (() => {
        const s = route.stops.find(x => x.id === autoGo.stopId);
        if (!s) return null;
        const total = routeSettings.autopilotDelay || 1;
        return (
          <div className="fixed left-3 right-3 bottom-24 md:bottom-6 md:left-auto md:w-[420px] z-[75] bg-slate-900 text-white rounded-3xl p-5 shadow-2xl" data-testid="piloto-contagem">
            <div className="flex items-center gap-4">
              <div className="relative w-16 h-16 shrink-0">
                <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90"><circle cx="32" cy="32" r="28" fill="none" stroke="rgba(255,255,255,.15)" strokeWidth="6" /><circle cx="32" cy="32" r="28" fill="none" stroke="#4ade80" strokeWidth="6" strokeLinecap="round" strokeDasharray={176} strokeDashoffset={autoGo.opened ? 0 : 176 * (autoGo.left / total)} style={{ transition: 'stroke-dashoffset 1s linear' }} /></svg>
                <span className="absolute inset-0 flex items-center justify-center text-2xl font-black">{autoGo.opened ? <Navigation className="w-6 h-6" /> : autoGo.left}</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[11px] font-black tracking-[0.14em] text-emerald-300">{autoGo.opened ? `ABRINDO O ${navApp === 'waze' ? 'WAZE' : 'GOOGLE MAPS'}` : 'INDO PARA A PRÓXIMA'}</p>
                <p className="font-black text-lg leading-snug mt-0.5">Parada {positionOf(s.id)} · {s.address}</p>
                <p className="text-sm text-slate-300">{autoGo.opened ? 'Se não abriu, toque em "Ir agora".' : `${s.area ? `${s.area.split(' - ')[0]} · ` : ''}${s.packages} ${s.packages === 1 ? 'pacote' : 'pacotes'}${typeof s.driveM === 'number' && s.driveM > 0 ? ` · ${String(Math.round(s.driveM / 100) / 10).replace('.', ',')} km` : ''}`}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-4">
              <button onClick={() => setAutoGo(null)} className="py-3.5 rounded-2xl bg-white/10 font-black" data-testid="piloto-cancelar">{autoGo.opened ? 'Fechar' : 'Cancelar'}</button>
              <button onClick={() => { openNav(s); setAutoGo(null); }} className="py-3.5 rounded-2xl bg-blue-600 font-black flex items-center justify-center gap-1.5" data-testid="piloto-ir-agora"><Navigation className="w-5 h-5" /> Ir agora</button>
            </div>
          </div>
        );
      })()}
      {finished && stats && (
        <div className="fixed left-3 right-3 bottom-24 md:bottom-6 md:left-auto md:w-[420px] z-[75] bg-slate-900 text-white rounded-3xl p-5 shadow-2xl text-center" data-testid="piloto-fim">
          <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto"><Check className="w-9 h-9" strokeWidth={3} /></div>
          <p className="font-black text-xl mt-2">{stats.failedStops + stats.retryStops ? 'Rota terminada!' : 'Última entrega feita!'}</p>
          <p className="text-sm text-slate-300 mt-1">{stats.deliveredStops} de {stats.totalStops} paradas · {stats.deliveredPackages} pacotes · {formatDuration(stats.minutesOnStreet)} na rua</p>
          <div className="grid grid-cols-2 gap-2 mt-4">
            <button onClick={() => setFinished(false)} className="py-3.5 rounded-2xl bg-white/10 font-black">Ver a rota</button>
            <button onClick={() => { setFinished(false); setSheet('close'); }} className="py-3.5 rounded-2xl bg-emerald-600 font-black" data-testid="piloto-fechar-dia">Fechar o dia</button>
          </div>
        </div>
      )}
      {sheet === 'prefs' && <RouteSettingsSheet settings={routeSettings} onChange={setRouteSettings} onOpenProofs={() => setSheet('proofs')} onClose={() => setSheet(null)} />}
      {sheet === 'proofs' && <ProofsListSheet onClose={() => setSheet(null)} />}
      {contactStop && (
        <ContactSheet stop={contactStop} onClose={() => setContactStopId(null)} onSave={(phone, name) => { setRoute(setStopContact(route, contactStop.id, phone, name)); setContactStopId(null); }} />
      )}
      {proofStop && (
        <ProofSheet key={proofStop.id} stop={proofStop} position={positionOf(proofStop.id)} settings={routeSettings.askPhoto || routeSettings.askReceiver ? routeSettings : { ...routeSettings, askPhoto: true, askReceiver: true }} onSkip={() => setProofStopId(null)} onSave={(p, photo) => saveProofFor(proofStop, p, photo)} />
      )}

      {scanMode && (
        <Suspense fallback={<div className="fixed inset-0 z-[80] bg-slate-950" />}>
          <PackageScanner
            route={route}
            setRoute={setRoute}
            initialMode={scanMode}
            currentStopId={focus?.id}
            onClose={() => setScanMode(null)}
            onGo={openNav}
            onShowStop={(id) => setSelectedId(id)}
            onAddStops={addFromScanner}
            paused={!!proofStop}
          />
        </Suspense>
      )}

      {sheet === 'load' && (
        <Sheet onClose={() => setSheet(null)} testId="sheet-carregar">
          <h2 className="text-xl font-black text-slate-800 dark:text-white">Ordem de carregamento</h2>
          <p className="text-sm text-slate-500 mt-1">Coloque primeiro no fundo do carro o que você entrega por último. Assim, cada pacote está na mão na hora certa.</p>
          <div className="flex bg-slate-100 dark:bg-slate-800 rounded-xl p-1 mt-4">
            <button onClick={() => setLoadMode('stop')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold ${loadMode === 'stop' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}>Por parada</button>
            <button onClick={() => setLoadMode('code')} className={`flex-1 py-2.5 rounded-lg text-sm font-bold ${loadMode === 'code' ? 'bg-white dark:bg-slate-900 text-slate-800 dark:text-white shadow' : 'text-slate-500'}`}>Por código</button>
          </div>
          {(() => {
            const plan = loadingPlan(route);
            if (plan.length === 0) return <p className="mt-6 text-center text-sm text-slate-500">Nenhuma parada pendente.</p>;
            return (
              <div className="mt-2" data-testid="plano-carregar">
                {!route.optimizedAt && <p className="mt-3 text-xs font-bold text-amber-600">A ordem é a da lista. {hasRoutesPlan ? 'Toque em Ordenar antes de carregar para usar a melhor ordem.' : ''}</p>}
                {plan.map(g => (
                  <div key={g.zone}>
                    <p className="mt-4 text-[11px] font-black uppercase tracking-widest text-slate-400">{LOAD_ZONE_LABEL[g.zone]}</p>
                    {loadMode === 'stop' ? (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                        {g.stops.map(({ stop, position }) => (
                          <div key={stop.id} className="flex items-center gap-3 py-2.5">
                            <span className="w-8 h-8 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-black flex items-center justify-center shrink-0">{position}</span>
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 dark:text-white text-sm leading-snug">{stop.address}</p>
                              <p className="text-xs text-slate-500">{stop.packages} {stop.packages === 1 ? 'pacote' : 'pacotes'} <Codes codes={allCodes(stop)} max={6} /></p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {g.stops.flatMap(({ stop, position }) => {
                          const codes = allCodes(stop);
                          return codes.length ? codes.map(c => <span key={stop.id + c} className="font-mono text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2 py-1 rounded-lg">{c} <span className="text-slate-400">· {position}</span></span>)
                            : [<span key={stop.id} className="text-xs font-bold bg-slate-50 dark:bg-slate-800/50 text-slate-400 px-2 py-1 rounded-lg">sem código · {position}</span>];
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
          <button onClick={() => setSheet(null)} className="mt-5 w-full py-4 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black">Pronto</button>
        </Sheet>
      )}

      {sheet === 'search' && (
        <Sheet onClose={() => setSheet(null)} testId="sheet-buscar">
          <h2 className="text-xl font-black text-slate-800 dark:text-white">Buscar pacote</h2>
          <p className="text-sm text-slate-500 mt-1">Digite o código da etiqueta, o nome da rua ou o apartamento.</p>
          <div className="relative mt-4">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input autoFocus value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Ex.: 47 ou Augusta" className="w-full pl-11 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-white text-lg font-bold" data-testid="campo-buscar" />
          </div>
          {searchQ.trim().length >= 2 && searchHits.length === 0 && <p className="mt-4 text-sm text-slate-500 text-center">Nenhuma parada com "{searchQ}".</p>}
          <div className="space-y-2 mt-4" data-testid="resultado-busca">
            {searchHits.slice(0, 8).map(h => (
              <div key={h.stop.id + (h.unit?.id || '')} className={`rounded-2xl p-4 border-2 ${h.stop.status === 'pending' ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20' : 'border-slate-200 dark:border-slate-700'}`}>
                <p className={`text-[11px] font-black tracking-widest uppercase ${h.stop.status === 'pending' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                  {h.stop.status === 'pending' ? `Achei${h.zone ? ` · ${LOAD_ZONE_LABEL[h.zone].split(' (')[0].toLowerCase()}` : ''}` : h.stop.status === 'delivered' ? 'Já entregue' : 'Para devolver'}
                </p>
                <p className={`text-2xl font-black ${h.stop.status === 'pending' ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}`}>Parada {h.position}</p>
                <p className="font-bold text-slate-800 dark:text-white">{h.stop.address}{h.unit ? ` · ${h.unit.label}` : ''}</p>
                <p className="text-xs text-slate-500 mt-0.5"><Codes codes={h.unit?.codes || allCodes(h.stop)} max={6} /></p>
                {h.stop.status === 'pending' && (
                  <div className="grid grid-cols-2 gap-2 mt-3">
                    <button onClick={() => { setSelectedId(h.stop.id); setSheet(null); }} className="py-3 rounded-xl bg-brand dark:bg-blue-600 text-white font-black text-sm">Ver parada</button>
                    <button onClick={() => openNav(h.stop)} className="py-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black text-sm flex items-center justify-center gap-1"><Navigation className="w-4 h-4" /> Ir agora</button>
                  </div>
                )}
              </div>
            ))}
          </div>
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
