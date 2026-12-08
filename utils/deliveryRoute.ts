// "Minha rota de hoje": entregas porta a porta (várias paradas no dia).
//
// A lista de paradas fica guardada só no celular (localStorage) até o
// fechamento do dia. Ao fechar, vira um frete comum (tabela freights), então
// Início, Contas e Histórico funcionam sem nada novo no banco.
//
// Tudo aqui é lógica pura (sem tela), para poder ser testado.

export type StopStatus = 'pending' | 'delivered' | 'failed';
export type FailReason = 'not_home' | 'not_found' | 'refused' | 'other';

export interface RouteStop {
  id: string;
  address: string;
  packages: number;
  note?: string;
  status: StopStatus;
  failReason?: FailReason;
  failNote?: string;
  attempts: number; // tentativas sem sucesso ("ninguém em casa")
  doneAt?: string; // ISO
  lat?: number;
  lng?: number;
  codes?: string[]; // código/etiqueta dos pacotes (ex.: BR47)
  area?: string; // bairro, cidade e UF (ex.: "Macedo, Guarulhos - SP")
  units?: StopUnit[]; // mesmo prédio: várias entregas numa parada só
  driveSec?: number; // tempo de carro até esta parada (vem do Ordenar)
  driveM?: number; // distância até esta parada (vem do Ordenar)
  phone?: string; // telefone do cliente, só números com DDD (ex.: 11987654321)
  contactName?: string; // nome do cliente (para a mensagem do WhatsApp)
  proof?: DeliveryProof; // comprovante (foto fica no celular, fora do localStorage)
}

export type ReceivedBy = 'self' | 'doorman' | 'neighbor' | 'family' | 'left';
export const RECEIVED_BY_LABEL: Record<ReceivedBy, string> = {
  self: 'A própria pessoa',
  doorman: 'Porteiro',
  neighbor: 'Vizinho',
  family: 'Familiar',
  left: 'Deixei no local',
};

export interface DeliveryProof {
  at: string; // ISO
  photo?: boolean; // tem foto guardada no celular
  receivedBy?: ReceivedBy;
  receiverName?: string;
}

// Uma entrega dentro de uma parada com várias (ex.: apto 12, apto 34).
export interface StopUnit {
  id: string;
  label: string;
  packages: number;
  codes?: string[];
  note?: string;
  delivered?: boolean;
  phone?: string;
}

export interface DeliveryRoute {
  id: string;
  date: string; // YYYY-MM-DD (dia em que começou, horário do celular)
  client: string; // quem paga a rota (Shopee, Mercado Livre...)
  startedAt: string; // ISO
  stops: RouteStop[];
  optimizedAt?: string; // última vez que a rota foi ordenada
  loadedCodes?: string[]; // códigos bipados na hora de carregar o carro
  scannedCodes?: string[]; // códigos bipados na hora de entregar
}

// Sem o PRO Entregas: dá para montar a lista e navegar com até 10 paradas.
export const FREE_ROUTE_STOP_LIMIT = 10;
// Com o PRO Entregas: limites para o custo do Google ficar sob controle.
export const MAX_ROUTE_STOPS = 75;
export const MAX_OPTIMIZATIONS_PER_DAY = 3;

export const FAIL_REASONS: Record<FailReason, { label: string; hint: string }> = {
  not_home: { label: 'Ninguém em casa', hint: 'Volta para o fim da lista, para tentar de novo' },
  not_found: { label: 'Endereço não encontrado', hint: 'Fica marcado para devolver no galpão' },
  refused: { label: 'Cliente recusou', hint: 'Fica marcado para devolver no galpão' },
  other: { label: 'Outro motivo', hint: 'Fica marcado para devolver no galpão' },
};

const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export const localDateKey = (d: Date = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

// ---------- Colar lista ----------

export interface ParsedStop { address: string; packages: number; note?: string; codes?: string[]; area?: string; phone?: string }

// Endereço completo para o Google e o Waze (rua + bairro/cidade).
export const fullAddress = (s: { address: string; area?: string }) => (s.area ? `${s.address}, ${s.area}` : s.address);

// Pedaço depois do traço que é bairro/cidade/UF/CEP (e não observação):
//   "Macedo, Guarulhos", "SP", "07000-000", "SP, 07000-000"
const UF_RE = /^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/;
const CEP_RE = /\b\d{5}-?\d{3}\b/;
const CAP = "[A-ZÀ-Ú0-9][\\wÀ-ú.'’ ]*";
const PLACE_RE = new RegExp(`^${CAP}(,\\s*${CAP})+$`);
export const isLocationPart = (seg: string) => {
  const t = seg.trim();
  if (UF_RE.test(t) || CEP_RE.test(t)) return true;
  if (/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\s*,/.test(t)) return true;
  return PLACE_RE.test(t) && !/\b(deixar|entregar|ligar|tocar|chamar|port[aã]o|portaria|fundos)\b/i.test(t);
};

const PKG_RE = /(\d{1,3})\s*(?:pcts?|pct\.?|pacotes?|pacs?|volumes?|vols?\.?|caixas?|cx)\b\.?/i;

// Código do pacote na linha: "BR2412345678", "SPX123456", "#47", "cód 47".
// Prefixos em MAIÚSCULAS e com algum número (para não pegar "Brasil").
const PREFIX_CODE_RE = /\b(?:BR|SPX|MLB?|AMZ|TBA|JT|LGI)[A-Z0-9]*\d[A-Z0-9]*\b/g;
const HASH_CODE_RE = /#\s?([A-Za-z0-9]{2,20})\b/g;
const LABEL_CODE_RE = /\bc[oó]d(?:igo)?\.?:?\s*([A-Za-z0-9]{2,20})\b/gi;

export const extractCodes = (line: string) => {
  const codes: string[] = [];
  let rest = line;
  rest = rest.replace(LABEL_CODE_RE, (_m, c) => { codes.push(String(c).toUpperCase()); return ' '; });
  rest = rest.replace(HASH_CODE_RE, (_m, c) => { codes.push(String(c).toUpperCase()); return ' '; });
  rest = rest.replace(PREFIX_CODE_RE, (m) => { codes.push(m.toUpperCase()); return ' '; });
  rest = rest.replace(/\(\s*\)/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return { codes: Array.from(new Set(codes)), rest };
};

// Telefone do cliente na linha: "(11) 98765-4321", "11 98765 4321", "+55 11 987654321", "tel: 1198765-4321".
// Precisa de DDD (2 dígitos) + 8 ou 9 dígitos. CEP (00000-000) e código de pacote não entram.
const PHONE_RE = /(?:\b(?:tel|fone|telefone|cel|celular|whats(?:app)?|zap)\b\.?:?\s*)?(?<![\w#])(?:\+?55[\s.-]?)?\(?([1-9]\d)\)?[\s.-]?(9?\d{4})[\s.-]?(\d{4})(?![\w-])/i;

export const extractPhone = (line: string) => {
  const m = line.match(PHONE_RE);
  if (!m || m.index === undefined) return { rest: line };
  const phone = `${m[1]}${m[2]}${m[3]}`;
  const rest = (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length))
    .replace(/\(\s*\)/g, ' ').replace(/([-–])\s+[-–](?=\s|$)/g, '$1').replace(/\s+[-–]\s*$/, '').replace(/\s{2,}/g, ' ').trim();
  return { phone, rest };
};

// Só números com DDD (10 ou 11 dígitos), sem o 55. Devolve undefined se não parecer telefone.
export const cleanPhone = (raw: string) => {
  let d = String(raw || '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 || d.length === 11 ? d : undefined;
};

export const formatPhone = (d?: string) => {
  if (!d) return '';
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
};

// Complemento: "apto 32", "bloco B", "casa 2"... (o que diferencia entregas no mesmo prédio)
const COMPLEMENT_RE = /[\s,–-]*\b(apto?\.?|apartamento|ap\.?|bl(?:oco)?\.?|casa|loja|sala|fundos|cj|conjunto|torre)\b.*$/i;

export const splitComplement = (address: string) => {
  const parts = address.split(/\s+–\s+/);
  let base = parts[0];
  const comp: string[] = parts.slice(1);
  const m = base.match(COMPLEMENT_RE);
  if (m && m.index !== undefined && m.index > 3) {
    comp.unshift(base.slice(m.index).replace(/^[\s,–-]+/, ''));
    base = base.slice(0, m.index);
  }
  return { base: base.replace(/[\s,;–-]+$/, '').trim(), complement: comp.join(' – ').trim() };
};

// Chave para saber se dois endereços são o mesmo prédio.
export const addressKey = (address: string) => splitComplement(address).base
  .toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\bavenida\b/g, 'av').replace(/\brua\b/g, 'r').replace(/\bnumero\b|\bn[o°º]\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

// Uma parada por linha. Entende coisas como:
//   "Rua Tiradentes, 402 apto 32 - 3 pct"
//   "Rua Santos Dumont, 77 (2 pacotes)"
//   "Rua Bento Gonçalves 300 - deixar no bar ao lado"
//   "[03/12 10:15] João: Av. Brasil 1840"   (cabeçalho do WhatsApp)
//   "1) Rua X, 10" / "2. Rua Y, 20"          (numeração)
export const parsePastedStops = (text: string): ParsedStop[] => {
  const out: ParsedStop[] = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    // Cabeçalho do WhatsApp: "[03/12/2026 10:15] Nome: " ou "03/12/2026 10:15 - Nome: "
    line = line.replace(/^\[[^\]]*\]\s*[^:]{1,40}:\s*/, '');
    line = line.replace(/^\d{1,2}\/\d{1,2}(?:\/\d{2,4})?,?\s+\d{1,2}:\d{2}\s*-\s*[^:]{1,40}:\s*/, '');
    // Numeração no começo: "1) ", "2. ", "3 - ", "#4 "
    line = line.replace(/^#?\d{1,3}\s*[).\-–]\s+/, '');
    // Marcadores de lista
    line = line.replace(/^[•*\-–]\s+/, '');
    if (!/[a-zà-ú]{2,}/i.test(line)) continue; // linha sem endereço (só número, emoji...)

    const ph = extractPhone(line);
    line = ph.rest;
    const ex = extractCodes(line);
    line = ex.rest;
    let packages = 1;
    let note: string | undefined;
    let area: string | undefined;

    // Pacotes entre parênteses ou soltos
    const paren = line.match(/\(([^)]*)\)/);
    if (paren && PKG_RE.test(paren[1])) {
      packages = Number(paren[1].match(PKG_RE)![1]);
      line = line.replace(paren[0], ' ');
    } else {
      const m = line.match(PKG_RE);
      if (m) {
        packages = Number(m[1]);
        line = line.replace(m[0], ' ');
      }
    }

    // Observação depois de " - " (o que sobrar e não for parte do endereço)
    const parts = line.split(/\s+[-–]\s+/);
    if (parts.length > 1) {
      const rest = parts.slice(1).map(p => p.trim()).filter(Boolean);
      // "apto 32", "bloco B", "casa 2", "loja 3" continuam no endereço
      const complement = rest.filter(p => /^(apto?|apartamento|bl(oco)?|casa|loja|sala|fundos|cj|conjunto|torre)\b/i.test(p));
      const location = rest.filter(p => !complement.includes(p) && isLocationPart(p));
      const notes = rest.filter(p => !complement.includes(p) && !location.includes(p));
      if (location.length) area = location.join(' - ');
      line = [parts[0], ...complement].join(' – ');
      if (notes.length) note = notes.join(' · ');
    }
    if (!note) {
      const parenNote = line.match(/\(([^)]+)\)/);
      if (parenNote) { note = parenNote[1].trim(); line = line.replace(parenNote[0], ' '); }
    }

    const address = line.replace(/\s{2,}/g, ' ').replace(/[\s,;–-]+$/, '').trim();
    if (!address) continue;
    out.push({ address, packages: Math.max(1, ex.codes.length, Math.min(packages, 999)), ...(note ? { note } : {}), ...(ex.codes.length ? { codes: ex.codes } : {}), ...(area ? { area } : {}), ...(ph.phone ? { phone: ph.phone } : {}) });
  }
  return out;
};

// ---------- Rota ----------

export const newRoute = (client = 'Shopee', now: Date = new Date()): DeliveryRoute => ({
  id: rid(),
  date: localDateKey(now),
  client,
  startedAt: now.toISOString(),
  stops: [],
});

export const makeStop = (p: ParsedStop): RouteStop => ({
  id: rid(),
  address: p.address,
  packages: p.packages,
  ...(p.note ? { note: p.note } : {}),
  ...(p.codes?.length ? { codes: p.codes } : {}),
  ...(p.area ? { area: p.area } : {}),
  ...(p.phone ? { phone: p.phone } : {}),
  status: 'pending',
  attempts: 0,
});

const unitFrom = (p: { address: string; packages: number; note?: string; codes?: string[]; phone?: string }, n: number): StopUnit => {
  const { complement } = splitComplement(p.address);
  return {
    id: rid(),
    label: complement || p.note || `Entrega ${n}`,
    packages: p.packages,
    ...(p.codes?.length ? { codes: p.codes } : {}),
    ...(p.note && complement ? { note: p.note } : {}),
    ...(p.phone ? { phone: p.phone } : {}),
  };
};

// Junta mais uma entrega numa parada do mesmo prédio.
const mergeIntoStop = (stop: RouteStop, p: ParsedStop): RouteStop => {
  const units = stop.units?.length ? stop.units : [unitFrom(stop, 1)];
  const unit = unitFrom(p, units.length + 1);
  const all = [...units, unit];
  const codes = Array.from(new Set(all.flatMap(u => u.codes || [])));
  return {
    ...stop,
    address: splitComplement(stop.address).base || stop.address,
    note: undefined,
    area: stop.area || p.area,
    phone: stop.phone || p.phone,
    units: all,
    packages: all.reduce((a, u) => a + u.packages, 0),
    ...(codes.length ? { codes } : { codes: undefined }),
  };
};

export const stopPackagesDelivered = (s: RouteStop) => {
  if (s.status === 'delivered') return s.packages;
  if (s.units?.length) return s.units.filter(u => u.delivered).reduce((a, u) => a + u.packages, 0);
  return 0;
};

export const stopLimitFor = (hasRoutesPlan: boolean) => (hasRoutesPlan ? MAX_ROUTE_STOPS : FREE_ROUTE_STOP_LIMIT);

// Adiciona respeitando o limite do plano. Devolve quantas ficaram de fora.
// Endereços iguais (mesmo prédio, outro apto) viram uma parada só, com várias entregas.
export const addStops = (route: DeliveryRoute, items: ParsedStop[], limit: number) => {
  const stops = [...route.stops];
  let added = 0;
  let merged = 0;
  let skipped = 0;
  for (const p of items) {
    const key = addressKey(p.address);
    const idx = key ? stops.findIndex(s => s.status === 'pending' && addressKey(s.address) === key) : -1;
    if (idx >= 0) {
      stops[idx] = mergeIntoStop(stops[idx], p);
      merged++;
    } else if (stops.length < limit) {
      stops.push(makeStop(p));
      added++;
    } else {
      skipped++;
    }
  }
  return { route: { ...route, stops }, added, merged, skipped };
};

export const removeStop = (route: DeliveryRoute, id: string): DeliveryRoute => ({ ...route, stops: route.stops.filter(s => s.id !== id) });

export const nextStop = (route: DeliveryRoute) => route.stops.find(s => s.status === 'pending');

export const markDelivered = (route: DeliveryRoute, id: string, now: Date = new Date()): DeliveryRoute => ({
  ...route,
  stops: route.stops.map(s => (s.id === id
    ? { ...s, status: 'delivered' as const, doneAt: now.toISOString(), failReason: undefined, ...(s.units ? { units: s.units.map(u => ({ ...u, delivered: true })) } : {}) }
    : s)),
});

// Mesmo prédio: marca (ou desmarca) uma entrega. Quando todas estão entregues, a parada fica entregue.
export const toggleUnitDelivered = (route: DeliveryRoute, stopId: string, unitId: string, now: Date = new Date()): DeliveryRoute => ({
  ...route,
  stops: route.stops.map(s => {
    if (s.id !== stopId || !s.units) return s;
    const units = s.units.map(u => (u.id === unitId ? { ...u, delivered: !u.delivered } : u));
    const all = units.every(u => u.delivered);
    return all
      ? { ...s, units, status: 'delivered' as const, doneAt: now.toISOString(), failReason: undefined }
      : { ...s, units, ...(s.status === 'delivered' ? { status: 'pending' as const, doneAt: undefined } : {}) };
  }),
});

// "Ninguém em casa" volta para o fim da lista (para tentar de novo);
// os outros motivos ficam para devolver no galpão.
export const markFailed = (route: DeliveryRoute, id: string, reason: FailReason, note?: string, now: Date = new Date()): DeliveryRoute => {
  const stop = route.stops.find(s => s.id === id);
  if (!stop) return route;
  const others = route.stops.filter(s => s.id !== id);
  if (reason === 'not_home') {
    const updated: RouteStop = { ...stop, status: 'pending', failReason: 'not_home', attempts: stop.attempts + 1, doneAt: now.toISOString() };
    return { ...route, stops: [...others, updated] };
  }
  const updated: RouteStop = { ...stop, status: 'failed', failReason: reason, failNote: note?.trim() || undefined, attempts: stop.attempts + 1, doneAt: now.toISOString() };
  return { ...route, stops: route.stops.map(s => (s.id === id ? updated : s)) };
};

// Desfaz (por engano): volta a parada para "falta entregar".
export const undoStop = (route: DeliveryRoute, id: string): DeliveryRoute => ({
  ...route,
  stops: route.stops.map(s => (s.id === id
    ? { ...s, status: 'pending' as const, failReason: undefined, failNote: undefined, doneAt: undefined, ...(s.units ? { units: s.units.map(u => ({ ...u, delivered: false })) } : {}) }
    : s)),
});

// Aplica a ordem que veio do servidor: as paradas pendentes na ordem nova,
// as já resolvidas ficam onde estavam (no começo da lista).
export const applyOrder = (
  route: DeliveryRoute,
  orderedIds: string[],
  coords: Record<string, { lat: number; lng: number }> = {},
  now: Date = new Date(),
  legs: Record<string, { s: number; m: number }> = {},
): DeliveryRoute => {
  const done = route.stops.filter(s => s.status !== 'pending');
  const pending = route.stops.filter(s => s.status === 'pending');
  const byId = new Map(pending.map(s => [s.id, s]));
  const ordered: RouteStop[] = [];
  for (const id of orderedIds) {
    const s = byId.get(id);
    if (s) { ordered.push(s); byId.delete(id); }
  }
  // Qualquer parada que o servidor não devolveu continua no fim, na ordem antiga.
  for (const s of pending) if (byId.has(s.id)) ordered.push(s);
  const withCoords = ordered.map(s => {
    let x = coords[s.id] ? { ...s, lat: coords[s.id].lat, lng: coords[s.id].lng } : s;
    const l = legs[s.id];
    x = l && Number.isFinite(l.s) && Number.isFinite(l.m) ? { ...x, driveSec: l.s, driveM: l.m } : { ...x, driveSec: undefined, driveM: undefined };
    return x;
  });
  return { ...route, stops: [...done, ...withCoords], optimizedAt: now.toISOString() };
};

export interface RouteStats {
  totalStops: number;
  doneStops: number; // entregues + não entregues definitivos
  deliveredStops: number;
  failedStops: number; // para devolver
  pendingStops: number;
  totalPackages: number;
  deliveredPackages: number;
  returnPackages: number;
  retryStops: number; // pendentes que já tiveram "ninguém em casa"
  minutesOnStreet: number;
}

export const routeStats = (route: DeliveryRoute, now: Date = new Date()): RouteStats => {
  const s = route.stops;
  const delivered = s.filter(x => x.status === 'delivered');
  const failed = s.filter(x => x.status === 'failed');
  const pending = s.filter(x => x.status === 'pending');
  return {
    totalStops: s.length,
    doneStops: delivered.length + failed.length,
    deliveredStops: delivered.length,
    failedStops: failed.length,
    pendingStops: pending.length,
    totalPackages: s.reduce((a, x) => a + x.packages, 0),
    deliveredPackages: s.reduce((a, x) => a + stopPackagesDelivered(x), 0),
    returnPackages: [...failed, ...pending].reduce((a, x) => a + x.packages - stopPackagesDelivered(x), 0),
    retryStops: pending.filter(x => x.attempts > 0).length,
    minutesOnStreet: Math.max(0, Math.round((now.getTime() - new Date(route.startedAt).getTime()) / 60000)),
  };
};

export const formatDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
};

// ---------- Previsão de horários ----------

export interface RouteEstimate {
  perStopMin: number | null; // minutos por entrega (média do dia)
  finishAt: Date | null; // quando deve terminar
  etaById: Record<string, Date>; // chegada prevista em cada parada pendente
  remainingKm: number | null; // km de carro que faltam (depois do Ordenar)
}

const DEFAULT_SERVICE_MIN = 3; // tempo parado em cada entrega, até ter a média do dia

// Usa o tempo de carro do Ordenar (quando tem) + o tempo médio parado em cada entrega.
// Sem o Ordenar, usa só a média do dia (a partir da 3ª parada resolvida).
export const routeEstimate = (route: DeliveryRoute, now: Date = new Date()): RouteEstimate => {
  const pending = route.stops.filter(s => s.status === 'pending');
  const done = route.stops
    .filter(s => s.status !== 'pending' && s.doneAt)
    .sort((a, b) => new Date(a.doneAt!).getTime() - new Date(b.doneAt!).getTime());
  let perStopMin: number | null = null;
  if (done.length >= 3) {
    const span = (new Date(done[done.length - 1].doneAt!).getTime() - new Date(done[0].doneAt!).getTime()) / 60000;
    perStopMin = Math.min(60, Math.max(1, Math.round(span / (done.length - 1))));
  }
  const hasDrive = pending.length > 0 && pending.every(s => typeof s.driveSec === 'number');
  const etaById: Record<string, Date> = {};
  if (pending.length === 0) return { perStopMin, finishAt: null, etaById, remainingKm: null };
  if (!hasDrive && perStopMin === null) return { perStopMin, finishAt: null, etaById, remainingKm: null };

  let service = DEFAULT_SERVICE_MIN;
  if (hasDrive && perStopMin !== null) {
    const drives = done.filter(s => typeof s.driveSec === 'number').map(s => s.driveSec! / 60);
    const avgDrive = drives.length ? drives.reduce((a, b) => a + b, 0) / drives.length : 0;
    service = Math.max(1, perStopMin - avgDrive);
  }
  let t = now.getTime();
  for (const s of pending) {
    const travel = hasDrive ? (s.driveSec! / 60) : perStopMin!;
    t += travel * 60000;
    etaById[s.id] = new Date(t);
    if (hasDrive) t += service * 60000;
  }
  const remainingKm = hasDrive ? Math.round(pending.reduce((a, s) => a + (s.driveM || 0), 0) / 100) / 10 : null;
  return { perStopMin, finishAt: new Date(t), etaById, remainingKm };
};

export const formatClock = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

// ---------- Buscar pacote ----------

const normalizeSearch = (s: string) => s.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, '');

export interface PackageHit { stop: RouteStop; position: number; unit?: StopUnit; matched: 'code' | 'text'; zone: LoadZone | null }

// Procura pelo código da etiqueta (ou parte dele), pela rua, pelo apto ou pela observação.
export const findPackage = (route: DeliveryRoute, query: string): PackageHit[] => {
  const q = normalizeSearch(query);
  if (q.length < 2) return [];
  const zones = loadZones(route);
  const hits: PackageHit[] = [];
  route.stops.forEach((stop, i) => {
    const position = i + 1;
    const zone = zones[stop.id] ?? null;
    const units = stop.units?.length ? stop.units : null;
    if (units) {
      for (const u of units) {
        if ((u.codes || []).some(c => normalizeSearch(c).includes(q))) { hits.push({ stop, position, unit: u, matched: 'code', zone }); return; }
      }
    } else if ((stop.codes || []).some(c => normalizeSearch(c).includes(q))) {
      hits.push({ stop, position, matched: 'code', zone });
      return;
    }
    // Texto só a partir de 3 letras/números (para "47" não achar todo endereço com 47)
    if (q.length >= 3 && /[A-Z]/.test(q)) {
      const text = [stop.address, stop.area, stop.note, ...(units || []).map(u => `${u.label} ${u.note || ''}`)].join(' ');
      if (normalizeSearch(text).includes(q)) hits.push({ stop, position, matched: 'text', zone });
    }
  });
  // Primeiro as que ainda faltam entregar
  return hits.sort((a, b) => Number(a.stop.status !== 'pending') - Number(b.stop.status !== 'pending'));
};

// ---------- Ordem de carregamento ----------

export type LoadZone = 'front' | 'middle' | 'back';
export const LOAD_ZONE_LABEL: Record<LoadZone, string> = {
  front: 'Frente do carro (sai primeiro)',
  middle: 'Meio',
  back: 'Fundo do carro (sai por último)',
};

// Divide as paradas pendentes em 3 partes, na ordem de entrega.
export const loadZones = (route: DeliveryRoute): Record<string, LoadZone> => {
  const pending = route.stops.filter(s => s.status === 'pending');
  const out: Record<string, LoadZone> = {};
  const n = pending.length;
  pending.forEach((s, i) => {
    out[s.id] = n < 3 ? 'front' : i < Math.ceil(n / 3) ? 'front' : i < Math.ceil((2 * n) / 3) ? 'middle' : 'back';
  });
  return out;
};

export const loadingPlan = (route: DeliveryRoute) => {
  const zones = loadZones(route);
  const groups: { zone: LoadZone; stops: { stop: RouteStop; position: number }[] }[] = (['front', 'middle', 'back'] as LoadZone[]).map(zone => ({ zone, stops: [] }));
  route.stops.forEach((stop, i) => {
    const z = zones[stop.id];
    if (z) groups.find(g => g.zone === z)!.stops.push({ stop, position: i + 1 });
  });
  return groups.filter(g => g.stops.length > 0);
};

export const allCodes = (s: RouteStop) => Array.from(new Set([...(s.codes || []), ...(s.units || []).flatMap(u => u.codes || [])]));

// ---------- Bipar pacote (código de barras) ----------

export type ScanMode = 'load' | 'find' | 'deliver';

export const normalizeCode = (raw: string) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const sameCode = (stored: string, scanned: string) => {
  const a = normalizeCode(stored);
  if (!a || !scanned) return false;
  if (a === scanned) return true;
  // Etiqueta com prefixo/sufixo a mais (ex.: lista com "BR2412345647", código lido "BR2412345647001")
  return a.length >= 8 && (scanned.includes(a) || (scanned.length >= 8 && a.includes(scanned)));
};

export interface CodeMatch { stop: RouteStop; position: number; unit?: StopUnit; zone: LoadZone | null }

// Acha a parada (e o apto, no mesmo prédio) de um código bipado.
export const matchCode = (route: DeliveryRoute, raw: string): CodeMatch | null => {
  const code = normalizeCode(raw);
  if (code.length < 2) return null;
  const zones = loadZones(route);
  // Primeiro as pendentes (o mesmo código pode estar numa parada já resolvida)
  const order = route.stops.map((s, i) => ({ s, i })).sort((a, b) => Number(a.s.status !== 'pending') - Number(b.s.status !== 'pending'));
  for (const { s, i } of order) {
    const unit = s.units?.find(u => (u.codes || []).some(c => sameCode(c, code)));
    if (unit || (s.codes || []).some(c => sameCode(c, code))) return { stop: s, position: i + 1, unit, zone: zones[s.id] ?? null };
  }
  return null;
};

// Guarda o código numa parada (lista sem códigos: "de qual parada é?").
export const assignCode = (route: DeliveryRoute, stopId: string, raw: string, unitId?: string): DeliveryRoute => {
  const code = normalizeCode(raw);
  if (!code) return route;
  return {
    ...route,
    stops: route.stops.map(s => {
      if (s.id !== stopId) return s;
      if (unitId && s.units) {
        const units = s.units.map(u => (u.id === unitId ? { ...u, codes: Array.from(new Set([...(u.codes || []), code])) } : u));
        return { ...s, units, codes: Array.from(new Set([...(s.codes || []), code])) };
      }
      return { ...s, codes: Array.from(new Set([...(s.codes || []), code])) };
    }),
  };
};

// Carregar o carro: quantos pacotes das paradas pendentes já foram bipados.
export const loadProgress = (route: DeliveryRoute) => {
  const pending = route.stops.filter(s => s.status === 'pending');
  const total = pending.reduce((a, s) => a + s.packages, 0);
  const loaded = new Set(route.loadedCodes || []);
  let done = 0;
  for (const s of pending) {
    const codes = allCodes(s).map(normalizeCode);
    done += Math.min(s.packages, codes.filter(c => loaded.has(c)).length);
  }
  return { loaded: done, total };
};

export const markLoaded = (route: DeliveryRoute, raw: string): { route: DeliveryRoute; already: boolean } => {
  const code = normalizeCode(raw);
  const list = route.loadedCodes || [];
  if (list.includes(code)) return { route, already: true };
  return { route: { ...route, loadedCodes: [...list, code] }, already: false };
};

// Pacotes que ainda não foram bipados no carregamento.
export const notLoaded = (route: DeliveryRoute) => {
  const loaded = new Set(route.loadedCodes || []);
  return route.stops
    .map((stop, i) => ({ stop, position: i + 1, missing: allCodes(stop).map(normalizeCode).filter(c => !loaded.has(c)) }))
    .filter(x => x.stop.status === 'pending' && (x.missing.length > 0 || allCodes(x.stop).length === 0));
};

export type DeliverScanResult =
  | { kind: 'delivered'; route: DeliveryRoute; stop: RouteStop; unit?: StopUnit } // a parada inteira ficou entregue
  | { kind: 'partial'; route: DeliveryRoute; stop: RouteStop; unit?: StopUnit; scanned: number; total: number }
  | { kind: 'already'; route: DeliveryRoute; stop: RouteStop }
  | { kind: 'other_stop'; route: DeliveryRoute; match: CodeMatch }
  | { kind: 'unknown'; route: DeliveryRoute };

// Entregar bipando, na parada atual. Quando todos os códigos da parada (ou do apto)
// foram bipados, marca como entregue sozinho.
export const scanDeliver = (route: DeliveryRoute, currentStopId: string, raw: string, now: Date = new Date()): DeliverScanResult => {
  const code = normalizeCode(raw);
  const m = matchCode(route, code);
  if (!m) return { kind: 'unknown', route };
  if (m.stop.id !== currentStopId) return { kind: 'other_stop', route, match: m };
  const scannedList = route.scannedCodes || [];
  if (scannedList.includes(code)) return { kind: 'already', route, stop: m.stop };
  let r: DeliveryRoute = { ...route, scannedCodes: [...scannedList, code] };
  const scanned = new Set(r.scannedCodes);
  const isScanned = (codes: string[] | undefined) => (codes || []).length > 0 && (codes || []).every(c => scanned.has(normalizeCode(c)) || [...scanned].some(x => sameCode(c, x)));
  const stop = r.stops.find(s => s.id === m.stop.id)!;
  if (stop.units?.length) {
    const unit = m.unit;
    if (unit && !unit.delivered && isScanned(unit.codes)) r = toggleUnitDelivered(r, stop.id, unit.id, now);
    const after = r.stops.find(s => s.id === stop.id)!;
    if (after.status === 'delivered') return { kind: 'delivered', route: r, stop: after, unit };
    const doneUnits = after.units!.filter(u => u.delivered).length;
    return { kind: 'partial', route: r, stop: after, unit, scanned: doneUnits, total: after.units!.length };
  }
  const codes = stop.codes || [];
  const got = codes.filter(c => scanned.has(normalizeCode(c)) || [...scanned].some(x => sameCode(c, x))).length;
  // Todos os códigos bipados e o nº de códigos cobre os pacotes: entregue
  if (got >= codes.length && codes.length >= stop.packages) {
    r = markDelivered(r, stop.id, now);
    return { kind: 'delivered', route: r, stop: r.stops.find(s => s.id === stop.id)! };
  }
  return { kind: 'partial', route: r, stop, scanned: got, total: Math.max(stop.packages, codes.length) };
};

// ---------- Navegação ----------

export const navigationUrl = (stop: Pick<RouteStop, 'address' | 'lat' | 'lng' | 'area'>, app: 'waze' | 'google') => {
  const hasCoords = typeof stop.lat === 'number' && typeof stop.lng === 'number';
  if (app === 'waze') {
    return hasCoords
      ? `https://waze.com/ul?ll=${stop.lat},${stop.lng}&navigate=yes`
      : `https://waze.com/ul?q=${encodeURIComponent(fullAddress(stop))}&navigate=yes`;
  }
  const dest = hasCoords ? `${stop.lat},${stop.lng}` : fullAddress(stop);
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}&travelmode=driving`;
};

// ---------- Fechar o dia ----------

// Quinta-feira da semana seguinte (como a Shopee paga). O entregador pode trocar.
export const defaultPaymentDate = (from: Date = new Date()) => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const daysToNextMonday = ((8 - d.getDay()) % 7) || 7;
  d.setDate(d.getDate() + daysToNextMonday + 3); // segunda seguinte + 3 = quinta
  return localDateKey(d);
};

export interface CloseDayInput {
  mode: 'route' | 'package';
  routeValue?: number; // valor da rota (mode = route)
  perPackage?: number; // valor por pacote entregue (mode = package)
  fuelToday: number;
  otherToday: number;
  km?: number;
}

export interface CloseDaySummary {
  gross: number;
  costs: number;
  net: number;
  perPackage: number; // bruto por pacote entregue
  perHour: number; // bruto por hora na rua
  perKm?: number; // bruto por km
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const closeDaySummary = (stats: RouteStats, input: CloseDayInput): CloseDaySummary => {
  const gross = round2(input.mode === 'route' ? Math.max(0, input.routeValue || 0) : Math.max(0, input.perPackage || 0) * stats.deliveredPackages);
  const costs = round2(Math.max(0, input.fuelToday) + Math.max(0, input.otherToday));
  const hours = stats.minutesOnStreet / 60;
  return {
    gross,
    costs,
    net: round2(gross - costs),
    perPackage: stats.deliveredPackages > 0 ? round2(gross / stats.deliveredPackages) : 0,
    perHour: hours >= 0.25 ? round2(gross / hours) : 0,
    ...(input.km && input.km > 0 ? { perKm: round2(gross / input.km) } : {}),
  };
};

export const routeDescription = (stats: RouteStats, km?: number) => {
  const parts = [
    `Rota porta a porta: ${stats.deliveredStops} de ${stats.totalStops} paradas`,
    `${stats.deliveredPackages} pacotes entregues`,
  ];
  if (stats.returnPackages > 0) parts.push(`${stats.returnPackages} para devolver`);
  parts.push(`${formatDuration(stats.minutesOnStreet)} na rua`);
  if (km && km > 0) parts.push(`${km} km`);
  return parts.join(' · ');
};

// ---------- Guardar no celular ----------

const storageKey = (userId: string) => `cf_delivery_route_${userId}`;

export const loadRoute = (userId: string): DeliveryRoute | null => {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const r = JSON.parse(raw);
    if (!r || !Array.isArray(r.stops) || typeof r.startedAt !== 'string') return null;
    return r as DeliveryRoute;
  } catch {
    return null;
  }
};

export const saveRoute = (userId: string, route: DeliveryRoute | null) => {
  try {
    if (route) localStorage.setItem(storageKey(userId), JSON.stringify(route));
    else localStorage.removeItem(storageKey(userId));
  } catch {
    /* sem armazenamento: segue só na memória */
  }
};

// Esconder o cartão do Início para quem não faz entregas.
const hideKey = (userId: string) => `cf_delivery_card_hidden_${userId}`;
export const isEntryCardHidden = (userId: string) => {
  try { return localStorage.getItem(hideKey(userId)) === '1'; } catch { return false; }
};
export const setEntryCardHidden = (userId: string, hidden: boolean) => {
  try { if (hidden) localStorage.setItem(hideKey(userId), '1'); else localStorage.removeItem(hideKey(userId)); } catch { /* ok */ }
};

// ---------- Cliente avisado e comprovante ----------

export interface RouteSettings {
  askPhoto: boolean; // abre a câmera depois do "Entregue"
  askReceiver: boolean; // pergunta quem recebeu
  arrivingTemplate: string; // mensagem do "Estou chegando"
  autopilot: boolean; // depois de resolver uma parada, abre o Waze na próxima sozinho
  autopilotDelay: 0 | 5 | 10; // segundos para dar tempo de cancelar
}

export const DEFAULT_ARRIVING_TEMPLATE = 'Olá, {nome}! Aqui é o entregador da {plataforma}. Estou chegando com o seu pacote na {endereço}, {tempo}.';
export const DEFAULT_ROUTE_SETTINGS: RouteSettings = { askPhoto: true, askReceiver: true, arrivingTemplate: DEFAULT_ARRIVING_TEMPLATE, autopilot: false, autopilotDelay: 5 };

export const loadRouteSettings = (userId: string): RouteSettings => {
  try {
    const raw = localStorage.getItem(`cf_route_settings_${userId}`);
    return raw ? { ...DEFAULT_ROUTE_SETTINGS, ...JSON.parse(raw) } : DEFAULT_ROUTE_SETTINGS;
  } catch { return DEFAULT_ROUTE_SETTINGS; }
};
export const saveRouteSettings = (userId: string, s: RouteSettings) => {
  try { localStorage.setItem(`cf_route_settings_${userId}`, JSON.stringify(s)); } catch { /* ok */ }
};

// Para quem vai o "Estou chegando": a parada ou, no mesmo prédio, a próxima entrega com telefone.
export const stopContact = (s: RouteStop): { phone?: string; name?: string; label?: string } => {
  if (s.units?.length) {
    const u = s.units.find(x => !x.delivered && x.phone) || s.units.find(x => x.phone);
    if (u) return { phone: u.phone, name: s.contactName, label: u.label };
  }
  return { phone: s.phone, name: s.contactName };
};

export const setStopContact = (route: DeliveryRoute, stopId: string, phone: string | undefined, name: string | undefined): DeliveryRoute => ({
  ...route,
  stops: route.stops.map(s => (s.id === stopId ? { ...s, phone: phone || undefined, contactName: name?.trim() || undefined } : s)),
});

export const setProof = (route: DeliveryRoute, stopId: string, proof: DeliveryProof | undefined): DeliveryRoute => ({
  ...route,
  stops: route.stops.map(s => (s.id === stopId ? { ...s, proof } : s)),
});

export const arrivingMessage = (
  template: string,
  v: { name?: string; client: string; address: string; minutes?: number | null },
) => {
  let t = template || DEFAULT_ARRIVING_TEMPLATE;
  const name = v.name?.trim().split(/\s+/)[0];
  if (!name) t = t.replace(/,?\s*\{nome\}/g, '');
  const tempo = v.minutes && v.minutes > 0 ? `em uns ${Math.max(2, Math.round(v.minutes))} minutos` : 'em instantes';
  return t
    .replace(/\{nome\}/g, name || '')
    .replace(/\{plataforma\}/g, v.client)
    .replace(/\{endere[çc]o\}/g, v.address)
    .replace(/\{tempo\}/g, tempo)
    .replace(/\{minutos\}/g, String(Math.max(2, Math.round(v.minutes || 5))))
    .replace(/\s+([!,.])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
};

export const whatsappUrl = (phone: string | undefined, text: string) =>
  `https://wa.me/${phone ? `55${phone}` : ''}?text=${encodeURIComponent(text)}`;

export const receivedText = (p?: DeliveryProof) => {
  if (!p?.receivedBy && !p?.receiverName) return '';
  const who = p.receivedBy ? RECEIVED_BY_LABEL[p.receivedBy] : '';
  if (p.receivedBy === 'left') return p.receiverName ? `Deixado no local (${p.receiverName})` : 'Deixado no local';
  if (p.receivedBy === 'self') return p.receiverName ? `Recebido por ${p.receiverName}` : 'Recebido pela própria pessoa';
  if (p.receiverName) return `Recebido por ${p.receiverName}${who ? ` (${who.toLowerCase()})` : ''}`;
  return `Recebido pelo ${who.toLowerCase()}`;
};

export const proofMessage = (s: RouteStop, client: string, name?: string) => {
  const at = s.proof?.at || s.doneAt;
  const hora = at ? new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  const first = name?.trim().split(/\s+/)[0];
  const rec = receivedText(s.proof);
  return `Olá${first ? `, ${first}` : ''}! Seu pacote da ${client} foi entregue${hora ? ` às ${hora}` : ''} na ${s.address}.${rec ? ` ${rec}.` : ''}`;
};

// Piloto automático: alguma parada foi resolvida agora? (entregue, não entregue ou "ninguém em casa")
// Compara a "assinatura" de antes com a de agora. Desfazer não conta.
export const stopsSignature = (route: DeliveryRoute | null) =>
  Object.fromEntries((route?.stops || []).map(s => [s.id, `${s.status}:${s.attempts}`]));

export const resolvedSince = (before: Record<string, string>, route: DeliveryRoute | null) => {
  for (const s of route?.stops || []) {
    const prev = before[s.id];
    if (!prev) continue;
    const [st, att] = prev.split(':');
    if (st === 'pending' && s.status !== 'pending') return s.id;
    if (s.attempts > Number(att)) return s.id;
  }
  return null;
};
