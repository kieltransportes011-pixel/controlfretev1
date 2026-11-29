import { createClient } from 'npm:@supabase/supabase-js@2';
import { previousMonth, monthlySummaryPush } from '../_shared/engagement.ts';

// Resumo do mês por notificação. Roda no dia 1 de cada mês às 10h (Brasília),
// via pg_cron (migration 20261201b_engagement_crons.sql - só aplicar DEPOIS de publicar).
// Só para quem tem o app Android com notificação ativa e lançou pelo menos 1 frete no mês.

Deno.serve(async (req) => {
  const bearerToken = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const cronAuthKey = secretKeys['controlfrete_1_0'];
  if (!cronAuthKey || bearerToken !== cronAuthKey) {
    return new Response(JSON.stringify({ error: 'Não autorizado.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, cronAuthKey);
    const month = previousMonth();

    const { data: tokens, error: tErr } = await supabase.from('push_tokens').select('user_id');
    if (tErr) throw tErr;
    const userIds = [...new Set((tokens ?? []).map(t => t.user_id))];
    if (userIds.length === 0) return new Response(JSON.stringify({ notified: 0 }), { headers: { 'Content-Type': 'application/json' } });

    const [{ data: freights, error: fErr }, { data: expenses, error: eErr }, { data: extras, error: xErr }, { data: profiles, error: pErr }] = await Promise.all([
      supabase.from('freights').select('user_id, total_value').in('user_id', userIds).gte('date', month.start).lte('date', month.end),
      supabase.from('expenses').select('user_id, value').in('user_id', userIds).gte('date', month.start).lte('date', month.end),
      supabase.from('entradas_extras').select('user_id, value').in('user_id', userIds).gte('date', month.start).lte('date', month.end),
      supabase.from('profiles').select('id, is_premium, plano, premium_until, account_status').in('id', userIds),
    ]);
    if (fErr) throw fErr; if (eErr) throw eErr; if (xErr) throw xErr; if (pErr) throw pErr;

    const sum = (rows: any[] | null, uid: string, key: string) => (rows ?? []).filter(r => r.user_id === uid).reduce((s, r) => s + Number(r[key] || 0), 0);
    const functionUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`;
    let notified = 0;

    for (const p of profiles ?? []) {
      if (p.account_status === 'banned') continue;
      const freightCount = (freights ?? []).filter(f => f.user_id === p.id).length;
      const income = sum(freights, p.id, 'total_value') + sum(extras, p.id, 'value');
      const isPro = (p.is_premium || p.plano === 'pro') && (!p.premium_until || new Date(p.premium_until) > new Date());
      const msg = monthlySummaryPush({ freightCount, income, expenses: sum(expenses, p.id, 'value') }, month.name, !isPro);
      if (!msg) continue;
      const res = await fetch(functionUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cronAuthKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: p.id, title: msg.title, body: msg.body }),
      });
      if (res.ok) notified++;
    }

    return new Response(JSON.stringify({ month: month.name, candidates: userIds.length, notified }), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
