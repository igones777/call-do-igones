-- =====================================================================
--  CALL DO IGONES — 003: amigos, conversas, mensagens, notificações,
--  chamadas, tempo real (Realtime) e imagens das conversas (Storage)
--
--  NÃO É DESTRUTIVA: só cria tabelas/funções novas e acrescenta uma
--  coluna em perfis. Usuários e perfis existentes continuam intactos.
--  Pode rodar mais de uma vez sem problema.
--  Como rodar: painel do Supabase > SQL Editor > New query > cole > Run
--  (rode depois do 001 e do 002).
--
--  Segurança: TODAS as tabelas têm RLS. As ações sensíveis (pedir amizade,
--  aceitar, abrir conversa, ligar) passam por funções que conferem quem
--  está pedindo (auth.uid()); ninguém grava direto nas tabelas de amizade,
--  conversa, notificação ou chamada.
-- =====================================================================

-- ---------------------------------------------------------------------
--  1. Status escolhido pela pessoa (online / ocupado / invisível)
--     "offline" não é guardado: é quem não está conectado no momento
--     (calculado em tempo real pelo Realtime Presence).
-- ---------------------------------------------------------------------
alter table public.perfis add column if not exists status_preferido text not null default 'online';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'status_preferido_valido') then
    alter table public.perfis add constraint status_preferido_valido check (status_preferido in ('online', 'ocupado', 'invisivel'));
  end if;
end $$;
revoke update on public.perfis from authenticated;
grant update (nome_exibicao, bio, avatar_url, status_preferido) on public.perfis to authenticated;

-- ---------------------------------------------------------------------
--  2. Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.amizades (
  id            uuid primary key default gen_random_uuid(),
  de            uuid not null references public.perfis (id) on delete cascade,
  para          uuid not null references public.perfis (id) on delete cascade,
  status        text not null default 'pendente' check (status in ('pendente', 'aceita')),
  criado_em     timestamptz not null default now(),
  respondido_em timestamptz,
  constraint amizade_com_outra_pessoa check (de <> para)
);
-- um único registro por par de pessoas, não importa quem pediu
create unique index if not exists amizades_par_unico on public.amizades (least(de, para), greatest(de, para));
create index if not exists amizades_de_idx on public.amizades (de);
create index if not exists amizades_para_idx on public.amizades (para);

create table if not exists public.conversas (
  id            uuid primary key default gen_random_uuid(),
  chave         text unique,               -- conversa privada: "<menor-id>:<maior-id>"
  criado_em     timestamptz not null default now(),
  ultima_msg_em timestamptz not null default now()
);

create table if not exists public.participantes (
  conversa_id uuid not null references public.conversas (id) on delete cascade,
  perfil_id   uuid not null references public.perfis (id) on delete cascade,
  entrou_em   timestamptz not null default now(),
  lido_em     timestamptz not null default now(),
  primary key (conversa_id, perfil_id)
);
create index if not exists participantes_perfil_idx on public.participantes (perfil_id);

create table if not exists public.mensagens (
  id          bigint generated always as identity primary key,
  conversa_id uuid not null references public.conversas (id) on delete cascade,
  autor_id    uuid not null default auth.uid() references public.perfis (id) on delete cascade,
  texto       text check (texto is null or char_length(texto) between 1 and 4000),
  imagem      text check (imagem is null or imagem ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  criado_em   timestamptz not null default now(),
  constraint mensagem_tem_conteudo check (texto is not null or imagem is not null)
);
create index if not exists mensagens_conversa_idx on public.mensagens (conversa_id, criado_em desc);

create table if not exists public.notificacoes (
  id        uuid primary key default gen_random_uuid(),
  perfil_id uuid not null references public.perfis (id) on delete cascade,
  tipo      text not null check (tipo in ('pedido', 'aceito', 'mensagem', 'chamada', 'chamada_perdida')),
  dados     jsonb not null default '{}'::jsonb,
  lida_em   timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists notificacoes_perfil_idx on public.notificacoes (perfil_id, criado_em desc);

create table if not exists public.chamadas (
  id           uuid primary key default gen_random_uuid(),
  conversa_id  uuid not null references public.conversas (id) on delete cascade,
  de           uuid not null references public.perfis (id) on delete cascade,
  para         uuid not null references public.perfis (id) on delete cascade,
  tipo         text not null check (tipo in ('voz', 'video')),
  status       text not null default 'chamando' check (status in ('chamando', 'aceita', 'recusada', 'cancelada', 'perdida', 'encerrada')),
  criado_em    timestamptz not null default now(),
  atendida_em  timestamptz,
  encerrada_em timestamptz
);
create index if not exists chamadas_para_idx on public.chamadas (para, criado_em desc);
create index if not exists chamadas_de_idx on public.chamadas (de, criado_em desc);

-- ---------------------------------------------------------------------
--  3. Funções auxiliares (security definer: podem consultar as tabelas
--     sem cair em recursão nas regras RLS; sempre usam auth.uid())
-- ---------------------------------------------------------------------
create or replace function public.eh_participante(p_conversa uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.participantes where conversa_id = p_conversa and perfil_id = auth.uid());
$$;

create or replace function public.sao_amigos(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.amizades
                 where least(de, para) = least(a, b) and greatest(de, para) = greatest(a, b) and status = 'aceita');
$$;

-- o outro participante de uma conversa privada
create or replace function public.outro_participante(p_conversa uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select perfil_id from public.participantes where conversa_id = p_conversa and perfil_id <> auth.uid() limit 1;
$$;

-- pasta "<conversa_id>/..." do Storage pertence a uma conversa minha?
create or replace function public.pasta_da_minha_conversa(p_nome text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare pasta text := split_part(p_nome, '/', 1);
begin
  if pasta !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  return public.eh_participante(pasta::uuid);
end $$;

-- ---------------------------------------------------------------------
--  4. Regras de acesso (RLS)
-- ---------------------------------------------------------------------
alter table public.amizades     enable row level security;
alter table public.conversas    enable row level security;
alter table public.participantes enable row level security;
alter table public.mensagens    enable row level security;
alter table public.notificacoes enable row level security;
alter table public.chamadas     enable row level security;

-- visitantes sem login não acessam nada disso
revoke all on public.amizades, public.conversas, public.participantes, public.mensagens, public.notificacoes, public.chamadas from anon;
-- logados só LEEM direto; as mudanças passam pelas funções da seção 5
revoke insert, update, delete on public.amizades, public.conversas, public.participantes, public.notificacoes, public.chamadas from authenticated;
grant select on public.amizades, public.conversas, public.participantes, public.mensagens, public.notificacoes, public.chamadas to authenticated;
-- mensagens: logados podem inserir (a regra abaixo confere tudo); ninguém edita
revoke insert, update, delete on public.mensagens from authenticated;  -- autor_id vem sempre de auth.uid()
grant insert (conversa_id, texto, imagem) on public.mensagens to authenticated;
-- notificações: pode marcar como lida e apagar as próprias
grant update (lida_em) on public.notificacoes to authenticated;
grant delete on public.notificacoes to authenticated;

drop policy if exists "amizades: as duas pessoas veem" on public.amizades;
create policy "amizades: as duas pessoas veem" on public.amizades
  for select to authenticated using ((select auth.uid()) in (de, para));

drop policy if exists "conversas: participantes veem" on public.conversas;
create policy "conversas: participantes veem" on public.conversas
  for select to authenticated using (public.eh_participante(id));

drop policy if exists "participantes: quem está na conversa vê" on public.participantes;
create policy "participantes: quem está na conversa vê" on public.participantes
  for select to authenticated using (public.eh_participante(conversa_id));

drop policy if exists "mensagens: participantes leem" on public.mensagens;
create policy "mensagens: participantes leem" on public.mensagens
  for select to authenticated using (public.eh_participante(conversa_id));

-- só envia quem participa da conversa, como si mesmo, e ainda é amigo do outro;
-- a imagem tem que estar na pasta dessa conversa
drop policy if exists "mensagens: participante amigo envia" on public.mensagens;
create policy "mensagens: participante amigo envia" on public.mensagens
  for insert to authenticated
  with check (
    autor_id = (select auth.uid())
    and public.eh_participante(conversa_id)
    and public.sao_amigos((select auth.uid()), public.outro_participante(conversa_id))
    and (imagem is null or split_part(imagem, '/', 1) = conversa_id::text)
  );

drop policy if exists "notificacoes: dono vê" on public.notificacoes;
create policy "notificacoes: dono vê" on public.notificacoes
  for select to authenticated using (perfil_id = (select auth.uid()));
drop policy if exists "notificacoes: dono marca como lida" on public.notificacoes;
create policy "notificacoes: dono marca como lida" on public.notificacoes
  for update to authenticated using (perfil_id = (select auth.uid())) with check (perfil_id = (select auth.uid()));
drop policy if exists "notificacoes: dono apaga" on public.notificacoes;
create policy "notificacoes: dono apaga" on public.notificacoes
  for delete to authenticated using (perfil_id = (select auth.uid()));

drop policy if exists "chamadas: as duas pessoas veem" on public.chamadas;
create policy "chamadas: as duas pessoas veem" on public.chamadas
  for select to authenticated using ((select auth.uid()) in (de, para));

-- ---------------------------------------------------------------------
--  5. Ações (funções chamadas pelo app com supabase.rpc)
-- ---------------------------------------------------------------------

-- 5.1 enviar pedido de amizade pelo @nick
--     (se a outra pessoa já tinha me pedido, vira amizade na hora)
create or replace function public.enviar_pedido(p_nick text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  alvo uuid;
  existente public.amizades;
begin
  if eu is null then raise exception 'Faça login de novo.' using errcode = 'P0001'; end if;
  select id into alvo from public.perfis where nick = trim(leading '@' from trim(p_nick))::extensions.citext;
  if alvo is null then raise exception 'Não encontramos ninguém com esse @nick.' using errcode = 'P0001'; end if;
  if alvo = eu then raise exception 'Você não pode adicionar a si mesmo.' using errcode = 'P0001'; end if;

  select * into existente from public.amizades
   where least(de, para) = least(eu, alvo) and greatest(de, para) = greatest(eu, alvo);
  if found then
    if existente.status = 'aceita' then raise exception 'Vocês já são amigos.' using errcode = 'P0001'; end if;
    if existente.de = eu then raise exception 'Você já enviou um pedido para essa pessoa.' using errcode = 'P0001'; end if;
    update public.amizades set status = 'aceita', respondido_em = now() where id = existente.id;
    return 'aceito';
  end if;

  insert into public.amizades (de, para) values (eu, alvo);
  return 'enviado';
end $$;

-- 5.2 aceitar ou recusar um pedido recebido
create or replace function public.responder_pedido(p_id uuid, p_aceitar boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_aceitar then
    update public.amizades set status = 'aceita', respondido_em = now()
     where id = p_id and para = auth.uid() and status = 'pendente';
  else
    delete from public.amizades where id = p_id and para = auth.uid() and status = 'pendente';
  end if;
  if not found then raise exception 'Esse pedido não existe mais.' using errcode = 'P0001'; end if;
end $$;

-- 5.3 cancelar um pedido que EU enviei
create or replace function public.cancelar_pedido(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.amizades where id = p_id and de = auth.uid() and status = 'pendente';
  if not found then raise exception 'Esse pedido não existe mais.' using errcode = 'P0001'; end if;
end $$;

-- 5.4 desfazer amizade (o histórico de mensagens fica, mas ninguém envia mais)
create or replace function public.remover_amigo(p_amigo uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.amizades
   where least(de, para) = least(auth.uid(), p_amigo) and greatest(de, para) = greatest(auth.uid(), p_amigo);
  if not found then raise exception 'Vocês não são amigos.' using errcode = 'P0001'; end if;
end $$;

-- 5.5 minha lista: amigos + pedidos recebidos + pedidos enviados
create or replace function public.meus_contatos()
returns table (amizade_id uuid, situacao text, perfil_id uuid, nick text, nome_exibicao text, avatar_url text,
               status_preferido text, numero bigint, desde timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.id,
         case when a.status = 'aceita' then 'amigo' when a.de = auth.uid() then 'enviado' else 'recebido' end,
         p.id, p.nick::text, p.nome_exibicao, p.avatar_url, p.status_preferido, p.numero,
         coalesce(a.respondido_em, a.criado_em)
    from public.amizades a
    join public.perfis p on p.id = case when a.de = auth.uid() then a.para else a.de end
   where auth.uid() in (a.de, a.para)
   order by lower(coalesce(p.nome_exibicao, p.nick::text));
$$;

-- 5.6 abrir (ou criar) a conversa privada com um amigo
create or replace function public.abrir_conversa(p_amigo uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  k text;
  cid uuid;
begin
  if eu is null then raise exception 'Faça login de novo.' using errcode = 'P0001'; end if;
  k := least(eu, p_amigo)::text || ':' || greatest(eu, p_amigo)::text;
  select id into cid from public.conversas where chave = k;
  if cid is null then
    if not public.sao_amigos(eu, p_amigo) then raise exception 'Vocês precisam ser amigos para conversar.' using errcode = 'P0001'; end if;
    insert into public.conversas (chave) values (k) on conflict (chave) do nothing returning id into cid;
    if cid is null then select id into cid from public.conversas where chave = k; end if;
    insert into public.participantes (conversa_id, perfil_id) values (cid, eu), (cid, p_amigo) on conflict do nothing;
  end if;
  return cid;
end $$;

-- 5.7 minhas conversas, com a última mensagem e quantas não li
create or replace function public.minhas_conversas()
returns table (conversa_id uuid, perfil_id uuid, nick text, nome_exibicao text, avatar_url text, status_preferido text,
               ultima_msg_em timestamptz, ultimo_texto text, ultima_imagem boolean, ultimo_autor uuid, nao_lidas int, amigos boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, p.id, p.nick::text, p.nome_exibicao, p.avatar_url, p.status_preferido, c.ultima_msg_em,
         u.texto, u.imagem is not null, u.autor_id,
         (select count(*)::int from public.mensagens m
           where m.conversa_id = c.id and m.autor_id <> auth.uid() and m.criado_em > eu.lido_em),
         public.sao_amigos(auth.uid(), p.id)
    from public.participantes eu
    join public.conversas c on c.id = eu.conversa_id
    join public.participantes o on o.conversa_id = c.id and o.perfil_id <> eu.perfil_id
    join public.perfis p on p.id = o.perfil_id
    left join lateral (select m.texto, m.imagem, m.autor_id from public.mensagens m
                        where m.conversa_id = c.id order by m.criado_em desc limit 1) u on true
   where eu.perfil_id = auth.uid()
   order by c.ultima_msg_em desc;
$$;

-- 5.8 marcar conversa como lida (zera o contador e as notificações dela)
create or replace function public.marcar_conversa_lida(p_conversa uuid)
returns void language sql security definer set search_path = '' as $$
  update public.participantes set lido_em = now() where conversa_id = p_conversa and perfil_id = auth.uid();
  update public.notificacoes set lida_em = now()
   where perfil_id = auth.uid() and tipo = 'mensagem' and lida_em is null and dados ->> 'conversa' = p_conversa::text;
$$;

-- 5.9 notificações com o nome/foto de quem gerou
create or replace function public.minhas_notificacoes(p_limite int default 50)
returns table (id uuid, tipo text, dados jsonb, lida_em timestamptz, criado_em timestamptz,
               autor_id uuid, autor_nick text, autor_nome text, autor_avatar text)
language sql stable security definer set search_path = '' as $$
  select n.id, n.tipo, n.dados, n.lida_em, n.criado_em, p.id, p.nick::text, p.nome_exibicao, p.avatar_url
    from public.notificacoes n
    left join public.perfis p on p.id = (n.dados ->> 'de')::uuid
   where n.perfil_id = auth.uid()
   order by n.criado_em desc
   limit least(greatest(p_limite, 1), 100);
$$;

-- 5.10 começar uma chamada (voz ou vídeo) numa conversa
create or replace function public.iniciar_chamada(p_conversa uuid, p_tipo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  outro uuid;
  cid uuid;
begin
  if not public.eh_participante(p_conversa) then raise exception 'Conversa não encontrada.' using errcode = 'P0001'; end if;
  outro := public.outro_participante(p_conversa);
  if not public.sao_amigos(eu, outro) then raise exception 'Vocês precisam ser amigos para ligar.' using errcode = 'P0001'; end if;
  if p_tipo not in ('voz', 'video') then raise exception 'Tipo de chamada inválido.' using errcode = 'P0001'; end if;
  -- chamadas antigas que ficaram tocando sem resposta viram "perdida"
  update public.chamadas set status = 'perdida', encerrada_em = now()
   where status = 'chamando' and criado_em < now() - interval '60 seconds' and (de in (eu, outro) or para in (eu, outro));
  -- se ficou alguma chamada minha "aberta" (ex.: navegador fechado no meio), ela é encerrada
  update public.chamadas set status = case when status = 'aceita' then 'encerrada' else 'cancelada' end, encerrada_em = now()
   where status in ('chamando', 'aceita') and eu in (de, para);
  insert into public.chamadas (conversa_id, de, para, tipo) values (p_conversa, eu, outro, p_tipo) returning id into cid;
  return cid;
end $$;

-- 5.11 mudar o estado da chamada, respeitando quem pode fazer o quê
create or replace function public.atualizar_chamada(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  c public.chamadas;
begin
  select * into c from public.chamadas where id = p_id and eu in (de, para) for update;
  if not found then raise exception 'Chamada não encontrada.' using errcode = 'P0001'; end if;
  if c.status in ('recusada', 'cancelada', 'perdida', 'encerrada') then return; end if;   -- já acabou

  if p_status = 'aceita' and c.status = 'chamando' and eu = c.para then
    update public.chamadas set status = 'aceita', atendida_em = now() where id = p_id;
  elsif p_status = 'recusada' and c.status = 'chamando' and eu = c.para then
    update public.chamadas set status = 'recusada', encerrada_em = now() where id = p_id;
  elsif p_status = 'cancelada' and c.status = 'chamando' and eu = c.de then
    update public.chamadas set status = 'cancelada', encerrada_em = now() where id = p_id;
  elsif p_status = 'perdida' and c.status = 'chamando' then
    update public.chamadas set status = 'perdida', encerrada_em = now() where id = p_id;
  elsif p_status = 'encerrada' then
    update public.chamadas set status = case when c.status = 'aceita' then 'encerrada' else 'cancelada' end, encerrada_em = now() where id = p_id;
  else
    raise exception 'Ação inválida para esta chamada.' using errcode = 'P0001';
  end if;
end $$;

-- quem pode executar as funções: só usuários logados
do $$
declare f text;
begin
  foreach f in array array[
    'eh_participante(uuid)', 'sao_amigos(uuid, uuid)', 'outro_participante(uuid)', 'pasta_da_minha_conversa(text)',
    'enviar_pedido(text)', 'responder_pedido(uuid, boolean)', 'cancelar_pedido(uuid)', 'remover_amigo(uuid)',
    'meus_contatos()', 'abrir_conversa(uuid)', 'minhas_conversas()', 'marcar_conversa_lida(uuid)',
    'minhas_notificacoes(int)', 'iniciar_chamada(uuid, text)', 'atualizar_chamada(uuid, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------
--  6. Gatilhos: atualizam a conversa e criam as notificações
--     (criadas pelo banco, ninguém consegue forjar notificação para outro)
-- ---------------------------------------------------------------------
create or replace function public.notificar_amizade()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notificacoes (perfil_id, tipo, dados) values (new.para, 'pedido', jsonb_build_object('de', new.de, 'amizade', new.id));
  elsif tg_op = 'UPDATE' and new.status = 'aceita' and old.status = 'pendente' then
    -- avisa quem fez o pedido; e apaga o aviso de "pedido" de quem aceitou
    insert into public.notificacoes (perfil_id, tipo, dados) values (new.de, 'aceito', jsonb_build_object('de', new.para, 'amizade', new.id));
    update public.notificacoes set lida_em = now() where perfil_id = new.para and tipo = 'pedido' and dados ->> 'amizade' = new.id::text and lida_em is null;
  end if;
  return new;
end $$;
drop trigger if exists amizades_notificar on public.amizades;
create trigger amizades_notificar after insert or update on public.amizades
  for each row execute function public.notificar_amizade();

-- pedido recusado/cancelado: some o aviso de "pedido" de quem recebeu
create or replace function public.limpar_aviso_pedido()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notificacoes where tipo = 'pedido' and dados ->> 'amizade' = old.id::text;
  return old;
end $$;
drop trigger if exists amizades_limpar_aviso on public.amizades;
create trigger amizades_limpar_aviso after delete on public.amizades
  for each row execute function public.limpar_aviso_pedido();

create or replace function public.ao_enviar_mensagem()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversas set ultima_msg_em = new.criado_em where id = new.conversa_id;
  update public.participantes set lido_em = new.criado_em where conversa_id = new.conversa_id and perfil_id = new.autor_id;
  insert into public.notificacoes (perfil_id, tipo, dados)
  select perfil_id, 'mensagem', jsonb_build_object('de', new.autor_id, 'conversa', new.conversa_id,
           'previa', case when new.texto is null then '📷 Imagem' else left(new.texto, 90) end)
    from public.participantes where conversa_id = new.conversa_id and perfil_id <> new.autor_id;
  return new;
end $$;
drop trigger if exists mensagens_ao_enviar on public.mensagens;
create trigger mensagens_ao_enviar after insert on public.mensagens
  for each row execute function public.ao_enviar_mensagem();

create or replace function public.notificar_chamada()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.notificacoes (perfil_id, tipo, dados)
    values (new.para, 'chamada', jsonb_build_object('de', new.de, 'chamada', new.id, 'conversa', new.conversa_id, 'tipo', new.tipo));
  elsif new.status in ('perdida', 'cancelada') and old.status = 'chamando' then
    insert into public.notificacoes (perfil_id, tipo, dados)
    values (new.para, 'chamada_perdida', jsonb_build_object('de', new.de, 'chamada', new.id, 'conversa', new.conversa_id, 'tipo', new.tipo));
  end if;
  if tg_op = 'UPDATE' and new.status <> 'chamando' then
    update public.notificacoes set lida_em = coalesce(lida_em, now())
     where perfil_id = new.para and tipo = 'chamada' and dados ->> 'chamada' = new.id::text;
  end if;
  return new;
end $$;
drop trigger if exists chamadas_notificar on public.chamadas;
create trigger chamadas_notificar after insert or update on public.chamadas
  for each row execute function public.notificar_chamada();

-- ---------------------------------------------------------------------
--  7. Tempo real
--  7.1 mudanças nas tabelas (Postgres Changes) — o Realtime respeita o RLS
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['amizades', 'mensagens', 'notificacoes', 'chamadas'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 7.2 canais privados (presença, "digitando…" e sinalização das chamadas)
--     presenca              → qualquer pessoa logada
--     conversa:<id>         → só quem participa da conversa
--     chamada:<id>          → só quem ligou e quem recebeu
create or replace function public.pode_usar_canal(p_topico text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  id_txt text := split_part(p_topico, ':', 2);
begin
  if auth.uid() is null then return false; end if;
  if p_topico = 'presenca' then return true; end if;
  if id_txt !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  if p_topico like 'conversa:%' then return public.eh_participante(id_txt::uuid); end if;
  if p_topico like 'chamada:%' then
    return exists (select 1 from public.chamadas where id = id_txt::uuid and auth.uid() in (de, para));
  end if;
  return false;
end $$;
revoke all on function public.pode_usar_canal(text) from public, anon;
grant execute on function public.pode_usar_canal(text) to authenticated;

drop policy if exists "realtime: receber nos canais permitidos" on realtime.messages;
create policy "realtime: receber nos canais permitidos" on realtime.messages
  for select to authenticated using (public.pode_usar_canal((select realtime.topic())));
drop policy if exists "realtime: enviar nos canais permitidos" on realtime.messages;
create policy "realtime: enviar nos canais permitidos" on realtime.messages
  for insert to authenticated with check (public.pode_usar_canal((select realtime.topic())));

-- ---------------------------------------------------------------------
--  8. Imagens das conversas (Storage) — bucket PRIVADO
--     conversas/<conversa_id>/<arquivo>; só os participantes enviam e veem
--     (o app mostra com links temporários assinados)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('conversas', 'conversas', false, 8388608, array['image/webp', 'image/png', 'image/jpeg', 'image/gif'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "conversas: participante envia imagem" on storage.objects;
create policy "conversas: participante envia imagem" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'conversas' and public.pasta_da_minha_conversa(name));

drop policy if exists "conversas: participante vê imagem" on storage.objects;
create policy "conversas: participante vê imagem" on storage.objects
  for select to authenticated
  using (bucket_id = 'conversas' and public.pasta_da_minha_conversa(name));
