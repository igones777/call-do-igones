-- =====================================================================
--  CALL DO IGONES — 001: perfis de usuário (nick único)
--  Rode este arquivo inteiro no Supabase: painel > SQL Editor > New query
--  > cole > Run. Pode rodar de novo sem problema (é idempotente).
--
--  As contas (e-mail + senha com hash bcrypt) ficam na tabela auth.users,
--  gerenciada pelo próprio Supabase. Aqui criamos só o PERFIL público de
--  cada conta, com o nick exclusivo.
-- =====================================================================

-- texto que ignora maiúsculas/minúsculas: "Igones" e "igones" são o mesmo nick
create extension if not exists citext with schema extensions;

create table if not exists public.perfis (
  id            uuid primary key references auth.users (id) on delete cascade,
  nick          extensions.citext not null unique,
  nome_exibicao text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- 3 a 20 caracteres: letras, números, ponto e sublinhado
  constraint nick_formato check (nick ~ '^[A-Za-z0-9_.]{3,20}$')
);

comment on table public.perfis is 'Perfil público de cada conta (nick único). Base para amigos, mensagens e chamadas no futuro.';

-- ---------------------------------------------------------------------
--  Segurança em nível de linha (RLS): sem isto, qualquer um com a chave
--  pública poderia ler/alterar a tabela.
-- ---------------------------------------------------------------------
alter table public.perfis enable row level security;

drop policy if exists "perfis: logados podem ver" on public.perfis;
create policy "perfis: logados podem ver" on public.perfis
  for select to authenticated using (true);

drop policy if exists "perfis: dono altera o próprio" on public.perfis;
create policy "perfis: dono altera o próprio" on public.perfis
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- ninguém insere/apaga direto: o perfil nasce pelo gatilho abaixo e
-- some junto com a conta (on delete cascade).

-- o nick não pode ser trocado pela API (por enquanto); só o nome de exibição
revoke update on public.perfis from authenticated;
grant update (nome_exibicao) on public.perfis to authenticated;

-- ---------------------------------------------------------------------
--  Cria o perfil automaticamente quando a conta é cadastrada.
--  O nick vem dos metadados enviados no cadastro. Se o nick já existir,
--  o cadastro inteiro é cancelado (a restrição UNIQUE garante isso mesmo
--  se duas pessoas tentarem o mesmo nick ao mesmo tempo).
-- ---------------------------------------------------------------------
create or replace function public.criar_perfil_novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfis (id, nick, nome_exibicao)
  values (
    new.id,
    new.raw_user_meta_data ->> 'nick',
    coalesce(new.raw_user_meta_data ->> 'nick', '')
  );
  return new;
end;
$$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario
  after insert on auth.users
  for each row execute function public.criar_perfil_novo_usuario();

-- mantém atualizado_em em dia
create or replace function public.tocar_atualizado_em()
returns trigger language plpgsql set search_path = '' as $$
begin new.atualizado_em := now(); return new; end; $$;

drop trigger if exists perfis_atualizado_em on public.perfis;
create trigger perfis_atualizado_em before update on public.perfis
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------------
--  Verificar se um nick está livre ANTES de cadastrar (usado na tela de
--  cadastro, por visitantes ainda sem conta). Responde só sim/não — não
--  expõe nenhum outro dado.
-- ---------------------------------------------------------------------
create or replace function public.nick_disponivel(p_nick text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_nick ~ '^[A-Za-z0-9_.]{3,20}$'
     and not exists (select 1 from public.perfis where nick = p_nick::extensions.citext);
$$;

revoke all on function public.nick_disponivel(text) from public;
grant execute on function public.nick_disponivel(text) to anon, authenticated;
