import { createClient } from 'npm:@supabase/supabase-js@2';
import { brasiliaDay, reminderPush } from '../_shared/engagement.ts';

// Lembretes para quem parou de lançar ou nunca lançou um frete. Roda 1x por dia às 18h
// (Brasília), via pg_cron (migration 20261201b_engagement_crons.sql).
// Os prazos e os textos ficam em _shared/engagement.ts. Em dia de campanha
// (push_campaign_queue) nada sai aqui: os lembretes ficam para o dia seguinte.
// Não precisa de coluna nova: como roda 1x por dia, cada aviso sai uma vez só.

const PAGE = 1000; // o Supabase devolve no máximo 1000 linhas por consulta
const BATCH = 5;

// deno-lint-ignore no-explicit-any
const fetchAll = async <T>(page: (from: number, to: number) => any): Promise<T[]> => {
  const rows: T[] = [];
  while (true) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE) return rows;
  }
};

interface Entry { user_id: string; created_at: string | null; }
interface Profile { id: string; account_status: string | null; created_at: string | null; }

const sendReminders = async (cronAuthKey: string) => {
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, cronAuthKey);
  const now = new Date();

  const { data: campaigns, error: cErr } = await supabase
    .from('push_campaign_queue')
    .select('sent_at')
    .gte('sent_at', new Date(now.getTime() - 60 * 86400000).toISOString());
  if (cErr) throw cErr;
  const campaignDays = new Set((campaigns ?? []).map(c => brasiliaDay(c.sent_at)));
  if (campaignDays.has(brasiliaDay(now))) return { notified: 0, postponed: true };

  const tokens = await fetchAll<{ user_id: string }>((a, b) => supabase.from('push_tokens').select('user_id').order('id').range(a, b));
  const userIds = [...new Set(tokens.map(t => t.user_id))];
  if (userIds.length === 0) return { notified: 0 };

  const [freights, expenses, profiles] = await Promise.all([
    fetchAll<Entry>((a, b) => supabase.from('freights').select('user_id, created_at').in('user_id', userIds).order('id').range(a, b)),
    fetchAll<Entry>((a, b) => supabase.from('expenses').select('user_id, created_at').in('user_id', userIds).order('id').range(a, b)),
    fetchAll<Profile>((a, b) => supabase.from('profiles').select('id, account_status, created_at').in('id', userIds).order('id').range(a, b)),
  ]);

  const messages = profiles.filter(p => p.account_status !== 'banned').flatMap(p => {
    const mine = [...freights, ...expenses].filter(r => r.user_id === p.id).map(r => r.created_at).filter(Boolean).sort();
    const push = reminderPush({
      createdAt: p.created_at,
      lastEntryAt: mine[mine.length - 1] ?? null,
      totalFreights: freights.filter(f => f.user_id === p.id).length,
    }, campaignDays, now);
    return push ? [{ user_id: p.id, ...push }] : [];
  });

  const functionUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push-notification`;
  let notified = 0;
  for (let i = 0; i < messages.length; i += BATCH) {
    const results = await Promise.allSettled(messages.slice(i, i + BATCH).map(async m => {
      const res = await fetch(functionUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cronAuthKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(m),
      });
      return res.ok && ((await res.json()).sent ?? 0) > 0;
    }));
    notified += results.filter(r => r.status === 'fulfilled' && r.value).length;
  }
  return { candidates: userIds.length, due: messages.length, notified };
};

Deno.serve(async (req) => {
  const bearerToken = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
  const cronAuthKey = secretKeys['controlfrete_1_0'];
  if (!cronAuthKey || bearerToken !== cronAuthKey) {
    return new Response(JSON.stringify({ error: 'Não autorizado.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }

  try {
    // O pg_cron desiste de esperar depois de 5 s; o waitUntil garante que o envio termine.
    const work = sendReminders(cronAuthKey);
    // deno-lint-ignore no-explicit-any
    (globalThis as any).EdgeRuntime?.waitUntil(work.catch(() => {}));
    const result = await work;
    console.log(JSON.stringify(result));
    return new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : JSON.stringify(error);
    console.error(message);
    return new Response(JSON.stringify({ error: message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
});
