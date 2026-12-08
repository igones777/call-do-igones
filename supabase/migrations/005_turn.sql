-- =====================================================================
--  CALL DO IGONES — 005: credenciais do servidor TURN pelo banco
--
--  O TURN (ex.: Metered) repassa áudio e vídeo quando duas pessoas não
--  conseguem se ligar direto (4G, operadoras, redes de faculdade). A
--  senha dele NÃO fica no site nem no GitHub: fica numa tabela do
--  esquema "privado", que ninguém lê pela API. Só a função
--  credenciais_turn() entrega os dados, e só para quem está logado.
--
--  NÃO É DESTRUTIVA. Pode rodar mais de uma vez.
--  Depois de rodar, grave a credencial (fora do repositório!) com:
--    insert into privado.config_turn (id, urls, usuario, senha)
--    values (1, array['turn:...:80', 'turns:...:443?transport=tcp'], '<usuário>', '<senha>')
--    on conflict (id) do update set urls = excluded.urls, usuario = excluded.usuario, senha = excluded.senha;
-- =====================================================================

create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;

create table if not exists privado.config_turn (
  id      int primary key default 1 check (id = 1),     -- uma linha só
  urls    text[] not null,
  usuario text not null,
  senha   text not null
);
alter table privado.config_turn enable row level security;   -- sem políticas: ninguém lê direto
revoke all on privado.config_turn from public, anon, authenticated;

create or replace function public.credenciais_turn()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare c record;
begin
  if auth.uid() is null then return null; end if;
  select urls, usuario, senha into c from privado.config_turn where id = 1;
  if not found then return null; end if;
  return jsonb_build_object('urls', to_jsonb(c.urls), 'username', c.usuario, 'credential', c.senha);
end $$;
revoke all on function public.credenciais_turn() from public, anon;
grant execute on function public.credenciais_turn() to authenticated;
