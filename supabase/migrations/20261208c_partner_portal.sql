-- Portal do Parceiro (/parceiro): o parceiro entra com e-mail e senha e vê
-- só os pedidos (partner_leads) da empresa dele.
--
-- Aditiva: cria 1 tabela (partner_members), 4 funções e 1 regra de leitura
-- nova em partner_leads. Não altera colunas nem regras que já existem.
--
-- Como o acesso funciona:
--   1. O admin cadastra o e-mail do parceiro (partner_members, status 'convidado').
--   2. O parceiro cria a senha em /parceiro (cadastro normal do Supabase).
--   3. Ao entrar, claim_partner_access() liga o login ao convite pelo e-mail.

create table if not exists public.partner_members (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.partners(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and char_length(email) between 5 and 200),
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'convidado' check (status in ('convidado','ativo','removido')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (partner_id, email)
);

create index if not exists idx_partner_members_user on public.partner_members(user_id);
create index if not exists idx_partner_members_email on public.partner_members(email);

alter table public.partner_members enable row level security;

create policy "Admins manage partner members" on public.partner_members for all to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'))
with check (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

create policy "Members can view own membership" on public.partner_members for select to authenticated
using (user_id = auth.uid());

grant select, insert, update, delete on public.partner_members to authenticated;

-- É membro ativo deste parceiro?
create or replace function public.is_partner_member(p_partner_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.partner_members m
    where m.partner_id = p_partner_id and m.user_id = auth.uid() and m.status = 'ativo'
  );
$$;
revoke all on function public.is_partner_member(uuid) from public;
grant execute on function public.is_partner_member(uuid) to authenticated;

-- Parceiro vê os pedidos da própria empresa (só leitura; muda status pela função abaixo).
create policy "Partner members can view their leads" on public.partner_leads for select to authenticated
using (public.is_partner_member(partner_id));

-- Liga o login ao convite feito pelo admin (mesmo e-mail).
create or replace function public.claim_partner_access()
returns setof uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if auth.uid() is null or v_email = '' then return; end if;
  update public.partner_members
     set user_id = auth.uid(), status = 'ativo', updated_at = now()
   where email = v_email and status = 'convidado' and user_id is null;
  return query
    select m.partner_id from public.partner_members m
    where m.user_id = auth.uid() and m.status = 'ativo';
end;
$$;
revoke all on function public.claim_partner_access() from public;
grant execute on function public.claim_partner_access() to authenticated;

-- Parceiro (ou admin) muda o andamento de um pedido: Em conversa, Virou cliente, Não fechou.
create or replace function public.partner_set_lead_status(p_lead_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner uuid;
begin
  if p_status not in ('contatado','convertido','descartado') then
    raise exception 'Status inválido';
  end if;
  select partner_id into v_partner from public.partner_leads where id = p_lead_id;
  if v_partner is null then raise exception 'Pedido não encontrado'; end if;
  if not (public.is_partner_member(v_partner)
          or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')) then
    raise exception 'Sem acesso a este pedido';
  end if;
  update public.partner_leads set status = p_status, updated_at = now() where id = p_lead_id;
end;
$$;
revoke all on function public.partner_set_lead_status(uuid, text) from public;
grant execute on function public.partner_set_lead_status(uuid, text) to authenticated;

-- No balcão: confere o código do motorista e registra "virou cliente".
-- Usa o pedido aberto mais recente desse motorista com o parceiro; se não houver, cria um.
create or replace function public.partner_register_code(p_partner_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_user uuid;
  v_name text;
  v_lead uuid;
begin
  if not (public.is_partner_member(p_partner_id)
          or exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin')) then
    raise exception 'Sem acesso a este parceiro';
  end if;
  select pr.id, pr.name into v_user, v_name from public.profiles pr
   where pr.partner_code = v_code and coalesce(pr.account_status, 'active') <> 'banned' limit 1;
  if v_user is null then
    return jsonb_build_object('ok', false);
  end if;
  select id into v_lead from public.partner_leads
   where partner_id = p_partner_id and user_id = v_user and status in ('novo','contatado')
   order by created_at desc limit 1;
  if v_lead is not null then
    update public.partner_leads set status = 'convertido', updated_at = now() where id = v_lead;
  else
    insert into public.partner_leads (user_id, partner_id, user_name, user_partner_code, status, admin_notes)
    values (v_user, p_partner_id, v_name, v_code, 'convertido', 'Registrado pelo parceiro no balcão');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.partner_register_code(uuid, text) from public;
grant execute on function public.partner_register_code(uuid, text) to authenticated;
