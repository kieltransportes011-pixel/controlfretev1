// Testes da "Minha rota de hoje" e do PRO Rotas.
// Rodar: node --experimental-strip-types --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../utils/deliveryRoute.ts';
import * as P from '../utils/routesPlan.ts';
import * as S from '../supabase/functions/_shared/pricing.ts';
import * as O from '../supabase/functions/_shared/routeOptimizer.ts';
import * as W from '../utils/routeWeek.ts';

// ---------- Colar lista ----------
test('colar lista: pacotes, observação, complemento, WhatsApp e numeração', () => {
  const list = R.parsePastedStops([
    'Rua Tiradentes, 402 apto 32 - 3 pct',
    'Rua XV de Novembro, 980',
    'Rua Santos Dumont, 77 (2 pacotes)',
    'Av. Independência 2210 - bloco B',
    'Rua Bento Gonçalves 300 - deixar no bar ao lado',
    '[03/12 10:15] João: Travessa das Flores, 12',
    '03/12/2026 10:16 - Maria: Rua A, 5 - 4 volumes',
    '1) Rua Marechal Deodoro, 15',
    '2. Rua Sete de Setembro, 55 (portão azul)',
    '',
    '123',
    '👍',
  ].join('\n'));
  assert.equal(list.length, 9);
  assert.deepEqual(list[0], { address: 'Rua Tiradentes, 402 apto 32', packages: 3 });
  assert.deepEqual(list[1], { address: 'Rua XV de Novembro, 980', packages: 1 });
  assert.deepEqual(list[2], { address: 'Rua Santos Dumont, 77', packages: 2 });
  assert.deepEqual(list[3], { address: 'Av. Independência 2210 – bloco B', packages: 1 });
  assert.deepEqual(list[4], { address: 'Rua Bento Gonçalves 300', packages: 1, note: 'deixar no bar ao lado' });
  assert.equal(list[5].address, 'Travessa das Flores, 12');
  assert.deepEqual(list[6], { address: 'Rua A, 5', packages: 4 });
  assert.equal(list[7].address, 'Rua Marechal Deodoro, 15');
  assert.deepEqual(list[8], { address: 'Rua Sete de Setembro, 55', packages: 1, note: 'portão azul' });
});

test('colar lista: número da casa não vira pacote', () => {
  const [a] = R.parsePastedStops('Rua das Palmeiras 120');
  assert.deepEqual(a, { address: 'Rua das Palmeiras 120', packages: 1 });
});

// ---------- Rota ----------
const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ address: `Rua ${i + 1}, ${i + 10}`, packages: (i % 3) + 1 }));

test('limite de paradas: 10 sem o plano, 75 com o plano', () => {
  let r = R.newRoute('Shopee');
  const a = R.addStops(r, mk(14), R.stopLimitFor(false));
  assert.equal(a.added, 10); assert.equal(a.skipped, 4);
  const b = R.addStops(r, mk(80), R.stopLimitFor(true));
  assert.equal(b.added, 75); assert.equal(b.skipped, 5);
});

test('entregue, ninguém em casa (vai pro fim), devolver, desfazer', () => {
  let r = R.addStops(R.newRoute('Shopee', new Date('2026-12-03T09:00:00')), mk(4), 75).route;
  const [s1, s2, s3, s4] = r.stops;
  r = R.markDelivered(r, s1.id, new Date('2026-12-03T09:30:00'));
  assert.equal(R.nextStop(r)!.id, s2.id);
  r = R.markFailed(r, s2.id, 'not_home');
  assert.equal(r.stops[r.stops.length - 1].id, s2.id, 'ninguém em casa vai para o fim');
  assert.equal(R.nextStop(r)!.id, s3.id);
  r = R.markFailed(r, s3.id, 'not_found');
  assert.equal(r.stops.find(s => s.id === s3.id)!.status, 'failed');
  const st = R.routeStats(r, new Date('2026-12-03T11:00:00'));
  assert.equal(st.deliveredStops, 1);
  assert.equal(st.failedStops, 1);
  assert.equal(st.pendingStops, 2);
  assert.equal(st.retryStops, 1);
  assert.equal(st.minutesOnStreet, 120);
  assert.equal(st.deliveredPackages, s1.packages);
  r = R.undoStop(r, s3.id);
  assert.equal(r.stops.find(s => s.id === s3.id)!.status, 'pending');
  assert.equal(s4.status, 'pending');
});

test('aplicar ordem do servidor mantém as resolvidas e guarda coordenadas', () => {
  let r = R.addStops(R.newRoute(), mk(4), 75).route;
  const ids = r.stops.map(s => s.id);
  r = R.markDelivered(r, ids[0]);
  r = R.applyOrder(r, [ids[3], ids[1]], { [ids[3]]: { lat: -23.5, lng: -46.6 } });
  assert.deepEqual(r.stops.map(s => s.id), [ids[0], ids[3], ids[1], ids[2]]);
  assert.equal(r.stops[1].lat, -23.5);
  assert.ok(r.optimizedAt);
});

test('fechar o dia: por rota e por pacote, lucro, por hora e por km', () => {
  const stats = { ...R.routeStats(R.newRoute()), deliveredPackages: 112, minutesOnStreet: 425 } as R.RouteStats;
  const a = R.closeDaySummary(stats, { mode: 'route', routeValue: 320, fuelToday: 62, otherToday: 0, km: 48 });
  assert.equal(a.gross, 320); assert.equal(a.net, 258); assert.equal(a.perPackage, 2.86); assert.equal(a.perHour, 45.18); assert.equal(a.perKm, 6.67);
  const b = R.closeDaySummary(stats, { mode: 'package', perPackage: 3.5, fuelToday: 50, otherToday: 8.4 });
  assert.equal(b.gross, 392); assert.equal(b.net, 333.6);
});

test('data de pagamento padrão: quinta da semana seguinte', () => {
  assert.equal(R.defaultPaymentDate(new Date(2026, 11, 2)), '2026-12-10'); // qua 02/12 -> qui 10/12
  assert.equal(R.defaultPaymentDate(new Date(2026, 11, 6)), '2026-12-10'); // dom 06/12 -> qui 10/12
  assert.equal(R.defaultPaymentDate(new Date(2026, 11, 7)), '2026-12-17'); // seg 07/12 -> qui 17/12
});

test('links do Waze e do Google Maps', () => {
  assert.equal(R.navigationUrl({ address: 'Rua A, 1' }, 'waze'), 'https://waze.com/ul?q=Rua%20A%2C%201&navigate=yes');
  assert.equal(R.navigationUrl({ address: 'x', lat: -23.5, lng: -46.6 }, 'waze'), 'https://waze.com/ul?ll=-23.5,-46.6&navigate=yes');
  assert.ok(R.navigationUrl({ address: 'Rua A, 1' }, 'google').startsWith('https://www.google.com/maps/dir/?api=1&destination=Rua%20A%2C%201'));
});

// ---------- Preços e upgrade (tela e servidor batem) ----------
const NOW = new Date('2026-12-03T15:00:00-03:00').getTime();
const inDays = (d: number) => new Date(NOW + d * 86400000).toISOString();

test('upgrade: mensal paga R$ 10, anual paga R$ 12,50 por mês que falta', () => {
  for (const [days, months, price] of [[28, 1, 10], [31, 1, 10], [45, 1, 10], [183, 6, 75], [365, 12, 150], [400, 12, 150]] as const) {
    const t = P.upgradePrice(inDays(days), NOW)!;
    const s = S.getUpgradeItem(inDays(days), NOW)!;
    assert.equal(t.months, months, `${days} dias`); assert.equal(t.price, price, `${days} dias`);
    assert.equal(s.months, months); assert.equal(s.item.unit_price, price);
  }
  assert.equal(P.upgradePrice(inDays(-1), NOW), null);
  assert.equal(S.getUpgradeItem(inDays(-1), NOW), null);
  assert.equal(S.getUpgradeItem(null, NOW)!.item.unit_price, 150); // PRO sem data
});

test('preços do PRO Rotas e PRO comum sem mudança', () => {
  assert.equal(S.getCheckoutItem('entregas_monthly').unit_price, 19.9);
  assert.equal(S.getCheckoutItem('entregas_annual').unit_price, 199.9);
  assert.equal(S.getCheckoutItem('monthly', NOW).unit_price, 9.9);
  assert.equal(S.getCheckoutItem('annual_promo', NOW).unit_price, 49.99);
  assert.equal(P.ROUTES_MONTHLY_PRICE, S.ROUTES_MONTHLY_PRICE);
  assert.equal(P.ROUTES_ANNUAL_PRICE, S.ROUTES_ANNUAL_PRICE);
});

test('pagamento aprovado: o que vai para o perfil', () => {
  const approved = '2026-12-03T18:00:00.000Z';
  // PRO comum: igual a antes
  const pro = S.getApprovedProfileUpdate({ date_approved: approved, metadata: { plan: 'annual', tier: 'pro' } }, null);
  assert.equal(pro.premium_until, '2027-12-03T18:00:00.000Z'); assert.equal(pro.rotas_until, undefined);
  const proOld = S.getApprovedProfileUpdate({ date_approved: approved, metadata: { plan: 'monthly' } }, null); // pagamentos antigos sem tier
  assert.equal(proOld.tier, 'pro'); assert.equal(proOld.premium_until, '2027-01-03T18:00:00.000Z');
  // PRO Rotas mensal, sem PRO antes
  const em = S.getApprovedProfileUpdate({ date_approved: approved, metadata: { plan: 'monthly', tier: 'entregas' } }, null);
  assert.equal(em.premium_until, '2027-01-03T18:00:00.000Z'); assert.equal(em.rotas_until, '2027-01-03T18:00:00.000Z');
  // PRO Rotas mensal comprado por quem tem PRO anual até 2027-06: o PRO não encurta
  const em2 = S.getApprovedProfileUpdate({ date_approved: approved, metadata: { plan: 'monthly', tier: 'entregas' } }, { premium_until: '2027-06-01T00:00:00.000Z' });
  assert.equal(em2.premium_until, '2027-06-01T00:00:00.000Z'); assert.equal(em2.rotas_until, '2027-01-03T18:00:00.000Z');
  // Item do Mercado Pago sem tier no metadata também é reconhecido
  assert.equal(S.getPaidTier({ additional_info: { items: [{ id: 'entregas_annual' }] } }), 'entregas');
  // Upgrade: PRO continua até onde ia, gestor vale até lá. (O gatilho do banco põe +1 ano; o webhook corrige.)
  const up = S.getApprovedProfileUpdate({ date_approved: approved, metadata: { plan: 'upgrade', tier: 'entregas_upgrade', upgrade_until: '2027-05-10T12:00:00.000Z' } }, { premium_until: '2027-05-10T12:00:00.000Z' });
  assert.equal(up.premium_until, '2027-05-10T12:00:00.000Z'); assert.equal(up.rotas_until, '2027-05-10T12:00:00.000Z');
  // Reprocessar o upgrade usa a data gravada no pagamento (não dá +1 ano de PRO)
  assert.equal(S.getPremiumUntil({ date_approved: approved, metadata: { tier: 'entregas_upgrade', upgrade_until: '2027-05-10T12:00:00.000Z' } }).toISOString(), '2027-05-10T12:00:00.000Z');
});

test('quem tem o gestor de rotas', () => {
  assert.equal(P.hasRoutesPlan({ isPremium: true, rotasUntil: inDays(10) }, NOW), true);
  assert.equal(P.hasRoutesPlan({ isPremium: true, rotasUntil: inDays(-1) }, NOW), false);
  assert.equal(P.hasRoutesPlan({ isPremium: false, rotasUntil: inDays(10) }, NOW), false);
  assert.equal(P.hasRoutesPlan({ isPremium: true, rotasUntil: null }, NOW), false);
});

// ---------- Ordenar rota (servidor) ----------
test('ordenar: blocos de 25, pedido ao Google e leitura da resposta', () => {
  const stops = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, address: `Rua ${i}` }));
  const chunks = O.chunkStops(stops);
  assert.deepEqual(chunks.map(c => c.length), [25, 25, 10]);
  const body = O.buildRequestBody({ lat: -23, lng: -46 }, chunks[2]);
  assert.equal(body.optimizeWaypointOrder, true);
  assert.equal(body.intermediates.length, 10);
  assert.deepEqual(body.origin, body.destination);
  assert.ok(!('routingPreference' in body), 'sem trânsito: fica no nível Pro');
  const chunk = stops.slice(0, 3);
  const parsed = O.parseRouteResponse(chunk, { routes: [{ optimizedIntermediateWaypointIndex: [2, 0, 1], distanceMeters: 10000,
    legs: [{ distanceMeters: 3000, endLocation: { latLng: { latitude: 1, longitude: 2 } } }, { distanceMeters: 2000, endLocation: { latLng: { latitude: 3, longitude: 4 } } }, { distanceMeters: 1000 }, { distanceMeters: 4000 }] }] });
  assert.deepEqual(parsed.ordered.map(s => s.id), ['s2', 's0', 's1']);
  assert.deepEqual(parsed.coords.s2, { lat: 1, lng: 2 });
  assert.equal(parsed.meters, 6000, 'sem a volta');
});

test('ordenar: validação e início do dia em São Paulo', () => {
  assert.throws(() => O.validateStops([]), /Nenhuma parada/);
  assert.throws(() => O.validateStops(Array.from({ length: 76 }, (_, i) => ({ id: `${i}`, address: 'x' }))), /75/);
  assert.equal(O.startOfSaoPauloDay(new Date('2026-12-03T02:00:00Z')).toISOString(), '2026-12-02T03:00:00.000Z'); // 23h de SP do dia 02
  assert.equal(O.startOfSaoPauloDay(new Date('2026-12-03T18:00:00Z')).toISOString(), '2026-12-03T03:00:00.000Z');
  assert.equal(O.MAX_OPTIMIZATIONS_PER_DAY, R.MAX_OPTIMIZATIONS_PER_DAY);
  assert.equal(O.MAX_ROUTE_STOPS, R.MAX_ROUTE_STOPS);
});

// ---------- Mapa, carro organizado e mesmo prédio ----------
test('código do pacote na lista (sem confundir com "Brasil")', () => {
  const list = R.parsePastedStops([
    'Rua XV de Novembro, 980 BR2412345678',
    'Av. Brasil, 1840 #47',
    'Rua A, 5 - cód 99 - 2 pct',
    'Rodovia BR-116, km 30',
  ].join('\n'));
  assert.deepEqual(list[0], { address: 'Rua XV de Novembro, 980', packages: 1, codes: ['BR2412345678'] });
  assert.deepEqual(list[1], { address: 'Av. Brasil, 1840', packages: 1, codes: ['47'] });
  assert.equal(list[2].packages, 2);
  assert.deepEqual(list[2].codes, ['99']);
  assert.equal(list[3].codes, undefined);
});

test('mesmo prédio vira uma parada com várias entregas', () => {
  const items = R.parsePastedStops([
    'Rua Augusta, 1500 apto 12 BR40',
    'Rua Tiradentes, 402',
    'Rua Augusta 1500 - apto 34 - 3 pct',
    'rua augusta, 1500 - bloco B - deixar na portaria',
  ].join('\n'));
  const a = R.addStops(R.newRoute(), items, 10);
  assert.equal(a.added, 2);
  assert.equal(a.merged, 2);
  const s = a.route.stops[0];
  assert.equal(s.address, 'Rua Augusta, 1500');
  assert.equal(s.units!.length, 3);
  assert.deepEqual(s.units!.map(u => u.label), ['apto 12', 'apto 34', 'bloco B']);
  assert.equal(s.packages, 5);
  assert.deepEqual(s.codes, ['BR40']);
  // Marca um apto, depois os outros
  let r = R.toggleUnitDelivered(a.route, s.id, s.units![0].id);
  assert.equal(r.stops[0].status, 'pending');
  assert.equal(R.routeStats(r).deliveredPackages, 1);
  r = R.markFailed(r, s.id, 'not_found');
  assert.equal(R.routeStats(r).returnPackages, 4 + 1, 'só os pacotes não entregues voltam (+1 da outra parada)');
  r = R.undoStop(r, s.id);
  r = R.markDelivered(r, s.id);
  assert.ok(r.stops[0].units!.every(u => u.delivered));
  assert.equal(R.routeStats(r).deliveredPackages, 5);
});

test('buscar pacote pelo código ou pela rua, e ordem de carregamento', () => {
  const items = Array.from({ length: 9 }, (_, i) => ({ address: `Rua ${String.fromCharCode(65 + i)}lfa, ${i + 1}`, packages: 1, codes: [`BR${40 + i}`] }));
  let r = R.addStops(R.newRoute(), items, 75).route;
  const plan = R.loadingPlan(r);
  assert.deepEqual(plan.map(g => [g.zone, g.stops.map(x => x.position)]), [['front', [1, 2, 3]], ['middle', [4, 5, 6]], ['back', [7, 8, 9]]]);
  const hit = R.findPackage(r, '47');
  assert.equal(hit.length, 1);
  assert.equal(hit[0].position, 8);
  assert.equal(hit[0].zone, 'back');
  assert.equal(R.findPackage(r, 'Clfa')[0].position, 3);
  assert.equal(R.findPackage(r, '4').length, 0, 'muito curto');
  r = R.markDelivered(r, r.stops[0].id);
  assert.equal(R.loadingPlan(r)[0].stops[0].position, 2, 'entregues saem do plano');
});

test('previsão de horários: com o tempo do Ordenar e só com a média do dia', () => {
  let r = R.addStops(R.newRoute('Shopee', new Date('2026-12-07T09:00:00')), mk(6), 75).route;
  const ids = r.stops.map(s => s.id);
  // Sem ordenar e sem média: não dá para prever
  assert.equal(R.routeEstimate(r, new Date('2026-12-07T09:00:00')).finishAt, null);
  const legs = Object.fromEntries(ids.map(id => [id, { s: 300, m: 2000 }])); // 5 min e 2 km cada
  r = R.applyOrder(r, ids, {}, new Date('2026-12-07T09:00:00'), legs);
  const now = new Date('2026-12-07T09:00:00');
  const e = R.routeEstimate(r, now);
  // 5 min de carro + 3 min parado por entrega
  assert.equal(e.etaById[ids[0]].toISOString(), new Date('2026-12-07T09:05:00').toISOString());
  assert.equal(e.etaById[ids[1]].toISOString(), new Date('2026-12-07T09:13:00').toISOString());
  assert.equal(e.finishAt!.toISOString(), new Date('2026-12-07T09:48:00').toISOString());
  assert.equal(e.remainingKm, 12);
  // Média do dia: 3 entregas em 20 min = 10 min por entrega
  r = R.markDelivered(r, ids[0], new Date('2026-12-07T09:10:00'));
  r = R.markDelivered(r, ids[1], new Date('2026-12-07T09:20:00'));
  r = R.markDelivered(r, ids[2], new Date('2026-12-07T09:30:00'));
  const e2 = R.routeEstimate(r, new Date('2026-12-07T09:30:00'));
  assert.equal(e2.perStopMin, 10);
  // 5 min de carro + 5 min parado (10 de média - 5 de carro)
  assert.equal(e2.finishAt!.toISOString(), new Date('2026-12-07T10:00:00').toISOString());
});

test('ordenar: tempo de carro até cada parada e ponto de partida', () => {
  const chunk = [{ id: 'a', address: 'A' }, { id: 'b', address: 'B' }];
  const data = { routes: [{
    optimizedIntermediateWaypointIndex: [1, 0], distanceMeters: 5000,
    legs: [
      { startLocation: { latLng: { latitude: -23.1, longitude: -46.1 } }, endLocation: { latLng: { latitude: -23.2, longitude: -46.2 } }, distanceMeters: 1000, duration: '180s' },
      { endLocation: { latLng: { latitude: -23.3, longitude: -46.3 } }, distanceMeters: 1500, duration: '240s' },
      { distanceMeters: 2500, duration: '300s' },
    ],
  }] };
  const p = O.parseRouteResponse(chunk, data);
  assert.deepEqual(p.legs, { b: { s: 180, m: 1000 }, a: { s: 240, m: 1500 } });
  assert.deepEqual(p.start, { lat: -23.1, lng: -46.1 });
  assert.equal(p.meters, 2500);
  assert.ok(O.FIELD_MASK.includes('routes.legs.duration'));
});

test('bairro e cidade depois do traço ficam no endereço (não viram observação)', () => {
  const list = R.parsePastedStops([
    'Av. Paulo Faccini, 1200 - Macedo, Guarulhos - SP BR2401',
    'Rua Dom Pedro II, 250 - Centro, Guarulhos - SP - 2 pct',
    'Av. Tiradentes, 1500 apto 12 - Bom Clima, Guarulhos - SP',
    'Av. Tiradentes, 1500 - apto 34 - Bom Clima, Guarulhos - SP - 3 pct',
    'Av. Tiradentes, 1500 - bloco B - deixar na portaria',
    'Rua A, 5 - Portão azul, tocar a campainha',
    'Rua B, 9 - SP, 07000-000',
  ].join('\n'));
  assert.deepEqual(list[0], { address: 'Av. Paulo Faccini, 1200', packages: 1, codes: ['BR2401'], area: 'Macedo, Guarulhos - SP' });
  assert.equal(list[1].area, 'Centro, Guarulhos - SP');
  assert.equal(list[1].packages, 2);
  assert.equal(list[1].note, undefined);
  assert.equal(list[3].address, 'Av. Tiradentes, 1500 – apto 34');
  assert.equal(list[4].note, 'deixar na portaria');
  assert.equal(list[5].note, 'Portão azul, tocar a campainha');
  assert.equal(list[6].area, 'SP, 07000-000');
  const r = R.addStops(R.newRoute(), list, 75).route;
  assert.equal(r.stops.length, 5, 'os 3 da Tiradentes viram 1');
  const t = r.stops[2];
  assert.equal(R.fullAddress(t), 'Av. Tiradentes, 1500, Bom Clima, Guarulhos - SP');
  assert.deepEqual(t.units!.map(u => u.label), ['apto 12', 'apto 34', 'bloco B']);
  assert.ok(R.navigationUrl(r.stops[0], 'waze').includes(encodeURIComponent('Guarulhos')));
});

// ---------- Bipar pacote ----------
test('bipar: achar, carregar, entregar, pacote errado e código novo', () => {
  const list = R.parsePastedStops([
    'Rua A, 10 BR2412345601',
    'Rua Augusta, 1500 apto 12 BR40',
    'Rua Augusta, 1500 apto 34 - 2 pct BR41 BR42',
    'Rua B, 20 - 2 pct BR2412345602',
    'Rua C, 30',
  ].join('\n'));
  let r = R.addStops(R.newRoute(), list, 75).route;
  const [a, aug, b, c] = r.stops;
  // Achar (código lido com sujeira e minúsculas)
  assert.equal(R.matchCode(r, ' br-2412345601 ')!.position, 1);
  assert.equal(R.matchCode(r, 'BR41')!.unit!.label, 'apto 34');
  assert.equal(R.matchCode(r, 'XYZ999'), null);
  // Carregar
  assert.deepEqual(R.loadProgress(r), { loaded: 0, total: 7 });
  let l = R.markLoaded(r, 'BR2412345601'); r = l.route;
  assert.equal(R.markLoaded(r, 'br2412345601').already, true);
  r = R.markLoaded(r, 'BR41').route;
  assert.deepEqual(R.loadProgress(r), { loaded: 2, total: 7 });
  assert.equal(R.notLoaded(r).length, 3, 'Augusta (faltam BR40 e BR42), B e C (sem código)');
  // Entregar: pacote de outra parada
  const wrong = R.scanDeliver(r, a.id, 'BR40');
  assert.equal(wrong.kind, 'other_stop');
  // Entregar: parada simples com 1 código
  let d = R.scanDeliver(r, a.id, 'BR2412345601'); r = d.route;
  assert.equal(d.kind, 'delivered');
  assert.equal(R.scanDeliver(r, a.id, 'BR2412345601').kind, 'already');
  // Prédio: apto 12 (1 código), apto 34 (2 códigos)
  d = R.scanDeliver(r, aug.id, 'BR40'); r = d.route;
  assert.equal(d.kind, 'partial');
  d = R.scanDeliver(r, aug.id, 'BR41'); r = d.route;
  assert.equal(d.kind, 'partial');
  assert.equal(R.scanDeliver(r, aug.id, 'BR41').kind, 'already');
  d = R.scanDeliver(r, aug.id, 'BR42'); r = d.route;
  assert.equal(d.kind, 'delivered');
  // Parada com 2 pacotes e só 1 código: não marca sozinho
  d = R.scanDeliver(r, b.id, 'BR2412345602'); r = d.route;
  assert.equal(d.kind, 'partial');
  // Código novo: guarda na parada C
  assert.equal(R.scanDeliver(r, c.id, 'BR77').kind, 'unknown');
  r = R.assignCode(r, c.id, 'br-77');
  assert.equal(R.matchCode(r, 'BR77')!.stop.id, c.id);
  assert.equal(R.scanDeliver(r, c.id, 'BR77').kind, 'delivered');
});

// ---------- Cliente avisado e comprovante ----------
test('telefone na lista: vários formatos, sem confundir CEP nem código', () => {
  const list = R.parsePastedStops([
    'Rua XV de Novembro, 980 - Vila Nova, Guarulhos - SP (11) 98765-4321 BR2412345647',
    'Rua Tiradentes, 402 apto 32 - tel: 11 3456-7890 - 2 pct',
    'Av. Brasil, 1840 - 07000-000 - +55 11 912345678',
    'Rua A, 10 - Centro, Guarulhos - SP BR4471230011',
    'Rua B, 20 - whats 11987651234 - deixar na portaria',
  ].join('\n'));
  assert.equal(list[0].phone, '11987654321');
  assert.equal(list[0].address, 'Rua XV de Novembro, 980');
  assert.equal(list[0].area, 'Vila Nova, Guarulhos - SP');
  assert.deepEqual(list[0].codes, ['BR2412345647']);
  assert.equal(list[1].phone, '1134567890');
  assert.equal(list[1].packages, 2);
  assert.ok(!list[1].note, list[1].note);
  assert.equal(list[2].phone, '11912345678');
  assert.equal(list[2].area, '07000-000');
  assert.equal(list[3].phone, undefined);
  assert.deepEqual(list[3].codes, ['BR4471230011']);
  assert.equal(list[4].phone, '11987651234');
  assert.equal(list[4].note, 'deixar na portaria');
  assert.equal(R.cleanPhone('+55 (11) 98765-4321'), '11987654321');
  assert.equal(R.cleanPhone('1234'), undefined);
  assert.equal(R.formatPhone('11987654321'), '(11) 98765-4321');
});

test('mesmo prédio: telefone de cada apto', () => {
  let r = R.newRoute('Shopee');
  r = R.addStops(r, R.parsePastedStops('Rua Augusta, 1500 apto 12 (11) 91111-1111\nRua Augusta, 1500 apto 34 (11) 92222-2222'), 75).route;
  const s = r.stops[0];
  assert.equal(s.units!.length, 2);
  assert.equal(R.stopContact(s).phone, '11911111111');
  r = R.toggleUnitDelivered(r, s.id, s.units![0].id);
  assert.equal(R.stopContact(r.stops[0]).phone, '11922222222');
  assert.equal(R.stopContact(r.stops[0]).label, 'apto 34');
});

test('mensagem "Estou chegando" e comprovante', () => {
  const t = R.DEFAULT_ARRIVING_TEMPLATE;
  assert.equal(R.arrivingMessage(t, { name: 'Maria Silva', client: 'Shopee', address: 'Rua XV, 980', minutes: 4.6 }),
    'Olá, Maria! Aqui é o entregador da Shopee. Estou chegando com o seu pacote na Rua XV, 980, em uns 5 minutos.');
  assert.equal(R.arrivingMessage(t, { client: 'Shopee', address: 'Rua XV, 980' }),
    'Olá! Aqui é o entregador da Shopee. Estou chegando com o seu pacote na Rua XV, 980, em instantes.');
  assert.match(R.whatsappUrl('11987654321', 'oi tudo'), /^https:\/\/wa\.me\/5511987654321\?text=oi%20tudo$/);
  let r = R.addStops(R.newRoute('Shopee'), R.parsePastedStops('Rua XV, 980'), 75).route;
  const id = r.stops[0].id;
  r = R.setStopContact(r, id, '11987654321', ' Maria ');
  assert.equal(r.stops[0].contactName, 'Maria');
  r = R.markDelivered(r, id, new Date('2026-12-08T17:32:00Z'));
  r = R.setProof(r, id, { at: '2026-12-08T17:32:00Z', photo: true, receivedBy: 'doorman', receiverName: 'João' });
  assert.equal(R.receivedText(r.stops[0].proof), 'Recebido por João (porteiro)');
  assert.equal(R.receivedText({ at: '', receivedBy: 'neighbor' }), 'Recebido pelo vizinho');
  assert.match(R.proofMessage(r.stops[0], 'Shopee', 'Maria'), /^Olá, Maria! Seu pacote da Shopee foi entregue às \d\d:\d\d na Rua XV, 980\. Recebido por João \(porteiro\)\.$/);
});

test('piloto automático: percebe parada resolvida (e ignora desfazer)', () => {
  let r = R.addStops(R.newRoute('Shopee'), R.parsePastedStops('Rua A, 1\nRua B, 2\nRua C, 3'), 75).route;
  const [a, b] = r.stops;
  let sig = R.stopsSignature(r);
  r = R.markDelivered(r, a.id);
  assert.equal(R.resolvedSince(sig, r), a.id);
  sig = R.stopsSignature(r);
  r = R.markFailed(r, b.id, 'not_home');
  assert.equal(R.resolvedSince(sig, r), b.id);
  sig = R.stopsSignature(r);
  r = R.undoStop(r, a.id);
  assert.equal(R.resolvedSince(sig, r), null);
  assert.equal(R.resolvedSince({}, r), null);
  assert.equal(R.DEFAULT_ROUTE_SETTINGS.autopilot, false);
});

test('ganhos da semana: lê os fretes do "Fechar o dia"', () => {
  const st = (d: number, t: number, p: number, ret: number, min: number) => ({ deliveredStops: d, totalStops: t, deliveredPackages: p, returnPackages: ret, minutesOnStreet: min } as any);
  const desc1 = R.routeDescription(st(41, 44, 58, 3, 430), 62);
  const desc2 = R.routeDescription(st(10, 10, 12, 0, 45));
  assert.deepEqual(W.parseRouteDescription(desc1), { deliveredStops: 41, totalStops: 44, packages: 58, returns: 3, minutes: 430, km: 62 });
  assert.deepEqual(W.parseRouteDescription(desc2), { deliveredStops: 10, totalStops: 10, packages: 12, returns: 0, minutes: 45 });
  assert.equal(W.parseRouteDescription('Frete para São Paulo'), null);
  assert.equal(W.weekStart('2026-12-07'), '2026-12-07'); // segunda
  assert.equal(W.weekStart('2026-12-13'), '2026-12-07'); // domingo
  assert.equal(W.weekStart('2026-12-01'), '2026-11-30');
  const freights = [
    { date: '2026-12-07', client: 'Shopee', totalValue: 230, description: desc1 },
    { date: '2026-12-08', client: 'Shopee', totalValue: 60, description: desc2, distance_km: 18 },
    { date: '2026-12-08', client: 'Mercado Livre', totalValue: 40, description: desc2 },
    { date: '2026-12-08', client: 'Empresa X', totalValue: 900, description: 'Mudança' },
    { date: '2026-12-14', client: 'Shopee', totalValue: 999, description: desc1 },
  ];
  const expenses = [
    { date: '2026-12-07', value: 62, category: 'FUEL' },
    { date: '2026-12-08', value: 8.4, category: 'TOLL' },
    { date: '2026-12-08', value: 100, category: 'MAINTENANCE' },
    { date: '2026-12-15', value: 50, category: 'FUEL' },
  ];
  const w = W.routeWeek(freights, expenses, '2026-12-09');
  assert.equal(w.start, '2026-12-07');
  assert.equal(w.end, '2026-12-13');
  assert.equal(w.days.length, 7);
  assert.equal(w.workedDays, 2);
  assert.equal(w.gross, 330);
  assert.equal(w.packages, 82);
  assert.equal(w.stops, 61);
  assert.equal(w.returns, 3);
  assert.equal(w.minutes, 520);
  assert.equal(w.km, 80);
  assert.equal(w.costs, 70.4);
  assert.equal(w.net, 259.6);
  assert.equal(w.perPackage, 4.02);
  assert.equal(w.perHour, 38.08);
  assert.equal(w.perKm, 3.63); // (230 + 60) / (62 + 18): a rota sem km não entra
  assert.deepEqual(w.clients, ['Shopee', 'Mercado Livre']);
  assert.equal(w.days[1].routes, 2);
  assert.equal(W.latestRouteWeek(freights, '2026-12-20'), '2026-12-14');
  assert.equal(W.weekLabel('2026-11-30'), '30 de novembro a 6 de dezembro');
  assert.equal(W.weekLabel('2026-12-07'), '7 a 13 de dezembro');
});

test('consumo do Google no quadro de administrador', async () => {
  const { summarizeUsage, monthStartSaoPaulo } = await import('../utils/routesUsage.ts');
  const now = new Date('2026-12-16T15:00:00Z');
  assert.equal(monthStartSaoPaulo(now).toISOString(), '2026-12-01T03:00:00.000Z');
  assert.equal(monthStartSaoPaulo(now, 1).toISOString(), '2026-11-01T03:00:00.000Z');
  const rows = [
    { user_id: 'a', created_at: '', stops_count: 40, requests_count: 2 },
    { user_id: 'a', created_at: '', stops_count: 10, requests_count: 1 },
    { user_id: 'b', created_at: '', stops_count: 75, requests_count: 3 },
  ];
  const s = summarizeUsage(rows, now);
  assert.equal(s.optimizations, 3);
  assert.equal(s.requests, 6);
  assert.equal(s.users, 2);
  assert.equal(s.freeLeft, 4994);
  assert.equal(s.costUsd, 0);
  assert.equal(s.topUsers[0].user_id, 'a');
  const big = summarizeUsage([{ user_id: 'x', created_at: '', stops_count: 75, requests_count: 6000 }], now);
  assert.equal(big.costUsd, 10);
});
