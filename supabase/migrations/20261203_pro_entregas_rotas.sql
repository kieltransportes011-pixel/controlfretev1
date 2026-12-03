-- PRO Entregas: gestor de rotas ("Minha rota de hoje").
-- APLICADA em 03/12/2026 pelo Kiel no SQL Editor do Supabase (conferido em seguida).
--
-- O que faz:
--   1. profiles.rotas_until: até quando a pessoa tem o gestor de rotas.
--      Coluna nova e opcional: não muda nada para quem já existe.
--   2. route_optimizations: cada vez que alguém ordena a rota (limite de 3 por
--      dia e acompanhamento do custo do Google). Só o servidor grava.
--   3. Protege rotas_until: só o servidor pode mudar (igual ao premium_until).

alter table public.profiles add column if not exists rotas_until timestamptz;

create table if not exists public.route_optimizations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  stops_count integer not null,
  requests_count integer not null
);
create index if not exists route_optimizations_user_created_idx
  on public.route_optimizations (user_id, created_at desc);

alter table public.route_optimizations enable row level security;
drop policy if exists "route_optimizations_select_own" on public.route_optimizations;
create policy "route_optimizations_select_own" on public.route_optimizations
  for select using (auth.uid() = user_id);
-- Sem política de insert/update/delete: só o servidor (service_role) grava.

-- Mesma função de 20261125g, somando a linha do rotas_until.
-- (Se a 20261201c, da assinatura automática, for aplicada depois, somar lá
--  também as linhas do subscription_id/subscription_status.)
CREATE OR REPLACE FUNCTION public.protect_sensitive_profile_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  new.role := old.role;
  new.account_status := old.account_status;
  new.is_premium := old.is_premium;
  new.plano := old.plano;
  new.status_assinatura := old.status_assinatura;
  new.premium_until := old.premium_until;
  new.rotas_until := old.rotas_until;
  new.last_payment_id := old.last_payment_id;
  new.admin_notes := old.admin_notes;
  new.referrer_id := old.referrer_id;
  new.referral_balance := old.referral_balance;
  new.referral_count := old.referral_count;
  new.partner_code := old.partner_code;

  if new.trial_end is distinct from old.trial_end
     and new.trial_end > greatest(coalesce(old.trial_end, now()), now()) + interval '3 days' then
    new.trial_end := old.trial_end;
  end if;

  return new;
end;
$function$;
