// Bipar pacote com a câmera: carregar o carro, achar e entregar.
// Lê o código de barras da etiqueta (BarcodeDetector do navegador quando existe;
// senão a biblioteca ZXing, carregada só quando abre a câmera).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Navigation, Check, Keyboard, AlertTriangle, Plus, Search, CameraOff } from 'lucide-react';
import {
  DeliveryRoute,
  LOAD_ZONE_LABEL,
  ParsedStop,
  RouteStop,
  ScanMode,
  CodeMatch,
  DeliverScanResult,
  allCodes,
  assignCode,
  fullAddress,
  loadProgress,
  markDelivered,
  markLoaded,
  matchCode,
  nextStop,
  normalizeCode,
  notLoaded,
  parsePastedStops,
  scanDeliver,
} from '../utils/deliveryRoute';

interface Props {
  route: DeliveryRoute;
  setRoute: (r: DeliveryRoute) => void;
  initialMode: ScanMode;
  currentStopId?: string;
  onClose: () => void;
  onGo: (s: RouteStop) => void;
  onShowStop: (id: string) => void;
  onAddStops: (items: ParsedStop[]) => DeliveryRoute | null; // devolve a rota nova
}

type Result =
  | { type: 'load'; match: CodeMatch; already: boolean; code: string }
  | { type: 'find'; match: CodeMatch; code: string }
  | { type: 'deliver'; res: DeliverScanResult; code: string }
  | { type: 'unknown'; code: string }
  | { type: 'choose'; code: string }
  | { type: 'new'; code: string }
  | { type: 'added'; match: CodeMatch; code: string; existed: boolean };

const ZONE_BG: Record<string, string> = { front: 'bg-emerald-600', middle: 'bg-blue-600', back: 'bg-violet-600' };
const FORMATS = ['code_128', 'code_39', 'code_93', 'ean_13', 'ean_8', 'itf', 'codabar', 'qr_code', 'data_matrix', 'upc_a'];

const beep = () => {
  try { navigator.vibrate?.(70); } catch { /* ok */ }
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 1400; g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.09);
    o.onended = () => ctx.close();
  } catch { /* ok */ }
};

export const PackageScanner: React.FC<Props> = ({ route, setRoute, initialMode, currentStopId, onClose, onGo, onShowStop, onAddStops }) => {
  const [mode, setMode] = useState<ScanMode>(initialMode);
  const [result, setResult] = useState<Result | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [chooseQ, setChooseQ] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [showMissing, setShowMissing] = useState(false);
  const [deliverId, setDeliverId] = useState<string | undefined>(currentStopId ?? nextStop(route)?.id);
  const videoRef = useRef<HTMLVideoElement>(null);
  const last = useRef<{ code: string; t: number }>({ code: '', t: 0 });
  // Valores atuais para o leitor (que roda fora do ciclo do React)
  const state = useRef({ route, mode, deliverId, paused: false });
  state.current.route = route;
  state.current.mode = mode;
  state.current.deliverId = deliverId;
  state.current.paused = !!result && (result.type === 'choose' || result.type === 'new' || result.type === 'unknown') || typing;

  const deliverStop = deliverId ? route.stops.find(s => s.id === deliverId) : undefined;
  const progress = useMemo(() => loadProgress(route), [route]);

  const handleCode = (raw: string) => {
    const code = normalizeCode(raw);
    if (code.length < 2) return;
    const now = Date.now();
    if (last.current.code === code && now - last.current.t < 2500) return;
    last.current = { code, t: now };
    beep();
    const { route: r, mode: m, deliverId: dId } = state.current;
    if (m === 'add') {
      const match = matchCode(r, code);
      setResult(match ? { type: 'added', match, code, existed: true } : { type: 'new', code });
      return;
    }
    if (m === 'load') {
      const match = matchCode(r, code);
      if (!match) { setResult({ type: 'unknown', code }); return; }
      const l = markLoaded(r, code);
      if (!l.already) setRoute(l.route);
      setResult({ type: 'load', match, already: l.already, code });
      return;
    }
    if (m === 'find') {
      const match = matchCode(r, code);
      setResult(match ? { type: 'find', match, code } : { type: 'unknown', code });
      return;
    }
    if (!dId) { setResult({ type: 'unknown', code }); return; }
    const res = scanDeliver(r, dId, code);
    if (res.kind === 'unknown') { setResult({ type: 'unknown', code }); return; }
    if (res.route !== r) setRoute(res.route);
    setResult({ type: 'deliver', res, code });
    if (res.kind === 'delivered') setDeliverId(nextStop(res.route)?.id);
  };
  const handleRef = useRef(handleCode);
  handleRef.current = handleCode;

  // Câmera
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let controls: { stop: () => void } | null = null;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no-camera');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        if (stopped) { stream.getTracks().forEach(t => t.stop()); return; }
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play().catch(() => { /* ok */ });
        const BD = (window as any).BarcodeDetector;
        if (BD) {
          const supported: string[] = await BD.getSupportedFormats?.().catch(() => []) ?? [];
          const formats = FORMATS.filter(f => supported.includes(f));
          if (formats.length) {
            const detector = new BD({ formats });
            const loop = async () => {
              if (stopped) return;
              if (!state.current.paused && video.readyState >= 2) {
                try {
                  const codes = await detector.detect(video);
                  if (codes?.[0]?.rawValue) handleRef.current(codes[0].rawValue);
                } catch { /* quadro ruim: tenta de novo */ }
              }
              timer = setTimeout(loop, 220);
            };
            loop();
            return;
          }
        }
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (stopped) return;
        const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 200 });
        controls = await reader.decodeFromVideoElement(video, (res) => {
          if (res && !state.current.paused) handleRef.current(res.getText());
        });
      } catch (e: any) {
        setCamError(e?.name === 'NotAllowedError'
          ? 'O app não tem permissão para usar a câmera. Libere nas configurações do navegador, ou digite o código.'
          : 'Não deu para abrir a câmera neste aparelho. Você pode digitar o código.');
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      controls?.stop();
      stream?.getTracks().forEach(t => t.stop());
    };
  }, []);

  const submitTyped = () => {
    const c = typed.trim();
    setTyping(false);
    setTyped('');
    last.current = { code: '', t: 0 };
    if (c) handleCode(c);
  };

  const assignTo = (stopId: string, code: string) => {
    let r = assignCode(route, stopId, code);
    if (mode === 'load') r = markLoaded(r, code).route;
    setRoute(r);
    last.current = { code: '', t: 0 };
    if (mode === 'deliver' && stopId === deliverId) {
      const res = scanDeliver(r, stopId, code);
      if (res.route !== r) setRoute(res.route);
      setResult({ type: 'deliver', res, code });
      if (res.kind === 'delivered') setDeliverId(nextStop(res.route)?.id);
      return;
    }
    const match = matchCode(r, code);
    setResult(match ? (mode === 'load' ? { type: 'load', match, already: false, code } : { type: 'find', match, code }) : null);
  };

  const addNew = (code: string) => {
    const items = parsePastedStops(newAddress).map(p => ({ ...p, codes: Array.from(new Set([...(p.codes || []), code])) }));
    if (!items.length) return;
    const r = onAddStops(items.slice(0, 1));
    setNewAddress('');
    if (!r) { setResult(null); return; }
    const after = mode === 'load' ? markLoaded(r, code).route : r;
    if (after !== r) setRoute(after);
    const match = matchCode(after, code);
    if (mode === 'add') { setResult(match ? { type: 'added', match, code, existed: false } : null); return; }
    setResult(match ? (mode === 'load' ? { type: 'load', match, already: false, code } : { type: 'find', match, code }) : null);
  };

  const chooseList = useMemo(() => {
    const q = normalizeCode(chooseQ);
    return route.stops
      .map((stop, i) => ({ stop, position: i + 1 }))
      .filter(x => x.stop.status === 'pending')
      .filter(x => !q || normalizeCode(`${x.stop.address} ${x.stop.area || ''} ${x.position}`).includes(q))
      .slice(0, 30);
  }, [route, chooseQ]);

  const card = 'absolute left-3 right-3 bottom-4 z-20 bg-white dark:bg-slate-900 text-slate-800 dark:text-white rounded-3xl p-5 shadow-2xl max-h-[62vh] overflow-y-auto';

  const renderResult = () => {
    if (!result && mode === 'add') return (
      <div className={card} data-testid="bipar-resultado">
        <p className="font-black text-lg">Montar a rota bipando</p>
        <p className="text-sm text-slate-500 mt-1">Bipe a etiqueta e digite o endereço dela. Depois é só bipar o próximo.</p>
        <p className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200" data-testid="bipar-total-paradas">{route.stops.length} {route.stops.length === 1 ? 'parada' : 'paradas'} na rota</p>
      </div>
    );
    if (result?.type === 'added') {
      const { match, existed } = result;
      return (
        <div className={card} data-testid="bipar-resultado">
          <p className={`text-xs font-black ${existed ? 'text-amber-600' : 'text-emerald-600'}`}>{existed ? 'ESSE PACOTE JÁ ESTÁ NA ROTA' : '✓ ADICIONADO'}</p>
          <p className="font-black text-lg mt-1">Parada {match.position}{match.unit ? ` · ${match.unit.label}` : ''}</p>
          <p className="text-sm text-slate-500">{fullAddress(match.stop)}</p>
          <p className="mt-3 text-sm font-bold text-slate-700 dark:text-slate-200" data-testid="bipar-total-paradas">{route.stops.length} {route.stops.length === 1 ? 'parada' : 'paradas'} na rota · bipe o próximo pacote</p>
          <button onClick={onClose} className="mt-3 w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-black" data-testid="bipar-concluir">Terminei de bipar</button>
        </div>
      );
    }
    if (!result) {
      if (mode === 'load') return (
        <div className={card} data-testid="bipar-resultado">
          <p className="font-black text-lg">Carregar o carro</p>
          <p className="text-sm text-slate-500">Bipe cada pacote e o app diz onde colocar.</p>
          <LoadCount progress={progress} onMissing={() => setShowMissing(true)} />
        </div>
      );
      if (mode === 'deliver') return deliverHeader();
      return (
        <div className={card} data-testid="bipar-resultado">
          <p className="font-black text-lg">Achar pacote</p>
          <p className="text-sm text-slate-500">Bipe o pacote que está na sua mão para ver de qual parada ele é.</p>
        </div>
      );
    }
    if (result.type === 'load') {
      const z = result.match.zone;
      return (
        <div className={card} data-testid="bipar-resultado">
          {result.match.stop.status === 'pending' && z ? (
            <div className={`${ZONE_BG[z]} text-white rounded-2xl px-4 py-3`}>
              <p className="text-[11px] font-black tracking-widest opacity-90">{result.already ? 'JÁ BIPADO · ' : ''}COLOQUE NO</p>
              <p className="text-2xl font-black leading-tight" data-testid="bipar-zona">{LOAD_ZONE_LABEL[z].split(' (')[0].toUpperCase()}</p>
            </div>
          ) : (
            <div className="bg-slate-500 text-white rounded-2xl px-4 py-3"><p className="text-xl font-black">Essa parada já foi resolvida</p></div>
          )}
          <p className="mt-3 font-black text-lg leading-snug">Parada {result.match.position} · {result.match.stop.address}{result.match.unit ? ` · ${result.match.unit.label}` : ''}</p>
          <p className="text-sm text-slate-500 font-mono">{result.code}</p>
          <LoadCount progress={progress} onMissing={() => setShowMissing(true)} />
        </div>
      );
    }
    if (result.type === 'find') {
      const s = result.match.stop;
      const pending = s.status === 'pending';
      return (
        <div className={card} data-testid="bipar-resultado">
          <p className={`text-[11px] font-black tracking-widest ${pending ? 'text-emerald-600' : 'text-slate-400'}`}>{pending ? `ACHEI${result.match.zone ? ` · ${LOAD_ZONE_LABEL[result.match.zone].split(' (')[0].toUpperCase()}` : ''}` : s.status === 'delivered' ? 'JÁ ENTREGUE' : 'PARA DEVOLVER'}</p>
          <p className={`text-3xl font-black ${pending ? 'text-emerald-600' : 'text-slate-500'}`}>Parada {result.match.position}</p>
          <p className="font-black text-lg leading-snug">{s.address}{result.match.unit ? ` · ${result.match.unit.label}` : ''}</p>
          <p className="text-sm text-slate-500">{s.area ? `${s.area} · ` : ''}<span className="font-mono">{result.code}</span></p>
          {pending && (
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={() => onGo(s)} className="py-3 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black flex items-center justify-center gap-1.5"><Navigation className="w-4 h-4" /> Ir agora</button>
              <button onClick={() => { onShowStop(s.id); onClose(); }} className="py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-black">Ver parada</button>
            </div>
          )}
        </div>
      );
    }
    if (result.type === 'deliver') {
      const res = result.res;
      if (res.kind === 'other_stop') {
        return (
          <div className={card} data-testid="bipar-resultado">
            <div className="bg-amber-500 text-white rounded-2xl px-4 py-3">
              <p className="text-[11px] font-black tracking-widest opacity-90">ATENÇÃO</p>
              <p className="text-xl font-black leading-tight" data-testid="bipar-outra-parada">Esse pacote é de outra parada</p>
            </div>
            <p className="mt-3 font-black text-lg leading-snug">É da parada {res.match.position} · {res.match.stop.address}</p>
            {deliverStop && <p className="text-sm text-slate-500">Você está na parada {route.stops.findIndex(s => s.id === deliverStop.id) + 1} · {deliverStop.address}</p>}
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={() => setResult(null)} className="py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-black">Guardar de volta</button>
              <button onClick={() => { setDeliverId(res.match.stop.id); setResult(null); onGo(res.match.stop); }} className="py-3 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black">Ir para a {res.match.position}</button>
            </div>
          </div>
        );
      }
      if (res.kind === 'delivered') {
        const nxt = deliverId ? route.stops.find(s => s.id === deliverId) : undefined;
        return (
          <div className={card} data-testid="bipar-resultado">
            <div className="bg-emerald-600 text-white rounded-2xl px-4 py-3">
              <p className="text-[11px] font-black tracking-widest opacity-90">ENTREGUE</p>
              <p className="text-xl font-black leading-tight" data-testid="bipar-entregue">✓ {res.stop.address}</p>
            </div>
            {nxt ? (
              <>
                <p className="mt-3 text-sm text-slate-500">Próxima: <b className="text-slate-800 dark:text-white">{nxt.address}</b></p>
                <button onClick={() => { setResult(null); onGo(nxt); }} className="mt-3 w-full py-3.5 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black flex items-center justify-center gap-1.5"><Navigation className="w-4 h-4" /> Ir para a próxima</button>
              </>
            ) : <p className="mt-3 font-black text-emerald-600">Todas as paradas resolvidas! 🎉</p>}
          </div>
        );
      }
      return deliverHeader(res.kind === 'already' ? 'Esse pacote já foi bipado.' : '✓ Bip! Falta bipar os outros pacotes desta parada.');
    }
    if (result.type === 'unknown') {
      return (
        <div className={card} data-testid="bipar-resultado">
          <div className="bg-amber-500 text-white rounded-2xl px-4 py-3">
            <p className="text-[11px] font-black tracking-widest opacity-90">NÃO ESTÁ NA LISTA</p>
            <p className="text-xl font-black leading-tight font-mono" data-testid="bipar-desconhecido">{result.code}</p>
          </div>
          <p className="mt-3 text-sm text-slate-500">Nenhuma parada tem esse código. Se a sua lista veio sem os códigos, diga de qual parada ele é (o app guarda para as próximas vezes).</p>
          {mode === 'deliver' && deliverStop && (
            <button onClick={() => assignTo(deliverStop.id, result.code)} className="mt-3 w-full py-3.5 rounded-2xl bg-emerald-600 text-white font-black" data-testid="bipar-e-desta">É desta parada ({deliverStop.address})</button>
          )}
          <div className="grid grid-cols-2 gap-2 mt-2">
            <button onClick={() => { setChooseQ(''); setResult({ type: 'choose', code: result.code }); }} className="py-3 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black" data-testid="bipar-escolher">De qual parada é?</button>
            <button onClick={() => setResult({ type: 'new', code: result.code })} className="py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-black flex items-center justify-center gap-1"><Plus className="w-4 h-4" /> Parada nova</button>
          </div>
          <button onClick={() => setResult(null)} className="mt-2 w-full py-2 text-sm font-bold text-slate-400">Ignorar</button>
        </div>
      );
    }
    if (result.type === 'choose') {
      return (
        <div className={card} data-testid="bipar-escolher-lista">
          <p className="font-black text-lg">De qual parada é <span className="font-mono">{result.code}</span>?</p>
          <div className="relative mt-3">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={chooseQ} onChange={e => setChooseQ(e.target.value)} placeholder="Rua ou número da parada" className="w-full pl-9 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" />
          </div>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {chooseList.map(({ stop, position }) => (
              <button key={stop.id} onClick={() => assignTo(stop.id, result.code)} className="w-full text-left flex items-center gap-3 py-2.5">
                <span className="w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-black flex items-center justify-center shrink-0">{position}</span>
                <span className="min-w-0"><span className="block font-bold text-sm">{stop.address}</span><span className="block text-xs text-slate-500">{stop.packages} {stop.packages === 1 ? 'pacote' : 'pacotes'} · {allCodes(stop).length} {allCodes(stop).length === 1 ? 'código' : 'códigos'}</span></span>
              </button>
            ))}
          </div>
          <button onClick={() => setResult({ type: 'unknown', code: result.code })} className="mt-2 w-full py-2 text-sm font-bold text-slate-400">Voltar</button>
        </div>
      );
    }
    // new
    return (
      <div className={card} data-testid="bipar-nova-parada">
        <p className="font-black text-lg">{mode === 'add' ? 'Endereço do pacote' : 'Parada nova para'} <span className="font-mono">{result.code}</span></p>
        <input autoFocus value={newAddress} onChange={e => setNewAddress(e.target.value)} placeholder="Endereço da etiqueta (rua, número, bairro)" className="mt-3 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800" data-testid="bipar-novo-endereco" />
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={() => { setNewAddress(''); setResult(mode === 'add' ? null : { type: 'unknown', code: result.code }); }} className="py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-black" data-testid="bipar-voltar-nova">{mode === 'add' ? 'Pular' : 'Voltar'}</button>
          <button disabled={newAddress.trim().length < 4} onClick={() => addNew(result.code)} className="py-3 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black disabled:opacity-40" data-testid="bipar-adicionar">Adicionar</button>
        </div>
      </div>
    );
  };

  function deliverHeader(msg?: string) {
    if (!deliverStop) return (
      <div className={card} data-testid="bipar-resultado"><p className="font-black text-emerald-600">Todas as paradas resolvidas! 🎉</p></div>
    );
    const scanned = new Set(route.scannedCodes || []);
    const units = deliverStop.units?.length ? deliverStop.units : null;
    const codes = allCodes(deliverStop);
    return (
      <div className={card} data-testid="bipar-resultado">
        <span className="inline-block text-[10px] font-black tracking-widest text-brand dark:text-blue-200 bg-blue-100 dark:bg-blue-900/50 px-2 py-1 rounded-full">PARADA {route.stops.findIndex(s => s.id === deliverStop.id) + 1} · {deliverStop.address.toUpperCase()}</span>
        {msg && <p className="mt-2 text-sm font-bold text-emerald-600" data-testid="bipar-msg">{msg}</p>}
        <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {units ? units.map(u => (
            <div key={u.id} className="flex items-center gap-3 py-2">
              <span className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center ${u.delivered ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300'}`}>{u.delivered && <Check className="w-4 h-4" strokeWidth={3} />}</span>
              <span className="flex-1 font-bold text-sm">{u.label} <span className="font-mono text-xs text-slate-500">{(u.codes || []).join(' ')}</span></span>
              <span className={`text-xs font-black ${u.delivered ? 'text-emerald-600' : 'text-amber-600'}`}>{u.delivered ? 'bipado' : 'falta'}</span>
            </div>
          )) : codes.length ? codes.map(c => (
            <div key={c} className="flex items-center gap-3 py-2">
              <span className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center ${scanned.has(normalizeCode(c)) ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300'}`}>{scanned.has(normalizeCode(c)) && <Check className="w-4 h-4" strokeWidth={3} />}</span>
              <span className="flex-1 font-mono text-sm font-bold">{c}</span>
            </div>
          )) : <p className="py-2 text-sm text-slate-500">Essa parada ainda não tem código. Bipe o pacote e diga que é desta parada.</p>}
        </div>
        {codes.length < deliverStop.packages && !units && (
          <p className="text-xs text-slate-500 mt-1">{deliverStop.packages} pacotes, {codes.length} com código. Quando terminar, marque como entregue.</p>
        )}
        <div className="grid grid-cols-2 gap-2 mt-3">
          <button onClick={() => onGo(deliverStop)} className="py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-black flex items-center justify-center gap-1.5"><Navigation className="w-4 h-4" /> Ir</button>
          <button onClick={() => { const r = markDelivered(route, deliverStop.id); setRoute(r); setDeliverId(nextStop(r)?.id); setResult(null); }} className="py-3 rounded-2xl bg-emerald-600 text-white font-black" data-testid="bipar-marcar-entregue">✓ Entregue</button>
        </div>
      </div>
    );
  }

  const missing = showMissing ? notLoaded(route) : [];

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950 text-white" data-testid="bipar">
      <video ref={videoRef} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
      {camError && (
        <div className="absolute inset-x-6 top-1/4 text-center" data-testid="bipar-sem-camera">
          <CameraOff className="w-10 h-10 mx-auto text-slate-400" />
          <p className="mt-3 text-sm text-slate-300">{camError}</p>
        </div>
      )}
      {!camError && (
        <div className="absolute left-[10%] right-[10%] top-[22%] h-40 pointer-events-none">
          <span className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-emerald-400 rounded-tl-2xl" />
          <span className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-emerald-400 rounded-tr-2xl" />
          <span className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-emerald-400 rounded-bl-2xl" />
          <span className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-emerald-400 rounded-br-2xl" />
          <span className="absolute left-3 right-3 top-1/2 h-0.5 bg-emerald-400 shadow-[0_0_12px_#4ade80] animate-pulse" />
        </div>
      )}
      <div className="absolute top-0 inset-x-0 p-4 flex items-center gap-2 z-10">
        <button onClick={onClose} className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0" aria-label="Fechar" data-testid="bipar-fechar"><X className="w-5 h-5" /></button>
        <div className="flex-1 flex bg-white/15 rounded-xl p-1">
          {([['add', 'Montar'], ['load', 'Carregar'], ['find', 'Achar'], ['deliver', 'Entregar']] as [ScanMode, string][]).map(([m, l]) => (
            <button key={m} onClick={() => { setMode(m); setResult(null); last.current = { code: '', t: 0 }; if (m === 'deliver' && !deliverId) setDeliverId(nextStop(route)?.id); }} className={`flex-1 py-2 rounded-lg text-[13px] font-black ${mode === m ? 'bg-white text-slate-900' : 'text-slate-200'}`} data-testid={`bipar-modo-${m}`}>{l}</button>
          ))}
        </div>
        <button onClick={() => setTyping(true)} className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0" aria-label="Digitar código" data-testid="bipar-digitar"><Keyboard className="w-5 h-5" /></button>
      </div>
      {!camError && !result && <p className="absolute inset-x-0 top-[calc(22%-2rem)] text-center text-sm font-semibold text-slate-200 z-10">Aponte para o código de barras da etiqueta</p>}

      {renderResult()}

      {typing && (
        <div className="absolute inset-0 z-30 bg-slate-950/80 flex items-start justify-center pt-28 px-6">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 text-slate-800 dark:text-white rounded-3xl p-5">
            <p className="font-black text-lg">Digitar código</p>
            <input autoFocus value={typed} onChange={e => setTyped(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') submitTyped(); }} placeholder="Ex.: BR2412345647" className="mt-3 w-full p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-lg" data-testid="bipar-campo-codigo" />
            <div className="grid grid-cols-2 gap-2 mt-3">
              <button onClick={() => { setTyping(false); setTyped(''); }} className="py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 font-black">Cancelar</button>
              <button onClick={submitTyped} className="py-3 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black" data-testid="bipar-ok-codigo">OK</button>
            </div>
          </div>
        </div>
      )}

      {showMissing && (
        <div className="absolute inset-0 z-30 bg-slate-950/80 flex items-end">
          <div className="w-full bg-white dark:bg-slate-900 text-slate-800 dark:text-white rounded-t-3xl p-5 max-h-[80vh] overflow-y-auto" data-testid="bipar-faltam">
            <p className="font-black text-lg">Faltam carregar</p>
            <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
              {missing.map(({ stop, position, missing: m }) => (
                <div key={stop.id} className="py-2.5">
                  <p className="font-bold text-sm">{position} · {stop.address}</p>
                  <p className="text-xs text-slate-500 font-mono">{m.length ? m.join(' ') : 'sem código na lista'}</p>
                </div>
              ))}
              {missing.length === 0 && <p className="py-4 text-center font-black text-emerald-600">Tudo carregado! 🎉</p>}
            </div>
            <button onClick={() => setShowMissing(false)} className="mt-3 w-full py-3.5 rounded-2xl bg-brand dark:bg-blue-600 text-white font-black">Voltar a bipar</button>
          </div>
        </div>
      )}
    </div>
  );
};

const LoadCount: React.FC<{ progress: { loaded: number; total: number }; onMissing: () => void }> = ({ progress, onMissing }) => (
  <div className="mt-3" data-testid="bipar-carregados">
    <div className="flex justify-between font-black"><span>Carregados</span><span>{progress.loaded} de {progress.total} pacotes</span></div>
    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden"><div className="h-full bg-emerald-600" style={{ width: `${progress.total ? Math.round((progress.loaded / progress.total) * 100) : 0}%` }} /></div>
    {progress.total > progress.loaded && <button onClick={onMissing} className="mt-2 text-xs font-bold text-brand dark:text-blue-400 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Ver os {progress.total - progress.loaded} que faltam</button>}
  </div>
);

export default PackageScanner;
