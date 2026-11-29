-- Resumo do mês e lembrete de lançamento (aplicada em 29/11/2026).
-- Só rode isto DEPOIS de publicar as funções send-monthly-summary e send-inactivity-reminders.
-- Não cria tabela nem coluna: só agenda as rotinas.

select cron.schedule(
  'send-monthly-summary',
  '0 13 1 * *', -- dia 1 de cada mês, 13:00 UTC = 10:00 em Brasília
  $$
  select net.http_post(
    url := 'https://pwfbgcbchhtumvwjrlep.supabase.co/functions/v1/send-monthly-summary',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
    body := '{}'::jsonb
  );
  $$
);

select cron.schedule(
  'send-inactivity-reminders-daily',
  '0 21 * * *', -- 21:00 UTC = 18:00 em Brasília
  $$
  select net.http_post(
    url := 'https://pwfbgcbchhtumvwjrlep.supabase.co/functions/v1/send-inactivity-reminders',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key')),
    body := '{}'::jsonb
  );
  $$
);
