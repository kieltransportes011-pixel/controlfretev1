-- "Seja um parceiro": empresas pedem para entrar no Control Frete Parceiros
-- por uma página pública (/seja-parceiro). O pedido cai no painel admin como
-- "novo" e o admin decide se vira parceiro.
--
-- Aditiva: só cria uma tabela nova. Não mexe em partners, partner_offers,
-- partner_leads nem em nenhuma outra tabela.

create table if not exists public.partner_applications (
  id uuid primary key default gen_random_uuid(),
  company_name text not null check (char_length(company_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  whatsapp text not null check (whatsapp ~ '^[0-9]{12,13}$'),
  category text not null default 'Outros' check (char_length(category) <= 60),
  city text check (char_length(city) <= 80),
  state text check (state is null or state ~ '^[A-Z]{2}$'),
  offer_idea text check (char_length(offer_idea) <= 500),
  status text not null default 'novo' check (status in ('novo','em_conversa','aprovado','recusado')),
  partner_id uuid references public.partners(id) on delete set null,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_partner_applications_created on public.partner_applications(created_at desc);

alter table public.partner_applications enable row level security;

-- Qualquer pessoa (mesmo sem login) pode ENVIAR um pedido, mas só como
-- "novo" e sem campos de admin. Não pode ler, mudar nem apagar nada.
create policy "Anyone can submit partner application"
on public.partner_applications for insert to anon, authenticated
with check (status = 'novo' and partner_id is null and admin_notes is null);

-- Só admin lê e atualiza (status, notas, parceiro criado).
create policy "Admins can view partner applications"
on public.partner_applications for select to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

create policy "Admins can update partner applications"
on public.partner_applications for update to authenticated
using (exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin'));

grant insert on public.partner_applications to anon;
grant insert, select, update on public.partner_applications to authenticated;
