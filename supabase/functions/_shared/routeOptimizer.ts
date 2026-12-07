// Ordenar as paradas da "Minha rota de hoje" (PRO Entregas).
//
// Usa o Routes API do Google (computeRoutes com optimizeWaypointOrder), que
// cobra UMA consulta por pedido no nível "Pro" (US$ 10 a cada 1.000, com 5.000
// grátis por mês). Cada pedido aceita até 25 paradas intermediárias; rotas
// maiores são ordenadas em blocos de 25, na ordem da lista.
//
// Cada bloco é tratado como "ida e volta" (sai do ponto atual e volta a ele):
// assim o Google escolhe a melhor sequência sem precisarmos adivinhar qual é
// a última parada. A volta final é ignorada.
//
// Lógica pura aqui (sem rede) para poder ser testada; a chamada ao Google
// fica em optimize-route/index.ts.

export const MAX_ROUTE_STOPS = 75;
export const MAX_OPTIMIZATIONS_PER_DAY = 3;
export const MAX_WAYPOINTS_PER_REQUEST = 25;

export interface StopIn { id: string; address: string; lat?: number; lng?: number }
export interface LatLng { lat: number; lng: number }

export const chunkStops = <T>(stops: T[], size: number = MAX_WAYPOINTS_PER_REQUEST): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < stops.length; i += size) out.push(stops.slice(i, i + size));
  return out;
};

const waypoint = (s: { address: string; lat?: number; lng?: number }) =>
  typeof s.lat === 'number' && typeof s.lng === 'number'
    ? { location: { latLng: { latitude: s.lat, longitude: s.lng } } }
    : { address: s.address };

// Corpo do pedido ao Google para um bloco.
// origin: onde o entregador está (GPS) ou a parada de onde o bloco começa.
export const buildRequestBody = (origin: StopIn | LatLng, chunk: StopIn[]) => {
  const o = 'address' in origin ? waypoint(origin) : { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } };
  return {
    origin: o,
    destination: o,
    intermediates: chunk.map(waypoint),
    travelMode: 'DRIVE',
    optimizeWaypointOrder: true,
    languageCode: 'pt-BR',
    regionCode: 'BR',
  };
};

// Só os campos necessários (não muda o nível de preço).
// legs.duration e legs.startLocation entram no mesmo pedido (horário previsto e mapa), sem custo a mais.
export const FIELD_MASK = 'routes.optimizedIntermediateWaypointIndex,routes.distanceMeters,routes.duration,routes.legs.startLocation,routes.legs.endLocation,routes.legs.distanceMeters,routes.legs.duration';

// "123s" -> 123
const seconds = (d: unknown) => {
  const n = typeof d === 'string' ? parseFloat(d) : Number(d);
  return Number.isFinite(n) ? Math.round(n) : 0;
};

// Lê a resposta do Google: ordem das paradas do bloco, coordenadas e a parte
// "útil" da distância/tempo (sem a última perna, que é a volta à origem).
export const parseRouteResponse = (chunk: StopIn[], data: any) => {
  const route = data?.routes?.[0];
  if (!route) throw new Error('O Google não devolveu uma rota para essas paradas.');
  const idx: number[] = Array.isArray(route.optimizedIntermediateWaypointIndex) && route.optimizedIntermediateWaypointIndex.length === chunk.length
    ? route.optimizedIntermediateWaypointIndex
    : chunk.map((_, i) => i); // 1 parada só: o Google não devolve a lista
  const ordered = idx.map(i => chunk[i]);
  const legs: any[] = Array.isArray(route.legs) ? route.legs : [];
  const coords: Record<string, LatLng> = {};
  ordered.forEach((s, i) => {
    const ll = legs[i]?.endLocation?.latLng;
    if (ll && typeof ll.latitude === 'number' && typeof ll.longitude === 'number') coords[s.id] = { lat: ll.latitude, lng: ll.longitude };
  });
  // Tempo e distância de carro até cada parada (para o horário previsto)
  const legsById: Record<string, { s: number; m: number }> = {};
  ordered.forEach((st, i) => {
    if (legs[i]) legsById[st.id] = { s: seconds(legs[i].duration), m: Math.round(Number(legs[i].distanceMeters) || 0) };
  });
  const sl = legs[0]?.startLocation?.latLng;
  const start: LatLng | null = sl && typeof sl.latitude === 'number' && typeof sl.longitude === 'number' ? { lat: sl.latitude, lng: sl.longitude } : null;
  // Distância sem a volta (última perna)
  const legMeters = legs.map(l => Number(l?.distanceMeters) || 0);
  const backMeters = legMeters.length === ordered.length + 1 ? legMeters[legMeters.length - 1] : 0;
  const meters = Math.max(0, (Number(route.distanceMeters) || 0) - backMeters);
  return { ordered, coords, meters, legs: legsById, start };
};

// Início do dia em São Paulo (para contar o limite de 3 por dia).
export const startOfSaoPauloDay = (now: Date = new Date()) => {
  const sp = new Date(now.getTime() - 3 * 3600000); // UTC-3 (sem horário de verão)
  return new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate(), 3, 0, 0));
};

export const validateStops = (stops: unknown): StopIn[] => {
  if (!Array.isArray(stops) || stops.length === 0) throw new Error('Nenhuma parada para ordenar.');
  if (stops.length > MAX_ROUTE_STOPS) throw new Error(`A rota pode ter no máximo ${MAX_ROUTE_STOPS} paradas.`);
  return stops.map((s: any) => {
    const address = String(s?.address ?? '').trim().slice(0, 300);
    const id = String(s?.id ?? '').slice(0, 64);
    if (!id || !address) throw new Error('Parada sem endereço.');
    const out: StopIn = { id, address };
    if (typeof s.lat === 'number' && typeof s.lng === 'number' && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180) { out.lat = s.lat; out.lng = s.lng; }
    return out;
  });
};
