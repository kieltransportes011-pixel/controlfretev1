-- PRO mensal com renovação automática (NÃO APLICADA - aguardando aprovação do Kiel).
-- Só guarda qual assinatura do Mercado Pago é da pessoa e a situação dela.
-- Colunas novas e opcionais: não muda nada para quem já existe.

alter table public.profiles add column if not exists subscription_id text;
alter table public.profiles add column if not exists subscription_status text;
create index if not exists profiles_subscription_id_idx on public.profiles (subscription_id);

-- Estas colunas só podem ser mudadas pelo servidor (mesma proteção do premium_until).
-- Aplicar junto: adicionar ao protect_sensitive_profile_columns() as duas linhas
--   new.subscription_id := old.subscription_id;
--   new.subscription_status := old.subscription_status;
-- (a função inteira é recriada no arquivo 20261125g; copiar de lá e somar as duas linhas).
