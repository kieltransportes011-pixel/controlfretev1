// Ganhos da semana das rotas porta a porta.
// Sem nada novo no banco: lê os fretes que o "Fechar o dia" já grava
// (descrição "Rota porta a porta: 41 de 44 paradas · 58 pacotes entregues · ...").

export interface RouteFreightLike {
  date: string;
  client: string;
  totalValue: number;
  description?: string;
  distance_km?: number;
}
export interface ExpenseLike { date: string; value: number; category?: string }

export interface RouteDayInfo {
  deliveredStops: number;
  totalStops: number;
  packages: number;
  returns: number;
  minutes: number;
  km?: number;
}

const DESC_RE = /^Rota porta a porta:\s*(\d+)\s+de\s+(\d+)\s+paradas/i;

export const parseRouteDescription = (desc?: string): RouteDayInfo | null => {
  if (!desc) return null;
  const head = desc.match(DESC_RE);
  if (!head) return null;
  const pk = desc.match(/(\d+)\s+pacotes?\s+entregues?/i);
  const ret = desc.match(/(\d+)\s+para devolver/i);
  let minutes = 0;
  const hm = desc.match(/(\d+)h(\d{2})\s+na rua/i);
  const mm = desc.match(/(\d+)\s*min\s+na rua/i);
  if (hm) minutes = Number(hm[1]) * 60 + Number(hm[2]);
  else if (mm) minutes = Number(mm[1]);
  const km = desc.match(/·\s*([\d.,]+)\s*km\b/i);
  return {
    deliveredStops: Number(head[1]),
    totalStops: Number(head[2]),
    packages: pk ? Number(pk[1]) : 0,
    returns: ret ? Number(ret[1]) : 0,
    minutes,
    ...(km ? { km: Number(km[1].replace(',', '.')) || undefined } : {}),
  };
};

// ---------- datas (sempre "YYYY-MM-DD", sem fuso) ----------
const toDate = (key: string) => { const [y, m, d] = key.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d, 12); };
const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (key: string, n: number) => { const d = toDate(key); d.setDate(d.getDate() + n); return toKey(d); };
// Semana de segunda a domingo
export const weekStart = (key: string) => { const d = toDate(key); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return toKey(d); };

export interface RouteDay extends RouteDayInfo {
  date: string;
  gross: number;
  routes: number;
  clients: string[];
}

export interface RouteWeek {
  start: string;
  end: string;
  days: RouteDay[]; // 7 dias, segunda a domingo (dias sem rota vêm zerados)
  workedDays: number;
  gross: number;
  packages: number;
  stops: number;
  returns: number;
  minutes: number;
  km: number;
  costs: number; // abastecimento + pedágio da semana
  net: number;
  perPackage: number | null;
  perHour: number | null;
  perKm: number | null;
  clients: string[];
}

export const isRouteFreight = (f: RouteFreightLike) => !!parseRouteDescription(f.description);

export const routeWeek = (freights: RouteFreightLike[], expenses: ExpenseLike[], start: string): RouteWeek => {
  const s = weekStart(start);
  const end = addDays(s, 6);
  const days: RouteDay[] = Array.from({ length: 7 }, (_, i) => ({ date: addDays(s, i), gross: 0, routes: 0, clients: [], deliveredStops: 0, totalStops: 0, packages: 0, returns: 0, minutes: 0 }));
  let kmGross = 0; // por km: só conta o valor das rotas que têm km
  for (const f of freights) {
    const date = (f.date || '').slice(0, 10);
    if (date < s || date > end) continue;
    const info = parseRouteDescription(f.description);
    if (!info) continue;
    const d = days.find(x => x.date === date)!;
    d.routes += 1;
    d.gross += Number(f.totalValue) || 0;
    d.deliveredStops += info.deliveredStops;
    d.totalStops += info.totalStops;
    d.packages += info.packages;
    d.returns += info.returns;
    d.minutes += info.minutes;
    const km = Number(f.distance_km) || info.km || 0;
    if (km) { d.km = (d.km || 0) + km; kmGross += Number(f.totalValue) || 0; }
    if (f.client && !d.clients.includes(f.client)) d.clients.push(f.client);
  }
  const worked = days.filter(d => d.routes > 0);
  const sum = (k: 'gross' | 'packages' | 'deliveredStops' | 'returns' | 'minutes') => worked.reduce((a, d) => a + d[k], 0);
  const gross = Math.round(sum('gross') * 100) / 100;
  const packages = sum('packages');
  const minutes = sum('minutes');
  const km = Math.round(worked.reduce((a, d) => a + (d.km || 0), 0) * 10) / 10;
  const costs = Math.round(expenses
    .filter(e => e.date && e.date.slice(0, 10) >= s && e.date.slice(0, 10) <= end && (e.category === 'FUEL' || e.category === 'TOLL'))
    .reduce((a, e) => a + (Number(e.value) || 0), 0) * 100) / 100;
  return {
    start: s,
    end,
    days,
    workedDays: worked.length,
    gross,
    packages,
    stops: sum('deliveredStops'),
    returns: sum('returns'),
    minutes,
    km,
    costs,
    net: Math.round((gross - costs) * 100) / 100,
    perPackage: packages > 0 ? Math.round((gross / packages) * 100) / 100 : null,
    perHour: minutes > 0 ? Math.round((gross / (minutes / 60)) * 100) / 100 : null,
    perKm: km > 0 ? Math.round((kmGross / km) * 100) / 100 : null,
    clients: Array.from(new Set(worked.flatMap(d => d.clients))),
  };
};

// Semana mais recente com rota (para abrir já nela); senão, a semana de hoje.
export const latestRouteWeek = (freights: RouteFreightLike[], today: string) => {
  const dates = freights.filter(isRouteFreight).map(f => f.date.slice(0, 10)).filter(d => d <= today).sort();
  return weekStart(dates.length ? dates[dates.length - 1] : today);
};

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const weekLabel = (start: string) => {
  const a = toDate(start); const b = toDate(addDays(start, 6));
  if (a.getMonth() === b.getMonth()) return `${a.getDate()} a ${b.getDate()} de ${MONTHS[b.getMonth()]}`;
  return `${a.getDate()} de ${MONTHS[a.getMonth()]} a ${b.getDate()} de ${MONTHS[b.getMonth()]}`;
};
export const WEEKDAY_SHORT = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
export const dayNumber = (key: string) => key.slice(8, 10);
