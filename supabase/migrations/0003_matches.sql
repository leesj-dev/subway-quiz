-- 멀티플레이를 새로 짠다.
--
-- 예전에는 브라우저가 rooms / players / claims 표를 직접 고쳤다. 그래서 누구나 남의 방을
-- 지우거나 점수를 바꿀 수 있었고, 방장이 나가면 방이 사라졌고, 새로고침하면 판이 날아갔다.
--
-- 이제 표는 밖에서 읽지도 쓰지도 못한다. 모든 일은 아래 match_* 함수로만 하고,
-- 함수마다 방 한 줄을 먼저 잠그므로 두 사람이 동시에 눌러도 차례대로 처리된다.
-- 응답은 언제나 그 방의 전체 상태라서, 클라이언트는 받은 것으로 갈아 끼우기만 하면 된다.
--
-- 옛 표(rooms / players / claims)는 건드리지 않는다. 새 앱을 배포하기 전까지
-- 지금 떠 있는 앱이 계속 쓰기 때문이다. 배포한 뒤에 지우면 된다.

create schema if not exists private;

create table public.matches (
  code        text        primary key check (code ~ '^[A-Z]{6}$'),
  host_id     uuid        not null,
  mode        text        not null default 'territory' check (mode in ('territory', 'versus')),
  region      text        not null check (char_length(region) between 1 and 20),
  lines       text[]      not null default '{}' check (cardinality(lines) <= 60),
  minutes     int         not null check (minutes between 1 and 99),
  show_marks  boolean     not null default true,
  status      text        not null default 'lobby' check (status in ('lobby', 'playing')),
  -- 몇 번째 판인지. 답안에 함께 적어 두므로 지난 판의 답안이 새 판에 섞이지 않는다.
  round       int         not null default 0,
  -- 이번 판의 역 수. 다 차면 시간이 남아도 끝낸다.
  total       int         not null default 0,
  starts_at   timestamptz,
  ends_at     timestamptz,
  created_at  timestamptz not null default now()
);

create table public.match_players (
  match_code  text        not null references public.matches(code) on delete cascade,
  id          uuid        not null,
  -- 본인만 아는 값. id는 모두에게 보이므로 이것으로 본인인지 가린다.
  secret      uuid        not null,
  name        text        not null check (char_length(name) between 1 and 12),
  -- 색을 정하는 자리 번호.
  seat        int         not null check (seat between 0 and 5),
  joined_at   timestamptz not null default now(),
  seen_at     timestamptz not null default now(),
  -- 판 도중에 나간 사람은 결과에 남아야 하므로 지우지 않고 표시만 한다.
  left_at     timestamptz,
  primary key (match_code, id),
  unique (match_code, seat)
);

create table public.match_answers (
  match_code  text        not null references public.matches(code) on delete cascade,
  round       int         not null,
  station     text        not null check (char_length(station) between 1 and 40),
  player_id   uuid        not null,
  lines       text[]      not null,
  created_at  timestamptz not null default now(),
  primary key (match_code, round, station, player_id)
);

alter table public.matches       enable row level security;
alter table public.match_players enable row level security;
alter table public.match_answers enable row level security;
revoke all on public.matches, public.match_players, public.match_answers from anon, authenticated;

-- ── 안에서만 쓰는 함수 ────────────────────────────────────────────────────

create function private.epoch_ms(p_at timestamptz)
returns bigint language sql immutable set search_path = ''
as $$ select (extract(epoch from p_at) * 1000)::bigint $$;

/* 방의 전체 상태. 대결에서는 남의 답안을 보내지 않는다. */
create function private.match_snapshot(p_code text, p_player uuid)
returns jsonb language sql volatile set search_path = ''
as $$
  select jsonb_build_object(
    'now',       private.epoch_ms(clock_timestamp()),
    'code',      m.code,
    'hostId',    m.host_id,
    'mode',      m.mode,
    'region',    m.region,
    'lines',     to_jsonb(m.lines),
    'minutes',   m.minutes,
    'showMarks', m.show_marks,
    'status',    m.status,
    'round',     m.round,
    'startsAt',  private.epoch_ms(m.starts_at),
    'endsAt',    private.epoch_ms(m.ends_at),
    'players', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',     p.id,
        'name',   p.name,
        'seat',   p.seat,
        'left',   p.left_at is not null,
        'online', p.left_at is null and p.seen_at > clock_timestamp() - interval '15 seconds',
        'score', (
          select count(*) from public.match_answers a
          where a.match_code = m.code and a.round = m.round and a.player_id = p.id
        )
      ) order by p.joined_at, p.seat), '[]'::jsonb)
      from public.match_players p where p.match_code = m.code
    ),
    'answers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'station', a.station, 'player', a.player_id, 'lines', to_jsonb(a.lines)
      ) order by a.created_at), '[]'::jsonb)
      from public.match_answers a
      where a.match_code = m.code and a.round = m.round and m.status = 'playing'
        and (m.mode = 'territory' or a.player_id = p_player)
    )
  )
  from public.matches m where m.code = p_code
$$;

/* 방장이 없으면 남은 사람 가운데 가장 먼저 들어온 사람에게 넘긴다. */
create function private.match_ensure_host(p_code text)
returns void language plpgsql set search_path = ''
as $$
declare
  v_next uuid;
begin
  if exists (
    select 1 from public.matches m join public.match_players p
      on p.match_code = m.code and p.id = m.host_id
    where m.code = p_code and p.left_at is null
      and p.seen_at > clock_timestamp() - interval '20 seconds'
  ) then
    return;
  end if;

  select p.id into v_next from public.match_players p
  where p.match_code = p_code and p.left_at is null
  order by p.seen_at > clock_timestamp() - interval '15 seconds' desc, p.joined_at, p.seat
  limit 1;

  if v_next is not null then
    update public.matches set host_id = v_next where code = p_code;
  end if;
end;
$$;

/* 방을 잠그고, 부른 사람이 그 방의 본인인지 확인하고, 접속 시각을 남긴다. */
create function private.match_enter(p_code text, p_player uuid, p_secret uuid)
returns public.matches language plpgsql set search_path = ''
as $$
declare
  v_match public.matches;
begin
  select * into v_match from public.matches where code = p_code for update;
  if not found then
    raise exception 'match_gone';
  end if;

  update public.match_players set seen_at = clock_timestamp()
  where match_code = p_code and id = p_player and secret = p_secret and left_at is null;
  if not found then
    raise exception 'not_in_match';
  end if;

  return v_match;
end;
$$;

create function private.match_require_host(p_match public.matches, p_player uuid)
returns void language plpgsql set search_path = ''
as $$
begin
  if p_match.host_id <> p_player then
    raise exception 'not_host';
  end if;
end;
$$;

-- ── 앱이 부르는 함수 ──────────────────────────────────────────────────────

create function public.match_create(
  p_player uuid, p_secret uuid, p_name text,
  p_region text, p_lines text[], p_minutes int, p_show_marks boolean
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  -- I와 O는 1, 0과 헷갈려서 뺀다.
  c_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_code text;
begin
  -- 아무도 없는 묵은 방을 치운다.
  delete from public.matches m
  where m.created_at < now() - interval '1 hour'
    and not exists (
      select 1 from public.match_players p
      where p.match_code = m.code and p.seen_at > now() - interval '1 hour'
    );

  loop
    select string_agg(substr(c_letters, 1 + floor(random() * 24)::int, 1), '')
      into v_code from generate_series(1, 6);
    insert into public.matches (code, host_id, region, lines, minutes, show_marks)
    values (v_code, p_player, p_region, p_lines, p_minutes, p_show_marks)
    on conflict (code) do nothing;
    exit when found;
  end loop;

  insert into public.match_players (match_code, id, secret, name, seat)
  values (v_code, p_player, p_secret, p_name, 0);

  return private.match_snapshot(v_code, p_player);
end;
$$;

/* 참가. 나갔거나 끊겼던 사람이 다시 들어올 때도 쓴다. */
create function public.match_join(p_code text, p_player uuid, p_secret uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_seat int;
begin
  perform 1 from public.matches where code = p_code for update;
  if not found then
    raise exception 'match_gone';
  end if;

  update public.match_players
  set name = p_name, left_at = null, seen_at = clock_timestamp()
  where match_code = p_code and id = p_player and secret = p_secret;

  if not found then
    -- 창을 닫고 가 버린 사람이 자리를 차지하고 있지 않게 한다.
    delete from public.match_players p using public.matches m
    where m.code = p_code and m.status = 'lobby' and p.match_code = m.code
      and p.seen_at < clock_timestamp() - interval '60 seconds';

    select s into v_seat from generate_series(0, 5) s
    where not exists (
      select 1 from public.match_players p where p.match_code = p_code and p.seat = s
    )
    order by s limit 1;
    if v_seat is null then
      raise exception 'match_full';
    end if;
    insert into public.match_players (match_code, id, secret, name, seat, joined_at, seen_at)
    values (p_code, p_player, p_secret, p_name, v_seat, clock_timestamp(), clock_timestamp());
  end if;

  perform private.match_ensure_host(p_code);
  return private.match_snapshot(p_code, p_player);
end;
$$;

/* 몇 초마다 부른다. 살아 있다고 알리면서 최신 상태를 받아 간다. */
create function public.match_sync(p_code text, p_player uuid, p_secret uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
begin
  -- 창을 닫고 가 버린 사람. 판 도중이면 돌아올 수 있으니 대기실에서만 치운다.
  if v_match.status = 'lobby' then
    delete from public.match_players
    where match_code = p_code and seen_at < clock_timestamp() - interval '60 seconds';
  end if;
  perform private.match_ensure_host(p_code);
  return private.match_snapshot(p_code, p_player);
end;
$$;

create function public.match_configure(
  p_code text, p_player uuid, p_secret uuid,
  p_mode text, p_region text, p_lines text[], p_minutes int, p_show_marks boolean
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
begin
  perform private.match_require_host(v_match, p_player);
  if v_match.status = 'lobby' then
    update public.matches
    set mode = p_mode, region = p_region, lines = p_lines,
        minutes = p_minutes, show_marks = p_show_marks
    where code = p_code;
  end if;
  return private.match_snapshot(p_code, p_player);
end;
$$;

/* 시작. 설정을 함께 받아서, 방장이 보고 있던 그대로 시작한다. */
create function public.match_start(
  p_code text, p_player uuid, p_secret uuid,
  p_mode text, p_region text, p_lines text[], p_minutes int, p_show_marks boolean,
  p_total int
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
  -- 모두가 노선도를 띄울 시간.
  v_start timestamptz := clock_timestamp() + interval '3.5 seconds';
begin
  perform private.match_require_host(v_match, p_player);
  if v_match.status = 'lobby' then
    if cardinality(p_lines) = 0 or p_total < 1 then
      raise exception 'no_lines';
    end if;
    if (
      select count(*) from public.match_players
      where match_code = p_code and left_at is null
        and seen_at > clock_timestamp() - interval '15 seconds'
    ) < 2 then
      raise exception 'need_players';
    end if;
    delete from public.match_answers where match_code = p_code;
    update public.matches
    set mode = p_mode, region = p_region, lines = p_lines,
        minutes = p_minutes, show_marks = p_show_marks,
        status = 'playing', round = round + 1, total = p_total,
        starts_at = v_start, ends_at = v_start + make_interval(mins => p_minutes)
    where code = p_code;
  end if;
  return private.match_snapshot(p_code, p_player);
end;
$$;

/*
 * 답안 하나. 같은 답안을 두 번 보내도 결과가 같아서, 응답을 못 받으면 다시 보내면 된다.
 *   won   내 것이 됐다
 *   taken 땅따먹기에서 다른 사람이 먼저 차지했다
 *   late  이미 끝난 판이다
 */
create function public.match_answer(
  p_code text, p_player uuid, p_secret uuid, p_round int, p_station text, p_lines text[]
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match  public.matches := private.match_enter(p_code, p_player, p_secret);
  v_now    timestamptz := clock_timestamp();
  v_ends   timestamptz := v_match.ends_at;
  v_result text := 'won';
  v_score  int;
  v_filled int;
begin
  if v_match.status <> 'playing' or v_match.round <> p_round
     or v_now < v_match.starts_at
     -- 끝나기 직전에 보낸 답안이 오는 데 걸리는 시간은 봐준다.
     or v_now > v_match.ends_at + interval '1 second'
     or not (p_lines && v_match.lines) then
    v_result := 'late';
  elsif v_match.mode = 'territory' and exists (
    select 1 from public.match_answers
    where match_code = p_code and round = p_round
      and station = p_station and player_id <> p_player
  ) then
    v_result := 'taken';
  else
    insert into public.match_answers (match_code, round, station, player_id, lines, created_at)
    values (p_code, p_round, p_station, p_player, p_lines, v_now)
    on conflict do nothing;

    select count(*) filter (where player_id = p_player), count(*)
      into v_score, v_filled
    from public.match_answers where match_code = p_code and round = p_round;

    -- 땅따먹기는 판이 다 차면, 대결은 한 사람이 다 맞히면 모두 끝난다.
    if (case v_match.mode when 'territory' then v_filled else v_score end) >= v_match.total
       and v_now < v_match.ends_at then
      update public.matches set ends_at = v_now where code = p_code;
      v_ends := v_now;
    end if;
  end if;

  return jsonb_build_object(
    'result', v_result, 'score', v_score, 'endsAt', private.epoch_ms(v_ends)
  );
end;
$$;

/* 한 판 더. 모두 대기실로 돌아간다. */
create function public.match_rematch(p_code text, p_player uuid, p_secret uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
begin
  perform private.match_require_host(v_match, p_player);
  if v_match.status = 'playing' and clock_timestamp() >= v_match.ends_at then
    update public.matches set status = 'lobby', starts_at = null, ends_at = null
    where code = p_code;
    delete from public.match_answers where match_code = p_code;
    delete from public.match_players where match_code = p_code and left_at is not null;
  end if;
  return private.match_snapshot(p_code, p_player);
end;
$$;

create function public.match_leave(p_code text, p_player uuid, p_secret uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
begin
  if v_match.status = 'playing' then
    update public.match_players set left_at = clock_timestamp()
    where match_code = p_code and id = p_player;
  else
    delete from public.match_players where match_code = p_code and id = p_player;
  end if;

  if exists (
    select 1 from public.match_players where match_code = p_code and left_at is null
  ) then
    perform private.match_ensure_host(p_code);
  else
    delete from public.matches where code = p_code;
  end if;
end;
$$;

-- ── 권한 ──────────────────────────────────────────────────────────────────
-- 함수는 기본으로 누구나 부를 수 있으므로 먼저 걷고, 앱이 쓰는 것만 연다.

revoke all on schema private from public;
revoke execute on all functions in schema private from public;

do $$
declare
  v_fn regprocedure;
begin
  for v_fn in
    select p.oid::regprocedure from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'match_create', 'match_join', 'match_sync', 'match_configure',
      'match_start', 'match_answer', 'match_rematch', 'match_leave'
    )
  loop
    execute format('revoke execute on function %s from public', v_fn);
    execute format('grant execute on function %s to anon, authenticated', v_fn);
  end loop;
end;
$$;
