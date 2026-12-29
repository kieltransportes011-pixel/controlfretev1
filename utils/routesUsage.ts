// Consumo do Google com o "Ordenar" do PRO Rotas (quadro do painel de administrador).
// Cada pedido ao Google no nível "Pro" do Routes API: 5.000 grátis por mês e
// depois US$ 10 a cada 1.000 (preço conferido em 29/12/2026).
export const GOOGLE_FREE_REQUESTS = 5000;
export const GOOGLE_USD_PER_1000 = 10;

export interface OptimizationRow { user_id: string; created_at: string; stops_count: number; requests_count: number }

// Início do mês em São Paulo (UTC-3), em ISO.
export const monthStartSaoPaulo = (now: Date = new Date(), monthsBack = 0) => {
  const sp = new Date(now.getTime() - 3 * 3600000);
  return new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth() - monthsBack, 1, 3, 0, 0));
};

export const summarizeUsage = (rows: OptimizationRow[], now: Date = new Date()) => {
  const requests = rows.reduce((s, r) => s + (r.requests_count || 0), 0);
  const stops = rows.reduce((s, r) => s + (r.stops_count || 0), 0);
  const byUser = new Map<string, { count: number; requests: number }>();
  rows.forEach(r => {
    const u = byUser.get(r.user_id) ?? { count: 0, requests: 0 };
    u.count++; u.requests += r.requests_count || 0;
    byUser.set(r.user_id, u);
  });
  const freeLeft = Math.max(0, GOOGLE_FREE_REQUESTS - requests);
  const costUsd = Math.max(0, requests - GOOGLE_FREE_REQUESTS) * GOOGLE_USD_PER_1000 / 1000;
  // Projeção para o mês inteiro, pelo ritmo até hoje (horário de São Paulo).
  const start = monthStartSaoPaulo(now);
  const sp = new Date(now.getTime() - 3 * 3600000);
  const daysInMonth = new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth() + 1, 0)).getUTCDate();
  const elapsedDays = Math.max(1, (now.getTime() - start.getTime()) / 86400000);
  const projectedRequests = Math.round(requests / elapsedDays * daysInMonth);
  const projectedCostUsd = Math.max(0, projectedRequests - GOOGLE_FREE_REQUESTS) * GOOGLE_USD_PER_1000 / 1000;
  const topUsers = [...byUser.entries()]
    .map(([user_id, v]) => ({ user_id, ...v }))
    .sort((a, b) => b.requests - a.requests || b.count - a.count);
  return { optimizations: rows.length, requests, stops, users: byUser.size, freeLeft, costUsd, projectedRequests, projectedCostUsd, topUsers };
};
