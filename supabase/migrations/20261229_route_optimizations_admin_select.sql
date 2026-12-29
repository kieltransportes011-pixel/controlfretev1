-- Quadro "Rotas" do painel de administrador: o admin passa a poder LER as
-- ordenações de todos (para acompanhar o consumo do Google). Só leitura.
-- Quem não é admin continua vendo só as próprias. Ninguém grava pelo app.
drop policy if exists "Admins can view all route_optimizations" on public.route_optimizations;
create policy "Admins can view all route_optimizations" on public.route_optimizations
  for select using (public.is_admin());
