-- Cupons de 30 dias PRO (aprovado pelo Kiel em 06/12/2026).
--
-- O que faz:
--   1. pro_coupons: os cupons que o admin cria (código, grupo, limite de usos, validade).
--   2. pro_coupon_redemptions: quem usou cada cupom. Cada pessoa só usa 1 cupom na vida.
--   3. redeem_pro_coupon(código): o usuário troca o cupom por 30 dias de PRO.
--      Quem já é PRO no momento não pode usar.
--   4. Funções do painel admin: criar, ativar/desativar, listar cupons e ver quem usou.
--
-- Não altera nenhuma tabela ou função que já existe. O PRO é liberado nos mesmos
-- campos que o pagamento usa (is_premium, plano, status_assinatura, premium_until).

create table if not exists public.pro_coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{3,30}$'),
  note text,
  days integer not null default 30 check (days between 1 and 365),
  max_uses integer not null check (max_uses between 1 and 100000),
  uses_count integer not null default 0,
  expires_at timestamptz not null,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.pro_coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.pro_coupons(id) on delete restrict,
  user_id uuid not null unique references auth.users(id) on delete cascade, -- 1 cupom por pessoa
  redeemed_at timestamptz not null default now(),
  premium_until timestamptz not null
);
create index if not exists pro_coupon_redemptions_coupon_idx
  on public.pro_coupon_redemptions (coupon_id, redeemed_at desc);

-- Ninguém lê ou grava direto: tudo passa pelas funções abaixo.
alter table public.pro_coupons enable row level security;
alter table public.pro_coupon_redemptions enable row level security;
drop policy if exists "pro_coupons_admin_select" on public.pro_coupons;
create policy "pro_coupons_admin_select" on public.pro_coupons for select using (public.is_admin());
drop policy if exists "pro_coupon_redemptions_admin_select" on public.pro_coupon_redemptions;
create policy "pro_coupon_redemptions_admin_select" on public.pro_coupon_redemptions for select using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Usuário: trocar o cupom por PRO.
-- Devolve {ok:true, premium_until} ou {ok:false, error, expires_at?}.
-- ---------------------------------------------------------------------------
create or replace function public.redeem_pro_coupon(p_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_coupon public.pro_coupons%rowtype;
  v_profile record;
  v_until timestamptz;
  v_old_role text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_logged');
  end if;

  -- Trava o cupom: dois usos ao mesmo tempo não passam do limite.
  select * into v_coupon from public.pro_coupons where code = v_code for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not v_coupon.active then
    return jsonb_build_object('ok', false, 'error', 'inactive');
  end if;
  if v_coupon.expires_at < now() then
    return jsonb_build_object('ok', false, 'error', 'expired', 'expires_at', v_coupon.expires_at);
  end if;
  if v_coupon.uses_count >= v_coupon.max_uses then
    return jsonb_build_object('ok', false, 'error', 'sold_out');
  end if;
  if exists (select 1 from public.pro_coupon_redemptions where user_id = v_uid) then
    return jsonb_build_object('ok', false, 'error', 'already_used');
  end if;

  select is_premium, plano, premium_until into v_profile
    from public.profiles where id = v_uid for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_logged');
  end if;
  -- Quem já é PRO agora (pago ou liberado) não usa cupom.
  if (coalesce(v_profile.is_premium, false) or lower(coalesce(v_profile.plano, '')) = 'pro')
     and (v_profile.premium_until is null or v_profile.premium_until > now()) then
    return jsonb_build_object('ok', false, 'error', 'already_pro');
  end if;

  v_until := now() + make_interval(days => v_coupon.days);

  -- O gatilho protect_sensitive_profile_columns só deixa o servidor mudar o plano.
  -- Esta função é o servidor: marca a transação como service_role só durante o update.
  v_old_role := current_setting('request.jwt.claim.role', true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  update public.profiles
     set is_premium = true,
         plano = 'pro',
         status_assinatura = 'ativa',
         premium_until = v_until
   where id = v_uid;
  perform set_config('request.jwt.claim.role', coalesce(v_old_role, ''), true);

  insert into public.pro_coupon_redemptions (coupon_id, user_id, premium_until)
    values (v_coupon.id, v_uid, v_until);
  update public.pro_coupons set uses_count = uses_count + 1 where id = v_coupon.id;

  insert into public.account_activity_logs (user_id, action, actor)
    values (v_uid, 'Ativou 30 dias de PRO com o cupom ' || v_coupon.code, 'user');

  return jsonb_build_object('ok', true, 'premium_until', v_until, 'days', v_coupon.days);
end;
$function$;

revoke all on function public.redeem_pro_coupon(text) from public, anon;
grant execute on function public.redeem_pro_coupon(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Admin: criar cupom.
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_pro_coupon(
  p_code text, p_note text, p_max_uses integer, p_expires_at timestamptz
)
returns public.pro_coupons
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_row public.pro_coupons%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito a administradores.';
  end if;
  if v_code !~ '^[A-Z0-9-]{3,30}$' then
    raise exception 'O código deve ter de 3 a 30 letras ou números, sem espaço.';
  end if;
  if exists (select 1 from public.pro_coupons where code = v_code) then
    raise exception 'Já existe um cupom com o código %.', v_code;
  end if;
  if p_max_uses is null or p_max_uses < 1 then
    raise exception 'Informe quantas pessoas podem usar.';
  end if;
  if p_expires_at is null or p_expires_at < now() then
    raise exception 'A validade precisa ser uma data futura.';
  end if;

  insert into public.pro_coupons (code, note, max_uses, expires_at, created_by)
    values (v_code, nullif(trim(coalesce(p_note, '')), ''), p_max_uses, p_expires_at, auth.uid())
    returning * into v_row;

  insert into public.admin_logs (admin_id, action, target_type, target_id, description)
    values (auth.uid(), 'CREATE_PRO_COUPON', 'coupon', v_row.id,
            'Criou o cupom ' || v_code || ' (' || p_max_uses || ' usos)');
  return v_row;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Admin: ativar ou desativar.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_pro_coupon_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_code text;
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito a administradores.';
  end if;
  update public.pro_coupons set active = p_active where id = p_id returning code into v_code;
  if v_code is null then
    raise exception 'Cupom não encontrado.';
  end if;
  insert into public.admin_logs (admin_id, action, target_type, target_id, description)
    values (auth.uid(), case when p_active then 'ENABLE_PRO_COUPON' else 'DISABLE_PRO_COUPON' end,
            'coupon', p_id, (case when p_active then 'Reativou' else 'Desativou' end) || ' o cupom ' || v_code);
end;
$function$;

-- ---------------------------------------------------------------------------
-- Admin: lista de cupons com quantos viraram PRO pago depois de usar.
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_pro_coupons()
returns table(
  id uuid, code text, note text, days integer, max_uses integer, uses_count integer,
  expires_at timestamptz, active boolean, created_at timestamptz, paid_after bigint
)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito a administradores.';
  end if;
  return query
    select c.id, c.code, c.note, c.days, c.max_uses, c.uses_count, c.expires_at, c.active, c.created_at,
      (select count(*) from public.pro_coupon_redemptions r
        where r.coupon_id = c.id
          and exists (select 1 from public.payment_history ph
                       where ph.user_id = r.user_id and ph.status = 'approved'
                         and coalesce(ph.processed_at, ph.created_at) > r.redeemed_at)) as paid_after
    from public.pro_coupons c
    order by c.created_at desc;
end;
$function$;

-- ---------------------------------------------------------------------------
-- Admin: quem usou um cupom.
-- ---------------------------------------------------------------------------
create or replace function public.admin_list_pro_coupon_redemptions(p_coupon_id uuid)
returns table(
  user_id uuid, name text, email text, redeemed_at timestamptz, premium_until timestamptz, paid_after boolean
)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_admin() then
    raise exception 'Acesso restrito a administradores.';
  end if;
  return query
    select r.user_id, p.name, p.email, r.redeemed_at, r.premium_until,
      exists (select 1 from public.payment_history ph
               where ph.user_id = r.user_id and ph.status = 'approved'
                 and coalesce(ph.processed_at, ph.created_at) > r.redeemed_at) as paid_after
    from public.pro_coupon_redemptions r
    left join public.profiles p on p.id = r.user_id
    where r.coupon_id = p_coupon_id
    order by r.redeemed_at desc;
end;
$function$;

revoke all on function public.admin_create_pro_coupon(text, text, integer, timestamptz) from public, anon;
revoke all on function public.admin_set_pro_coupon_active(uuid, boolean) from public, anon;
revoke all on function public.admin_list_pro_coupons() from public, anon;
revoke all on function public.admin_list_pro_coupon_redemptions(uuid) from public, anon;
grant execute on function public.admin_create_pro_coupon(text, text, integer, timestamptz) to authenticated;
grant execute on function public.admin_set_pro_coupon_active(uuid, boolean) to authenticated;
grant execute on function public.admin_list_pro_coupons() to authenticated;
grant execute on function public.admin_list_pro_coupon_redemptions(uuid) to authenticated;
