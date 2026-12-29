-- Conferência do código Control Frete (CF-XXXXX) pelo parceiro, na página
-- pública /conferir-codigo. O parceiro não tem login, então a conferência é
-- uma função que responde só o mínimo:
--   - se o código existe e a conta está ativa
--   - o primeiro nome e a inicial do sobrenome (para bater com a pessoa no balcão)
-- Não devolve e-mail, telefone, plano nem nenhum outro dado.
--
-- Aditiva: só cria esta função. Não altera tabelas.

create or replace function public.check_partner_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_name text;
  v_parts text[];
begin
  if v_code !~ '^CF-[A-Z0-9]{5}$' then
    return jsonb_build_object('valid', false);
  end if;

  select pr.name into v_name
  from public.profiles pr
  where pr.partner_code = v_code
    and coalesce(pr.account_status, 'active') <> 'banned'
  limit 1;

  if not found then
    return jsonb_build_object('valid', false);
  end if;

  v_parts := regexp_split_to_array(trim(coalesce(v_name, '')), '\s+');
  return jsonb_build_object(
    'valid', true,
    'display_name', trim(
      coalesce(initcap(v_parts[1]), '') ||
      case when array_length(v_parts, 1) > 1 then ' ' || upper(left(v_parts[array_length(v_parts, 1)], 1)) || '.' else '' end
    )
  );
end;
$$;

revoke all on function public.check_partner_code(text) from public;
grant execute on function public.check_partner_code(text) to anon, authenticated;
