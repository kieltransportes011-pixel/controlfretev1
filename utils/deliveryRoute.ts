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
}

export interface DeliveryRoute {
  id: string;
  date: string; // YYYY-MM-DD (dia em que começou, horário do celular)
  client: string; // quem paga a rota (Shopee, Mercado Livre...)
  startedAt: string; // ISO
  stops: RouteStop[];
  optimizedAt?: string; // última vez que a rota foi ordenada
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

export interface ParsedStop { address: string; packages: number; note?: string }

const PKG_RE = /(\d{1,3})\s*(?:pcts?|pct\.?|pacotes?|pacs?|volumes?|vols?\.?|caixas?|cx)\b\.?/i;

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

    let packages = 1;
    let note: string | undefined;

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
      const complement = rest.filter(p => /^(apto?|apartamento|bl(oco)?|casa|loja|sala|fundos|cj|conjunto)\b/i.test(p));
      const notes = rest.filter(p => !complement.includes(p));
      line = [parts[0], ...complement].join(' – ');
      if (notes.length) note = notes.join(' · ');
    }
    if (!note) {
      const parenNote = line.match(/\(([^)]+)\)/);
      if (parenNote) { note = parenNote[1].trim(); line = line.replace(parenNote[0], ' '); }
    }

    const address = line.replace(/\s{2,}/g, ' ').replace(/[\s,;–-]+$/, '').trim();
    if (!address) continue;
    out.push({ address, packages: Math.max(1, Math.min(packages, 999)), ...(note ? { note } : {}) });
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
  status: 'pending',
  attempts: 0,
});

export const stopLimitFor = (hasRoutesPlan: boolean) => (hasRoutesPlan ? MAX_ROUTE_STOPS : FREE_ROUTE_STOP_LIMIT);

// Adiciona respeitando o limite do plano. Devolve quantas ficaram de fora.
export const addStops = (route: DeliveryRoute, items: ParsedStop[], limit: number) => {
  const room = Math.max(0, limit - route.stops.length);
  const accepted = items.slice(0, room).map(makeStop);
  return { route: { ...route, stops: [...route.stops, ...accepted] }, added: accepted.length, skipped: items.length - accepted.length };
};

export const removeStop = (route: DeliveryRoute, id: string): DeliveryRoute => ({ ...route, stops: route.stops.filter(s => s.id !== id) });

export const nextStop = (route: DeliveryRoute) => route.stops.find(s => s.status === 'pending');

export const markDelivered = (route: DeliveryRoute, id: string, now: Date = new Date()): DeliveryRoute => ({
  ...route,
  stops: route.stops.map(s => (s.id === id ? { ...s, status: 'delivered' as const, doneAt: now.toISOString(), failReason: undefined } : s)),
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
  stops: route.stops.map(s => (s.id === id ? { ...s, status: 'pending' as const, failReason: undefined, failNote: undefined, doneAt: undefined } : s)),
});

// Aplica a ordem que veio do servidor: as paradas pendentes na ordem nova,
// as já resolvidas ficam onde estavam (no começo da lista).
export const applyOrder = (route: DeliveryRoute, orderedIds: string[], coords: Record<string, { lat: number; lng: number }> = {}, now: Date = new Date()): DeliveryRoute => {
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
  const withCoords = ordered.map(s => (coords[s.id] ? { ...s, lat: coords[s.id].lat, lng: coords[s.id].lng } : s));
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
    deliveredPackages: delivered.reduce((a, x) => a + x.packages, 0),
    returnPackages: failed.reduce((a, x) => a + x.packages, 0) + pending.reduce((a, x) => a + x.packages, 0),
    retryStops: pending.filter(x => x.attempts > 0).length,
    minutesOnStreet: Math.max(0, Math.round((now.getTime() - new Date(route.startedAt).getTime()) / 60000)),
  };
};

export const formatDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h${String(m).padStart(2, '0')}` : `${m} min`;
};

// ---------- Navegação ----------

export const navigationUrl = (stop: Pick<RouteStop, 'address' | 'lat' | 'lng'>, app: 'waze' | 'google') => {
  const hasCoords = typeof stop.lat === 'number' && typeof stop.lng === 'number';
  if (app === 'waze') {
    return hasCoords
      ? `https://waze.com/ul?ll=${stop.lat},${stop.lng}&navigate=yes`
      : `https://waze.com/ul?q=${encodeURIComponent(stop.address)}&navigate=yes`;
  }
  const dest = hasCoords ? `${stop.lat},${stop.lng}` : stop.address;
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
