-- Sorteio DPL no Supabase: tabelas, segurança e as ações do painel.
-- Rode este arquivo inteiro no SQL Editor do Supabase. Depois rode supabase/padrao.sql.
-- Pode rodar de novo sem perder dados (só recria as funções).

create extension if not exists pgcrypto with schema extensions;
create extension if not exists unaccent with schema extensions;

/* ---------------- tabelas ---------------- */
-- Uma linha só: configurações, o que o telão mostra e um contador que avisa as telas.
create table if not exists public.estado (
  id int primary key default 1 check (id = 1),
  config jsonb not null default '{"titulo":"Sorteio DPL Construções","naoRepetir":true,"mostrarChapa":true,"duracao":6}',
  live jsonb not null default '{"status":"parado","seq":0}',
  versao bigint not null default 0
);
insert into public.estado (id) values (1) on conflict do nothing;

create table if not exists public.participantes (
  id text primary key,
  nome text not null,
  chapa text not null default '',
  funcao text not null default '',
  setor text not null default '',
  base text not null default '',
  ativo boolean not null default true,
  pos bigint generated always as identity
);

create table if not exists public.premios (
  id text primary key,
  nome text not null,
  qtd int not null default 1,
  base text not null default '',
  ordem int not null default 0
);

create table if not exists public.resultados (
  id text primary key,
  participante_id text not null,
  nome text not null,
  chapa text not null default '',
  base text not null default '',
  premio_id text not null,
  premio text not null,
  em bigint not null,
  anulado boolean not null default false
);

-- Dados usados pelo botão "Restaurar padrão" (preenchido por padrao.sql).
create table if not exists public.padrao (
  id int primary key default 1 check (id = 1),
  dados jsonb not null
);

-- Quem pode usar o painel.
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

/* ---------------- segurança ---------------- */
-- Ninguém lê nem escreve as tabelas direto: tudo passa pelas funções abaixo.
-- A única exceção é ler a linha "estado", para o tempo real avisar as telas.
alter table public.estado enable row level security;
alter table public.participantes enable row level security;
alter table public.premios enable row level security;
alter table public.resultados enable row level security;
alter table public.padrao enable row level security;
alter table public.admins enable row level security;

drop policy if exists "estado leitura publica" on public.estado;
create policy "estado leitura publica" on public.estado for select to anon, authenticated using (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'estado'
  ) then
    alter publication supabase_realtime add table public.estado;
  end if;
end $$;

/* ---------------- apoio ---------------- */
create or replace function public._agora() returns bigint
language sql volatile set search_path = '' as $$
  select (extract(epoch from clock_timestamp()) * 1000)::bigint
$$;

create or replace function public._limpa(s text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(coalesce(s, ''), '\s+', ' ', 'g'))
$$;

create or replace function public._norm(s text) returns text
language sql stable set search_path = '' as $$
  select lower(extensions.unaccent(public._limpa(s)))
$$;

create or replace function public._uid(prefixo text) returns text
language sql volatile set search_path = '' as $$
  select prefixo || encode(extensions.gen_random_bytes(8), 'hex')
$$;

-- Número aleatório criptográfico entre 0 e n-1.
create or replace function public._aleatorio(n int) returns int
language sql volatile set search_path = '' as $$
  select (('x' || encode(extensions.gen_random_bytes(6), 'hex'))::bit(48)::bigint % n)::int
$$;

create or replace function public.sou_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

-- O telão mostra "revelado" quando o tempo de suspense acaba.
create or replace function public._live_atual(l jsonb) returns jsonb
language sql volatile set search_path = '' as $$
  select case
    when l->>'status' = 'girando'
      and public._agora() > (l->>'seq')::bigint + coalesce((l->>'duracao')::bigint, 6000) + 300
    then l || '{"status":"revelado"}'
    else l
  end
$$;

-- Início de toda ação do painel: confere o login e trava o estado (uma ação por vez).
create or replace function public._inicio() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sou_admin() then
    raise exception 'Sessão expirada ou sem login. Entre de novo no painel.';
  end if;
  perform 1 from public.estado where id = 1 for update;
end $$;

-- Fim de toda ação: avisa as telas.
create or replace function public._fim() returns void
language sql security definer set search_path = '' as $$
  update public.estado set versao = versao + 1 where id = 1
$$;

create or replace function public._validos_do_premio(id_premio text) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.resultados r where r.premio_id = id_premio and not r.anulado
$$;

/* ---------------- leitura ---------------- */
-- Tudo o que as telas precisam. Função e setor dos participantes só vão para o painel.
create or replace function public.ler_estado() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  adm boolean := public.sou_admin();
  e public.estado;
begin
  select * into e from public.estado where id = 1;
  return jsonb_build_object(
    'config', e.config,
    'live', public._live_atual(e.live),
    'versao', e.versao,
    'agora', public._agora(),
    'participantes', coalesce((
      select jsonb_agg(
        case when adm
          then jsonb_build_object('id', id, 'nome', nome, 'chapa', chapa, 'funcao', funcao, 'setor', setor, 'base', base, 'ativo', ativo)
          else jsonb_build_object('id', id, 'nome', nome, 'chapa', chapa, 'base', base, 'ativo', ativo)
        end order by pos)
      from public.participantes), '[]'),
    'premios', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'qtd', qtd, 'base', base, 'ordem', ordem) order by ordem)
      from public.premios), '[]'),
    'resultados', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'participanteId', participante_id, 'nome', nome, 'chapa', chapa, 'base', base,
        'premioId', premio_id, 'premio', premio, 'em', em, 'anulado', anulado) order by em)
      from public.resultados), '[]')
  );
end $$;

/* ---------------- sorteio ---------------- */
create or replace function public.sortear(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.estado;
  pz public.premios;
  w public.participantes;
  n int;
  nao_repetir boolean;
  agora bigint;
  dur bigint;
  rid text;
begin
  perform public._inicio();
  select * into e from public.estado where id = 1;
  if public._live_atual(e.live)->>'status' = 'girando' then
    raise exception 'Já há um sorteio em andamento.';
  end if;
  select * into pz from public.premios where id = dados->>'premioId';
  if pz.id is null then raise exception 'Prêmio não encontrado.'; end if;
  if pz.qtd - public._validos_do_premio(pz.id) <= 0 then
    raise exception 'Todas as unidades deste prêmio já foram sorteadas.';
  end if;

  nao_repetir := coalesce((e.config->>'naoRepetir')::boolean, true);
  select count(*) into n from public.participantes p
    where p.ativo and (pz.base = '' or p.base = pz.base)
      and not (nao_repetir and exists (select 1 from public.resultados r where r.participante_id = p.id and not r.anulado));
  if n = 0 then raise exception 'Ninguém disponível para este prêmio.'; end if;
  select * into w from public.participantes p
    where p.ativo and (pz.base = '' or p.base = pz.base)
      and not (nao_repetir and exists (select 1 from public.resultados r where r.participante_id = p.id and not r.anulado))
    order by p.pos
    offset public._aleatorio(n) limit 1;

  agora := public._agora();
  dur := least(20, greatest(2, coalesce((e.config->>'duracao')::numeric, 6))) * 1000;
  rid := public._uid('r');
  insert into public.resultados (id, participante_id, nome, chapa, base, premio_id, premio, em)
    values (rid, w.id, w.nome, w.chapa, w.base, pz.id, pz.nome, agora);
  update public.estado set live = jsonb_build_object(
    'status', 'girando', 'resultadoId', rid, 'premio', pz.nome, 'nome', w.nome,
    'chapa', w.chapa, 'base', w.base, 'duracao', dur, 'seq', agora)
  where id = 1;
  perform public._fim();
  return '{}';
end $$;

create or replace function public.anular(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r public.resultados;
begin
  perform public._inicio();
  update public.resultados set anulado = true where id = dados->>'id' returning * into r;
  if r.id is null then raise exception 'Resultado não encontrado.'; end if;
  if coalesce((dados->>'ausente')::boolean, true) then
    update public.participantes set ativo = false where id = r.participante_id;
  end if;
  perform public._fim();
  return '{}';
end $$;

create or replace function public.limpar_telao(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  update public.estado set live = jsonb_build_object('status', 'parado', 'seq', public._agora()) where id = 1;
  perform public._fim();
  return '{}';
end $$;

create or replace function public.zerar_resultados(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  delete from public.resultados where true;
  update public.estado set live = jsonb_build_object('status', 'parado', 'seq', public._agora()) where id = 1;
  perform public._fim();
  return '{}';
end $$;

/* ---------------- participantes ---------------- */
create or replace function public.participante_add(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  if public._limpa(dados->>'nome') = '' then raise exception 'Informe o nome.'; end if;
  insert into public.participantes (id, nome, chapa, funcao, setor, base, ativo) values (
    public._uid('p'), upper(public._limpa(dados->>'nome')), public._limpa(dados->>'chapa'),
    public._limpa(dados->>'funcao'), public._limpa(dados->>'setor'), public._limpa(dados->>'base'),
    coalesce((dados->>'ativo')::boolean, true));
  perform public._fim();
  return '{}';
end $$;

create or replace function public.participante_toggle(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  update public.participantes set ativo = not ativo where id = dados->>'id';
  perform public._fim();
  return '{}';
end $$;

create or replace function public.participante_remove(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  delete from public.participantes where id = dados->>'id';
  perform public._fim();
  return '{}';
end $$;

create or replace function public.participante_clear(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  delete from public.participantes where true;
  perform public._fim();
  return '{}';
end $$;

create or replace function public.participante_import(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  nome text;
  chapa text;
  chave text;
  vistos text[];
  n int := 0;
begin
  perform public._inicio();
  if dados->>'modo' = 'replace' then
    delete from public.participantes where true;
  end if;
  select coalesce(array_agg(
    case when p.chapa <> '' then 'c' || p.chapa || '|' else 'n' end || public._norm(p.nome)), '{}')
    into vistos from public.participantes p;
  for item in select * from jsonb_array_elements(coalesce(dados->'lista', '[]')) loop
    nome := upper(public._limpa(item->>'nome'));
    continue when nome = '';
    chapa := public._limpa(item->>'chapa');
    chave := case when chapa <> '' then 'c' || chapa || '|' else 'n' end || public._norm(nome);
    continue when chave = any (vistos);
    vistos := vistos || chave;
    insert into public.participantes (id, nome, chapa, funcao, setor, base, ativo) values (
      public._uid('p'), nome, chapa, public._limpa(item->>'funcao'), public._limpa(item->>'setor'),
      public._limpa(item->>'base'), coalesce((item->>'ativo')::boolean, true));
    n := n + 1;
  end loop;
  perform public._fim();
  return jsonb_build_object('importados', n);
end $$;

/* ---------------- prêmios ---------------- */
create or replace function public.premio_import(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  item jsonb;
  nome text;
  qtd int;
  n int := 0;
begin
  perform public._inicio();
  for item in select * from jsonb_array_elements(coalesce(dados->'lista', '[]')) loop
    nome := public._limpa(item->>'nome');
    continue when nome = '';
    qtd := greatest(1, coalesce(nullif(substring(item->>'qtd' from '^\s*-?\d+'), '')::int, 1));
    insert into public.premios (id, nome, qtd, base, ordem) values (
      public._uid('g'), nome, qtd, public._limpa(item->>'base'),
      (select coalesce(max(ordem), 0) + 1 from public.premios));
    n := n + 1;
  end loop;
  perform public._fim();
  return jsonb_build_object('importados', n);
end $$;

create or replace function public.premio_update(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.premios;
  q int;
  usados int;
  novo text;
begin
  perform public._inicio();
  select * into p from public.premios where id = dados->>'id';
  if p.id is null then raise exception 'Prêmio não encontrado.'; end if;
  if dados ? 'nome' and public._limpa(dados->>'nome') = '' then raise exception 'Informe o nome do prêmio.'; end if;
  if dados ? 'qtd' then
    q := greatest(1, coalesce(nullif(substring(dados->>'qtd' from '^\s*-?\d+'), '')::int, 1));
    usados := public._validos_do_premio(p.id);
    if q < usados then
      raise exception 'Já foram sorteadas % unidade(s) deste prêmio. A quantidade não pode ser menor.', usados;
    end if;
    update public.premios set qtd = q where id = p.id;
  end if;
  if dados ? 'nome' and public._limpa(dados->>'nome') <> p.nome then
    novo := public._limpa(dados->>'nome');
    update public.premios set nome = novo where id = p.id;
    -- corrige o nome também nos resultados e no telão
    update public.resultados set premio = novo where premio_id = p.id;
    update public.estado set live = live || jsonb_build_object('premio', novo)
      where id = 1 and live->>'resultadoId' in (select id from public.resultados where premio_id = p.id);
  end if;
  if dados ? 'base' then
    update public.premios set base = public._limpa(dados->>'base') where id = p.id;
  end if;
  perform public._fim();
  return '{}';
end $$;

create or replace function public.premio_move(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ids text[];
  i int;
  j int;
  t text;
begin
  perform public._inicio();
  select array_agg(id order by ordem, id) into ids from public.premios;
  i := array_position(ids, dados->>'id');
  if i is not null then
    j := i + case when coalesce((dados->>'dir')::int, 1) < 0 then -1 else 1 end;
    if j between 1 and array_length(ids, 1) then
      t := ids[i]; ids[i] := ids[j]; ids[j] := t;
      update public.premios p set ordem = x.k from unnest(ids) with ordinality as x(id, k) where p.id = x.id;
    end if;
  end if;
  perform public._fim();
  return '{}';
end $$;

create or replace function public.premio_remove(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  delete from public.premios where id = dados->>'id';
  perform public._fim();
  return '{}';
end $$;

/* ---------------- configurações ---------------- */
create or replace function public.config_save(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  update public.estado set config = jsonb_build_object(
    'titulo', coalesce(nullif(public._limpa(dados->>'titulo'), ''), 'Sorteio DPL Construções'),
    'naoRepetir', coalesce((dados->>'naoRepetir')::boolean, true),
    'mostrarChapa', coalesce((dados->>'mostrarChapa')::boolean, true),
    'duracao', least(20, greatest(2, coalesce(nullif(dados->>'duracao', '')::numeric, 6))))
  where id = 1;
  perform public._fim();
  return '{}';
end $$;

-- Troca tudo pelos dados da tabela "padrao". Usada pelo painel e pelo padrao.sql.
create or replace function public._carregar_padrao() returns void
language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  select dados into d from public.padrao where id = 1;
  if d is null then raise exception 'Dados padrão não encontrados. Rode supabase/padrao.sql.'; end if;
  delete from public.resultados where true;
  delete from public.participantes where true;
  delete from public.premios where true;
  insert into public.participantes (id, nome, chapa, funcao, setor, base, ativo)
    select v->>'id', v->>'nome', coalesce(v->>'chapa', ''), coalesce(v->>'funcao', ''),
           coalesce(v->>'setor', ''), coalesce(v->>'base', ''), coalesce((v->>'ativo')::boolean, true)
    from jsonb_array_elements(coalesce(d->'participantes', '[]')) with ordinality as x(v, k)
    order by k;
  insert into public.premios (id, nome, qtd, base, ordem)
    select x.id, x.nome, coalesce(x.qtd, 1), coalesce(x.base, ''), coalesce(x.ordem, 0)
    from jsonb_to_recordset(coalesce(d->'premios', '[]')) as x(id text, nome text, qtd int, base text, ordem int);
  update public.estado set
    config = coalesce(d->'config', config),
    live = jsonb_build_object('status', 'parado', 'seq', public._agora())
  where id = 1;
  update public.estado set versao = versao + 1 where id = 1;
end $$;

create or replace function public.restaurar_padrao(dados jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._inicio();
  perform public._carregar_padrao();
  return '{}';
end $$;

/* ---------------- permissões das funções ---------------- */
-- Funções de apoio (começam com _) não podem ser chamadas pelo site.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      '_agora', '_limpa', '_norm', '_uid', '_aleatorio', '_live_atual', '_inicio', '_fim',
      '_validos_do_premio', '_carregar_padrao', 'ler_estado', 'sou_admin', 'sortear', 'anular',
      'limpar_telao', 'zerar_resultados', 'participante_add', 'participante_toggle',
      'participante_remove', 'participante_clear', 'participante_import', 'premio_import',
      'premio_update', 'premio_move', 'premio_remove', 'config_save', 'restaurar_padrao')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if left(f.proname, 1) <> '_' then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end $$;
