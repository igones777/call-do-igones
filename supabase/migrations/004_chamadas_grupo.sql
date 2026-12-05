-- =====================================================================
--  CALL DO IGONES — 004: chamadas em grupo (até 4 pessoas)
--
--  Cada chamada passa a ter uma lista de participantes. Quem está na
--  chamada pode convidar amigos; cada convidado vê a chamada tocando e
--  pode entrar ou recusar. A chamada só termina quando sobra uma pessoa.
--
--  NÃO É DESTRUTIVA: cria uma tabela nova, troca funções/gatilhos da 003
--  por versões compatíveis e copia as chamadas antigas para o novo
--  formato. Pode rodar mais de uma vez. Rode depois da 003.
-- =====================================================================

create table if not exists public.chamada_participantes (
  chamada_id    uuid not null references public.chamadas (id) on delete cascade,
  perfil_id     uuid not null references public.perfis (id) on delete cascade,
  status        text not null default 'chamando' check (status in ('chamando', 'na_chamada', 'recusou', 'saiu', 'perdida')),
  convidado_por uuid references public.perfis (id) on delete set null,
  criado_em     timestamptz not null default now(),
  entrou_em     timestamptz,
  saiu_em       timestamptz,
  primary key (chamada_id, perfil_id)
);
create index if not exists chamada_participantes_perfil_idx on public.chamada_participantes (perfil_id, status);

-- chamadas antigas (da 003) ganham seus participantes
insert into public.chamada_participantes (chamada_id, perfil_id, status, criado_em, entrou_em, saiu_em)
select id, de, case when status in ('chamando', 'aceita') then 'na_chamada' else 'saiu' end, criado_em, criado_em, encerrada_em from public.chamadas
on conflict do nothing;
insert into public.chamada_participantes (chamada_id, perfil_id, status, convidado_por, criado_em, entrou_em, saiu_em)
select id, para, case status when 'chamando' then 'chamando' when 'aceita' then 'na_chamada' when 'recusada' then 'recusou'
                             when 'encerrada' then 'saiu' else 'perdida' end, de, criado_em, atendida_em, encerrada_em from public.chamadas
on conflict do nothing;

-- ---------------------------------------------------------------------
--  Funções auxiliares
-- ---------------------------------------------------------------------
-- estou (ou fui chamado) nesta chamada?
create or replace function public.participa_da_chamada(p_chamada uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chamada_participantes where chamada_id = p_chamada and perfil_id = auth.uid());
$$;

-- recalcula o estado geral da chamada depois que alguém entra/sai
create or replace function public.recalcular_chamada(p_chamada uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  ativos int; tocando int; c public.chamadas;
begin
  -- convite tocando há mais de 60 s sem resposta vira "perdida"
  update public.chamada_participantes set status = 'perdida', saiu_em = now()
   where chamada_id = p_chamada and status = 'chamando' and criado_em < now() - interval '60 seconds';
  select * into c from public.chamadas where id = p_chamada;
  if not found or c.status in ('recusada', 'cancelada', 'perdida', 'encerrada') then return; end if;
  select count(*) filter (where status = 'na_chamada'), count(*) filter (where status = 'chamando')
    into ativos, tocando from public.chamada_participantes where chamada_id = p_chamada;
  if ativos >= 2 and c.status = 'chamando' then
    update public.chamadas set status = 'aceita', atendida_em = now() where id = p_chamada;
  elsif ativos < 2 and tocando = 0 then
    -- acabou: ninguém mais na linha
    update public.chamadas
       set status = case when c.status = 'aceita' then 'encerrada'
                         when exists (select 1 from public.chamada_participantes where chamada_id = p_chamada and status = 'recusou') then 'recusada'
                         else 'perdida' end,
           encerrada_em = now()
     where id = p_chamada;
    update public.chamada_participantes set status = 'saiu', saiu_em = now() where chamada_id = p_chamada and status = 'na_chamada';
  elsif ativos = 0 then
    -- quem ligou saiu antes de alguém atender: cancela para todos
    update public.chamada_participantes set status = 'perdida', saiu_em = now() where chamada_id = p_chamada and status = 'chamando';
    update public.chamadas set status = 'cancelada', encerrada_em = now() where id = p_chamada;
  end if;
end $$;

-- ---------------------------------------------------------------------
--  Regras de acesso
-- ---------------------------------------------------------------------
alter table public.chamada_participantes enable row level security;
revoke all on public.chamada_participantes from anon;
revoke insert, update, delete on public.chamada_participantes from authenticated;
grant select on public.chamada_participantes to authenticated;

drop policy if exists "chamada_participantes: quem está na chamada vê" on public.chamada_participantes;
create policy "chamada_participantes: quem está na chamada vê" on public.chamada_participantes
  for select to authenticated using (public.participa_da_chamada(chamada_id));

drop policy if exists "chamadas: as duas pessoas veem" on public.chamadas;
drop policy if exists "chamadas: participantes veem" on public.chamadas;
create policy "chamadas: participantes veem" on public.chamadas
  for select to authenticated using ((select auth.uid()) in (de, para) or public.participa_da_chamada(id));

-- canal privado chamada:<id> → só quem está tocando ou na chamada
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
    return exists (select 1 from public.chamada_participantes
                    where chamada_id = id_txt::uuid and perfil_id = auth.uid() and status in ('chamando', 'na_chamada'));
  end if;
  return false;
end $$;

-- ---------------------------------------------------------------------
--  Ações
-- ---------------------------------------------------------------------
-- começar: igual à 003, mas quem já estava em outra chamada sai dela
-- (sem derrubar os outros participantes)
create or replace function public.iniciar_chamada(p_conversa uuid, p_tipo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  outro uuid;
  cid uuid;
  antiga uuid;
begin
  if not public.eh_participante(p_conversa) then raise exception 'Conversa não encontrada.' using errcode = 'P0001'; end if;
  outro := public.outro_participante(p_conversa);
  if not public.sao_amigos(eu, outro) then raise exception 'Vocês precisam ser amigos para ligar.' using errcode = 'P0001'; end if;
  if p_tipo not in ('voz', 'video') then raise exception 'Tipo de chamada inválido.' using errcode = 'P0001'; end if;
  for antiga in
    update public.chamada_participantes set status = case when status = 'chamando' then 'perdida' else 'saiu' end, saiu_em = now()
     where perfil_id = eu and status in ('chamando', 'na_chamada') returning chamada_id
  loop perform public.recalcular_chamada(antiga); end loop;
  insert into public.chamadas (conversa_id, de, para, tipo) values (p_conversa, eu, outro, p_tipo) returning id into cid;
  insert into public.chamada_participantes (chamada_id, perfil_id, status, entrou_em) values (cid, eu, 'na_chamada', now());
  insert into public.chamada_participantes (chamada_id, perfil_id, status, convidado_por) values (cid, outro, 'chamando', eu);
  return cid;
end $$;

-- chamar mais um amigo para a chamada em andamento (até 4 pessoas)
create or replace function public.convidar_para_chamada(p_chamada uuid, p_amigo uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); c public.chamadas;
begin
  select * into c from public.chamadas where id = p_chamada;
  if not found or c.status not in ('chamando', 'aceita') then raise exception 'Essa chamada já terminou.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.chamada_participantes where chamada_id = p_chamada and perfil_id = eu and status = 'na_chamada') then
    raise exception 'Você não está nessa chamada.' using errcode = 'P0001'; end if;
  if not public.sao_amigos(eu, p_amigo) then raise exception 'Só dá para chamar amigos.' using errcode = 'P0001'; end if;
  if (select count(*) from public.chamada_participantes where chamada_id = p_chamada and status in ('chamando', 'na_chamada') and perfil_id <> p_amigo) >= 4 then
    raise exception 'A chamada já está cheia (máximo de 4 pessoas).' using errcode = 'P0001'; end if;
  insert into public.chamada_participantes (chamada_id, perfil_id, status, convidado_por)
  values (p_chamada, p_amigo, 'chamando', eu)
  on conflict (chamada_id, perfil_id) do update
     set status = 'chamando', convidado_por = eu, criado_em = now(), entrou_em = null, saiu_em = null
   where public.chamada_participantes.status not in ('chamando', 'na_chamada');
end $$;

-- atender (entrar)
create or replace function public.entrar_na_chamada(p_chamada uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); antiga uuid;
begin
  if not exists (select 1 from public.chamada_participantes cp join public.chamadas c on c.id = cp.chamada_id
                  where cp.chamada_id = p_chamada and cp.perfil_id = eu and cp.status in ('chamando', 'na_chamada')
                    and c.status in ('chamando', 'aceita')) then
    raise exception 'Essa chamada não está mais disponível.' using errcode = 'P0001';
  end if;
  -- sai de qualquer outra chamada antes
  for antiga in
    update public.chamada_participantes set status = 'saiu', saiu_em = now()
     where perfil_id = eu and status = 'na_chamada' and chamada_id <> p_chamada returning chamada_id
  loop perform public.recalcular_chamada(antiga); end loop;
  update public.chamada_participantes set status = 'na_chamada', entrou_em = coalesce(entrou_em, now())
   where chamada_id = p_chamada and perfil_id = eu;
  perform public.recalcular_chamada(p_chamada);
end $$;

-- recusar um convite que está tocando
create or replace function public.recusar_chamada(p_chamada uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.chamada_participantes set status = 'recusou', saiu_em = now()
   where chamada_id = p_chamada and perfil_id = auth.uid() and status = 'chamando';
  perform public.recalcular_chamada(p_chamada);
end $$;

-- sair (desligar) — se sobrar só uma pessoa, a chamada termina
create or replace function public.sair_da_chamada(p_chamada uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.chamada_participantes set status = case when status = 'chamando' then 'perdida' else 'saiu' end, saiu_em = now()
   where chamada_id = p_chamada and perfil_id = auth.uid() and status in ('chamando', 'na_chamada');
  perform public.recalcular_chamada(p_chamada);
end $$;

-- compatibilidade: a função da 003 continua existindo e usa as novas regras
create or replace function public.atualizar_chamada(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.participa_da_chamada(p_id) then raise exception 'Chamada não encontrada.' using errcode = 'P0001'; end if;
  if p_status = 'aceita' then perform public.entrar_na_chamada(p_id);
  elsif p_status = 'recusada' then perform public.recusar_chamada(p_id);
  elsif p_status in ('cancelada', 'encerrada', 'perdida') then perform public.sair_da_chamada(p_id);
  else raise exception 'Ação inválida para esta chamada.' using errcode = 'P0001'; end if;
end $$;

-- participantes da chamada com nome e foto
create or replace function public.participantes_da_chamada(p_chamada uuid)
returns table (perfil_id uuid, status text, nick text, nome_exibicao text, avatar_url text, convidado_por uuid)
language sql stable security definer set search_path = '' as $$
  select cp.perfil_id, cp.status, p.nick::text, p.nome_exibicao, p.avatar_url, cp.convidado_por
    from public.chamada_participantes cp join public.perfis p on p.id = cp.perfil_id
   where cp.chamada_id = p_chamada and public.participa_da_chamada(p_chamada)
   order by cp.criado_em;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'participa_da_chamada(uuid)', 'recalcular_chamada(uuid)', 'convidar_para_chamada(uuid, uuid)', 'entrar_na_chamada(uuid)',
    'recusar_chamada(uuid)', 'sair_da_chamada(uuid)', 'participantes_da_chamada(uuid)', 'pode_usar_canal(text)',
    'iniciar_chamada(uuid, text)', 'atualizar_chamada(uuid, text)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
-- recalcular é interno (só chamado pelas outras funções)
revoke execute on function public.recalcular_chamada(uuid) from authenticated;

-- ---------------------------------------------------------------------
--  Notificações: agora por participante (quem é chamado recebe o aviso)
-- ---------------------------------------------------------------------
create or replace function public.notificar_chamada()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- a 003 avisava pela tabela chamadas; agora quem avisa é chamada_participantes.
  -- aqui só apagamos o "te ligou" quando a chamada termina
  if tg_op = 'UPDATE' and new.status in ('recusada', 'cancelada', 'perdida', 'encerrada') then
    update public.notificacoes set lida_em = coalesce(lida_em, now())
     where tipo = 'chamada' and dados ->> 'chamada' = new.id::text and lida_em is null;
  end if;
  return new;
end $$;

create or replace function public.notificar_participante()
returns trigger language plpgsql security definer set search_path = '' as $$
declare c public.chamadas;
begin
  select * into c from public.chamadas where id = new.chamada_id;
  if new.status = 'chamando' and (tg_op = 'INSERT' or old.status <> 'chamando') then
    insert into public.notificacoes (perfil_id, tipo, dados)
    values (new.perfil_id, 'chamada', jsonb_build_object('de', coalesce(new.convidado_por, c.de), 'chamada', c.id, 'conversa', c.conversa_id, 'tipo', c.tipo));
  elsif tg_op = 'UPDATE' and old.status = 'chamando' and new.status = 'perdida' then
    insert into public.notificacoes (perfil_id, tipo, dados)
    values (new.perfil_id, 'chamada_perdida', jsonb_build_object('de', coalesce(new.convidado_por, c.de), 'chamada', c.id, 'conversa', c.conversa_id, 'tipo', c.tipo));
  end if;
  if tg_op = 'UPDATE' and old.status = 'chamando' and new.status <> 'chamando' then
    update public.notificacoes set lida_em = coalesce(lida_em, now())
     where perfil_id = new.perfil_id and tipo = 'chamada' and dados ->> 'chamada' = new.chamada_id::text and lida_em is null;
  end if;
  return new;
end $$;
drop trigger if exists chamada_participantes_notificar on public.chamada_participantes;
create trigger chamada_participantes_notificar after insert or update on public.chamada_participantes
  for each row execute function public.notificar_participante();

-- tempo real para a nova tabela
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chamada_participantes') then
    alter publication supabase_realtime add table public.chamada_participantes;
  end if;
end $$;
