import { createClient } from 'npm:@supabase/supabase-js@2';
import { renewalPushFor } from '../_shared/proRenewal.ts';

// Aviso de renovação do PRO. Roda 1x por dia via pg_cron (ver migration
// 20261201_pro_renewal_cron.sql - só aplicar DEPOIS de publicar esta função).
// Avisa 7, 3 e 1 dia antes, no dia, e 1 dia depois de vencer.
// Mesmo padrão de autenticação de check-document-expirations.

Deno.serve(async (req) => {
  const bearerToken = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const cronAuthKey = secretKeys['controlfrete_1_0'];

  if (!cronAuthKey || bearerToken !== cronAuthKey) {
    return new Response(JSON.stringify({ error: 'Não autorizado.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, cronAuthKey);
    const now = new Date();
    const from = new Date(now.getTime() - 2 * 86400000).toISOString();
    const to = new Date(now.getTime() + 8 * 86400000).toISOString();

    // Só quem tem data de vencimento perto (PRO sem data não vence).
    const { data: profiles, error } = await supabase
      .from('profiles')
      .select('id, premium_until, account_status')
      .gte('premium_until', from)
      .lte('premium_until', to);
    if (error) throw error;

    const functionUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`;
    let notified = 0;
    let skipped = 0;

    for (const p of profiles ?? []) {
      if (p.account_status === 'banned') { skipped++; continue; }
      const msg = renewalPushFor(p.premium_until, now);
      if (!msg) { skipped++; continue; }
      const res = await fetch(functionUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cronAuthKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: p.id, title: msg.title, body: msg.body }),
      });
      if (res.ok) notified++;
    }

    return new Response(JSON.stringify({ checked: profiles?.length ?? 0, notified, skipped }), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
