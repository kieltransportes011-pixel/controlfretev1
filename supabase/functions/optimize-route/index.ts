import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  MAX_OPTIMIZATIONS_PER_DAY,
  FIELD_MASK,
  buildRequestBody,
  chunkStops,
  parseRouteResponse,
  startOfSaoPauloDay,
  validateStops,
  type LatLng,
  type StopIn,
} from '../_shared/routeOptimizer.ts';

// Ordena as paradas da "Minha rota de hoje". Só para quem tem o PRO Entregas
// (profiles.rotas_until no futuro), no máximo 3 vezes por dia e 75 paradas.
// A chave do Google fica aqui no servidor (mesma GOOGLE_MAPS_API_KEY do
// calculate-route-distance) e nunca vai para o app.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: 'Não autenticado.' }, 401);

    const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, secretKeys['controlfrete_1_0'] ?? '');

    // 1. Tem o PRO Entregas?
    const { data: profile } = await admin
      .from('profiles')
      .select('rotas_until, premium_until, is_premium, plano')
      .eq('id', user.id)
      .maybeSingle();
    const now = Date.now();
    const proOk = !!profile && (profile.is_premium || profile.plano === 'pro')
      && (!profile.premium_until || new Date(profile.premium_until).getTime() > now);
    const routesOk = proOk && !!profile?.rotas_until && new Date(profile.rotas_until).getTime() > now;
    if (!routesOk) return json({ error: 'Ordenar a rota é do PRO Entregas.', code: 'NEEDS_ROUTES_PLAN' }, 403);

    // 2. Limite do dia (horário de São Paulo)
    const { count } = await admin
      .from('route_optimizations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', startOfSaoPauloDay().toISOString());
    const usedToday = count ?? 0;
    if (usedToday >= MAX_OPTIMIZATIONS_PER_DAY) {
      return json({ error: `Você já ordenou a rota ${MAX_OPTIMIZATIONS_PER_DAY} vezes hoje. Amanhã libera de novo.`, code: 'DAILY_LIMIT', remainingToday: 0 }, 429);
    }

    // 3. Paradas
    const body = await req.json().catch(() => ({}));
    const stops = validateStops(body?.stops);
    const gps: LatLng | null = body?.origin && typeof body.origin.lat === 'number' && typeof body.origin.lng === 'number'
      ? { lat: body.origin.lat, lng: body.origin.lng }
      : null;

    const apiKey = Deno.env.get('GOOGLE_MAPS_API_KEY');
    if (!apiKey) throw new Error('GOOGLE_MAPS_API_KEY não configurado.');

    // Sem GPS: a primeira parada da lista é o ponto de partida (fica em 1º).
    const fixedFirst: StopIn | null = gps ? null : stops[0];
    const toOrder = gps ? stops : stops.slice(1);

    const orderedIds: string[] = fixedFirst ? [fixedFirst.id] : [];
    const coords: Record<string, LatLng> = {};
    const legs: Record<string, { s: number; m: number }> = {};
    let meters = 0;
    let requests = 0;
    let origin: StopIn | LatLng = gps ?? fixedFirst!;

    for (const chunk of chunkStops(toOrder)) {
      const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': apiKey, 'X-Goog-FieldMask': FIELD_MASK },
        body: JSON.stringify(buildRequestBody(origin, chunk)),
      });
      requests++;
      const data = await res.json();
      if (!res.ok) {
        console.error('Routes API error:', data);
        throw new Error(data?.error?.message ?? 'O Google não conseguiu ordenar essas paradas.');
      }
      const parsed = parseRouteResponse(chunk, data);
      parsed.ordered.forEach(s => orderedIds.push(s.id));
      Object.assign(coords, parsed.coords);
      Object.assign(legs, parsed.legs);
      // Sem GPS, a 1ª parada é o ponto de partida: as coordenadas dela vêm do início da 1ª perna.
      if (fixedFirst && requests === 1) {
        if (parsed.start && !coords[fixedFirst.id]) coords[fixedFirst.id] = parsed.start;
        legs[fixedFirst.id] = { s: 0, m: 0 };
      }
      meters += parsed.meters;
      const last = parsed.ordered[parsed.ordered.length - 1];
      origin = coords[last.id] ? { ...last, ...coords[last.id] } : last;
    }

    // 4. Registra (conta no limite do dia e permite acompanhar o custo no painel)
    const { error: logError } = await admin.from('route_optimizations').insert({
      user_id: user.id,
      stops_count: stops.length,
      requests_count: requests,
    });
    if (logError) console.error('Erro ao registrar ordenação:', logError);

    return json({
      order: orderedIds,
      coords,
      legs,
      distanceKm: Math.round(meters / 100) / 10,
      requests,
      remainingToday: Math.max(0, MAX_OPTIMIZATIONS_PER_DAY - usedToday - 1),
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : String(error) }, 400);
  }
});
