import { createClient } from 'npm:@supabase/supabase-js@2';
import { inactivityPush } from '../_shared/engagement.ts';

// Lembrete para quem parou de lançar. Roda 1x por dia às 18h (Brasília), via pg_cron
// (migration 20261201b_engagement_crons.sql - só aplicar DEPOIS de publicar).
// Manda com 7, 14 e 21 dias sem nenhum frete ou despesa novos, e depois para sozinho.
// Não precisa de coluna nova: como roda 1x por dia, cada aviso sai uma vez só.

Deno.serve(async (req) => {
  const bearerToken = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const cronAuthKey = secretKeys['controlfrete_1_0'];
  if (!cronAuthKey || bearerToken !== cronAuthKey) {
    return new Response(JSON.stringify({ error: 'Não autorizado.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, cronAuthKey);
    const { data: tokens, error: tErr } = await supabase.from('push_tokens').select('user_id');
    if (tErr) throw tErr;
    const userIds = [...new Set((tokens ?? []).map(t => t.user_id))];
    if (userIds.length === 0) return new Response(JSON.stringify({ notified: 0 }), { headers: { 'Content-Type': 'application/json' } });

    const [{ data: freights, error: fErr }, { data: expenses, error: eErr }, { data: profiles, error: pErr }] = await Promise.all([
      supabase.from('freights').select('user_id, created_at').in('user_id', userIds),
      supabase.from('expenses').select('user_id, created_at').in('user_id', userIds),
      supabase.from('profiles').select('id, account_status').in('id', userIds),
    ]);
    if (fErr) throw fErr; if (eErr) throw eErr; if (pErr) throw pErr;

    const functionUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`;
    let notified = 0;

    for (const p of profiles ?? []) {
      if (p.account_status === 'banned') continue;
      const mine = [...(freights ?? []), ...(expenses ?? [])].filter(r => r.user_id === p.id).map(r => r.created_at).filter(Boolean).sort();
      const totalFreights = (freights ?? []).filter(f => f.user_id === p.id).length;
      const msg = inactivityPush(mine.length ? mine[mine.length - 1] : null, totalFreights);
      if (!msg) continue;
      const res = await fetch(functionUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cronAuthKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: p.id, title: msg.title, body: msg.body }),
      });
      if (res.ok) notified++;
    }

    return new Response(JSON.stringify({ candidates: userIds.length, notified }), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
