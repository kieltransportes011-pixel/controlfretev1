-- Aviso de renovação do PRO (aplicada em 29/11/2026).
-- Só rode isto DEPOIS de publicar a função check-pro-renewals.
-- Não cria tabela nem coluna: só agenda a rotina diária.

select cron.schedule(
  'check-pro-renewals-daily',
  '30 13 * * *', -- 13:30 UTC = 10:30 em Brasília, depois do push programado das 10h
  $$
  select net.http_post(
    url := 'https://pwfbgcbchhtumvwjrlep.supabase.co/functions/v1/check-pro-renewals',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);
