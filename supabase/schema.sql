-- 빈 DB에 한 번 적용하는 전체 스키마. 이어서 stations.sql을 적용해야 방에서 게임을 할 수 있다.
--
-- 표는 밖에서 읽지도 쓰지도 못한다. 모든 일은 아래 함수로만 한다. 방 함수는
-- 방 한 줄을 먼저 잠그므로 두 사람이 동시에 눌러도 차례대로 처리된다.
-- 응답은 언제나 그 방의 전체 상태라서, 클라이언트는 받은 것으로 갈아 끼우기만 하면 된다.

-- ── 멀티플레이 ────────────────────────────────────────────────────────────

create schema if not exists private;

-- 게임에 나오는 역. 답안이 실제로 있는 역인지, 켠 노선에 역이 몇 개인지를 이것으로 안다.
-- 내용은 scripts/gen_stations_sql.py가 만드는 stations.sql로 채운다.
create table public.stations (
  region  text    not null,
  id      text    not null check (char_length(id) between 1 and 40),
  -- 지나는 노선
  lines   text[]  not null check (cardinality(lines) > 0),
  primary key (region, id)
);
alter table public.stations enable row level security;
revoke all on public.stations from anon, authenticated;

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
  -- 공개방 목록에 띄울지.
  is_public   boolean     not null default false,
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

-- 방장이 내보낸 사람. 같은 방에 다시 들어오지 못한다.
create table public.match_bans (
  match_code  text not null references public.matches(code) on delete cascade,
  player_id   uuid not null,
  primary key (match_code, player_id)
);

create index matches_public_idx on public.matches (created_at desc)
  where is_public and status = 'lobby';

alter table public.matches       enable row level security;
alter table public.match_players enable row level security;
alter table public.match_answers enable row level security;
alter table public.match_bans    enable row level security;
revoke all on public.matches, public.match_players, public.match_answers, public.match_bans
  from anon, authenticated;

-- ── 안에서만 쓰는 함수 ────────────────────────────────────────────────────

create function private.epoch_ms(p_at timestamptz)
returns bigint language sql immutable set search_path = ''
as $$ select (extract(epoch from p_at) * 1000)::bigint $$;

/*
 * 모르는 사람에게도 보이는 이름이라 심한 말은 막는다. 사이에 기호나 숫자를 끼운 것도 잡는다.
 * '시발역'은 멀쩡한 말이고, 짧은 말은 다른 말의 일부일 때가 많아 이름 전체일 때만 막는다.
 */
create function private.check_name(p_name text)
returns void language plpgsql immutable set search_path = ''
as $$
declare
  v_name text := replace(
    regexp_replace(lower(p_name), '[^a-z가-힣ㄱ-ㅎㅏ-ㅣ]', '', 'g'), '시발역', ''
  );
begin
  if v_name ~ '씨발|시발|씨팔|시팔|씹|병신|븅신|개새끼|좆|지랄|니애미|느금마|섹스|창녀|강간|fuck|bitch|nigger'
     or v_name ~ '^(보지|자지|ㅅㅂ|ㅂㅅ|ㅗ+|sex|shit)$' then
    raise exception 'bad_name';
  end if;
end;
$$;

/* 방의 전체 상태. 대결에서는 남의 답안을 보내지 않는다. */
create function private.match_snapshot(p_code text, p_player uuid)
returns jsonb language sql volatile set search_path = ''
as $$
  select jsonb_build_object(
    'now',       private.epoch_ms(clock_timestamp()),
    'code',      m.code,
    'hostId',    m.host_id,
    'public',    m.is_public,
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
  perform private.check_name(p_name);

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
  if exists (
    select 1 from public.match_bans b where b.match_code = p_code and b.player_id = p_player
  ) then
    raise exception 'kicked';
  end if;
  perform private.check_name(p_name);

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

/*
 * 시작. 설정을 함께 받아서, 방장이 보고 있던 그대로 시작한다.
 * p_total은 역 수를 앱이 세던 때의 것이다. 새로고침하지 않은 예전 앱이 보내므로 받기만 하고 쓰지 않는다.
 */
create function public.match_start(
  p_code text, p_player uuid, p_secret uuid,
  p_mode text, p_region text, p_lines text[], p_minutes int, p_show_marks boolean,
  p_total int default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
  -- 모두가 노선도를 띄울 시간.
  v_start timestamptz := clock_timestamp() + interval '3.5 seconds';
  v_total int;
begin
  perform private.match_require_host(v_match, p_player);
  if v_match.status = 'lobby' then
    select count(*) into v_total from public.stations s
    where s.region = p_region and s.lines && p_lines;
    if v_total = 0 then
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
        status = 'playing', round = round + 1, total = v_total,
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
 *   late  이미 끝난 판이거나, 이번 판에 나오지 않는 역이다
 * 역이 지나는 노선은 역 목록에서 찾는다. p_lines는 p_total처럼 예전 앱이 보내는 것이라 쓰지 않는다.
 */
create function public.match_answer(
  p_code text, p_player uuid, p_secret uuid, p_round int, p_station text,
  p_lines text[] default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match  public.matches := private.match_enter(p_code, p_player, p_secret);
  v_now    timestamptz := clock_timestamp();
  v_ends   timestamptz := v_match.ends_at;
  v_result text := 'won';
  v_lines  text[];
  v_score  int;
  v_filled int;
begin
  select s.lines into v_lines from public.stations s
  where s.region = v_match.region and s.id = p_station and s.lines && v_match.lines;

  if v_match.status <> 'playing' or v_match.round <> p_round
     or v_now < v_match.starts_at
     -- 끝나기 직전에 보낸 답안이 오는 데 걸리는 시간은 봐준다.
     or v_now > v_match.ends_at + interval '1 second'
     or v_lines is null then
    v_result := 'late';
  elsif v_match.mode = 'territory' and exists (
    select 1 from public.match_answers
    where match_code = p_code and round = p_round
      and station = p_station and player_id <> p_player
  ) then
    v_result := 'taken';
  else
    insert into public.match_answers (match_code, round, station, player_id, lines, created_at)
    values (p_code, p_round, p_station, p_player, v_lines, v_now)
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

/* 목록에 띄울지. 방장만 정한다. */
create function public.match_set_public(
  p_code text, p_player uuid, p_secret uuid, p_public boolean
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
begin
  perform private.match_require_host(v_match, p_player);
  update public.matches set is_public = p_public where code = p_code;
  return private.match_snapshot(p_code, p_player);
end;
$$;

/* 대기실에서 내보내기. 게임 도중에는 하지 않는다. */
create function public.match_kick(
  p_code text, p_player uuid, p_secret uuid, p_target uuid
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_match public.matches := private.match_enter(p_code, p_player, p_secret);
begin
  perform private.match_require_host(v_match, p_player);
  if v_match.status = 'lobby' and p_target <> p_player then
    delete from public.match_players where match_code = p_code and id = p_target;
    if found then
      insert into public.match_bans (match_code, player_id) values (p_code, p_target)
      on conflict do nothing;
    end if;
  end if;
  return private.match_snapshot(p_code, p_player);
end;
$$;

/*
 * 지금 들어갈 수 있는 공개방. 새로 만든 방부터 보여 준다.
 * 방장이 자리를 비운 방, 이미 시작한 방, 꽉 찬 방은 뺀다.
 */
create function public.match_list()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'created_at' order by r.created_at desc), '[]'::jsonb)
  from (
    select m.code, m.mode, m.region, m.lines, m.minutes, h.name as host, n.players, m.created_at
    from public.matches m
    join public.match_players h on h.match_code = m.code and h.id = m.host_id
    cross join lateral (
      select count(*)::int as players from public.match_players p
      where p.match_code = m.code and p.seen_at > now() - interval '60 seconds'
    ) n
    where m.is_public and m.status = 'lobby'
      and h.left_at is null and h.seen_at > now() - interval '20 seconds'
      and n.players < 6
    order by m.created_at desc
    limit 30
  ) r
$$;

-- ── 기록 ──────────────────────────────────────────────────────────────────
-- 구글로 로그인한 사람의 최고기록, 배지, 판마다의 기록.
--
-- 순위를 매기지 않으므로 브라우저가 보낸 값을 그대로 믿는다. 남에게 보이지도 않는다.
-- 표는 밖에서 읽지도 쓰지도 못하고, 아래 두 함수로만 자기 것을 다룬다.

create table public.progress (
  user_id     uuid        primary key references auth.users(id) on delete cascade,
  -- 판 구성 → 맞힌 역 수
  scores      jsonb       not null default '{}',
  -- 배지 → 처음 얻은 시각(에폭 ms)
  badges      jsonb       not null default '{}',
  updated_at  timestamptz not null default now()
);
alter table public.progress enable row level security;
revoke all on public.progress from anon, authenticated;

/*
 * 끝까지 한 판 하나. 내용(data)의 모양은 src/lib/plays.ts가 정한다.
 * 지운 판은 줄을 남기고 내용만 {id, at, deleted}로 바꾼다. 그래야 다른 기기도 지운다.
 */
create table public.plays (
  user_id  uuid    not null references auth.users(id) on delete cascade,
  id       text    not null,
  -- 받은 순서. 기기마다 어디까지 받아 갔는지 이것으로 안다.
  seq      bigint  generated always as identity,
  at       bigint  not null,
  data     jsonb   not null,
  primary key (user_id, id)
);
create index plays_user_seq on public.plays (user_id, seq);
alter table public.plays enable row level security;
revoke all on public.plays from anon, authenticated;

/* 값이 정수인 납작한 객체만 받는다. 저장 공간을 엉뚱한 데 쓰지 못하게 크기도 묶는다. */
create function private.check_numbers(p_value jsonb, p_max bigint)
returns void language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) <> 'object' or length(p_value::text) > 100000 then
    raise exception 'bad_progress';
  end if;
  if exists (
    select 1 from jsonb_each(p_value) e
    where char_length(e.key) > 80
      or case
           when jsonb_typeof(e.value) <> 'number' then true
           when e.value::text !~ '^[0-9]{1,15}$' then true
           else e.value::text::bigint > p_max
         end
  ) then
    raise exception 'bad_progress';
  end if;
end;
$$;

/* 역 이름은 가장 큰 노선도를 하나도 못 맞혀도 다 들어갈 만큼 받는다. */
create function private.check_plays(p_value jsonb)
returns void language plpgsql immutable set search_path = ''
as $$
begin
  if p_value is null or jsonb_typeof(p_value) <> 'array' or jsonb_array_length(p_value) > 500 then
    raise exception 'bad_progress';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_value) e
    where case
      when jsonb_typeof(e.value) <> 'object' then true
      when coalesce(jsonb_typeof(e.value->'id'), '') <> 'string' then true
      when char_length(e.value->>'id') not between 1 and 120 then true
      when coalesce(e.value->>'at', '') !~ '^[0-9]{1,15}$' then true
      else length(e.value::text) > 30000
    end
  ) then
    raise exception 'bad_progress';
  end if;
end;
$$;

/*
 * 브라우저의 기록과 서버의 기록을 합치고 합친 것을 돌려준다.
 * 점수는 높은 쪽, 배지는 먼저 얻은 쪽을 남긴다. 몇 번을 불러도 결과가 같아서,
 * 처음 로그인했을 때 옮기는 것도 판이 끝날 때 올리는 것도 이것 하나로 한다.
 *
 * 판 기록은 수가 많아 전부 주고받지 않는다. 새로 한 판만 받고, p_since 뒤에 다른 기기가
 * 올린 판만 돌려준다. more가 참이면 cursor부터 이어서 다시 부른다.
 */
create function public.progress_sync(
  p_scores jsonb, p_badges jsonb, p_plays jsonb, p_since bigint
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_row  public.progress;
  v_plays jsonb;
  v_cursor bigint;
  v_more boolean;
begin
  if v_user is null then
    raise exception 'not_signed_in';
  end if;
  perform private.check_numbers(p_scores, 10000);
  perform private.check_numbers(p_badges, 99999999999999);
  perform private.check_plays(p_plays);

  -- 이 줄을 잠그므로 같은 사람의 동기화는 하나씩 돈다. 그래서 seq도 순서대로 보인다.
  insert into public.progress (user_id) values (v_user) on conflict do nothing;
  select * into v_row from public.progress where user_id = v_user for update;

  update public.progress set
    scores = (
      select coalesce(jsonb_object_agg(b.key, b.best), '{}') from (
        select a.key, max(a.value::bigint) as best from (
          select * from jsonb_each_text(v_row.scores)
          union all select * from jsonb_each_text(p_scores)
        ) a group by a.key
      ) b
    ),
    badges = (
      select coalesce(jsonb_object_agg(b.key, b.earliest), '{}') from (
        select a.key, min(a.value::bigint) as earliest from (
          select * from jsonb_each_text(v_row.badges)
          union all select * from jsonb_each_text(p_badges)
        ) a group by a.key
      ) b
    ),
    updated_at = now()
  where user_id = v_user
  returning * into v_row;

  -- 합친 뒤에도 크기를 넘으면 통째로 되돌린다.
  perform private.check_numbers(v_row.scores, 10000);
  perform private.check_numbers(v_row.badges, 99999999999999);

  insert into public.plays (user_id, id, at, data)
  select v_user, e.value->>'id', (e.value->>'at')::bigint, e.value
  from jsonb_array_elements(p_plays) e
  -- 이미 있는 판은 지울 때만 바꾼다. 순서를 새로 매겨야 이미 받아 간 기기도 다시 받는다.
  on conflict (user_id, id) do update set data = excluded.data, seq = default
  where excluded.data ? 'deleted' and not plays.data ? 'deleted';

  -- 최근 3000판만 둔다. src/lib/plays.ts의 PLAYS_KEPT와 같아야 한다.
  delete from public.plays where user_id = v_user and id in (
    select p.id from public.plays p where p.user_id = v_user
    order by p.at desc, p.seq desc offset 3000
  );

  select coalesce(jsonb_agg(n.data order by n.seq), '[]'), max(n.seq), count(*) = 500
  into v_plays, v_cursor, v_more
  from (
    select p.data, p.seq from public.plays p
    where p.user_id = v_user and p.seq > coalesce(p_since, 0)
      -- 방금 받은 판은 빼되, 다른 기기에서 지운 판이면 지웠다고 알려 준다.
      and (
        p.data ? 'deleted'
        or p.id not in (select e.value->>'id' from jsonb_array_elements(p_plays) e)
      )
    order by p.seq limit 500
  ) n;
  if not v_more then
    select greatest(coalesce(max(p.seq), 0), coalesce(p_since, 0)) into v_cursor
    from public.plays p where p.user_id = v_user;
  end if;

  return jsonb_build_object(
    'scores', v_row.scores, 'badges', v_row.badges,
    'plays', v_plays, 'cursor', v_cursor, 'more', v_more
  );
end;
$$;

/* 계정 삭제. 기록도 함께 지워진다. */
create function public.account_delete()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  delete from auth.users where id = auth.uid();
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
      'match_start', 'match_answer', 'match_rematch', 'match_leave',
      'match_set_public', 'match_kick', 'match_list'
    )
  loop
    execute format('revoke execute on function %s from public', v_fn);
    execute format('grant execute on function %s to anon, authenticated', v_fn);
  end loop;
end;
$$;

-- 기록은 로그인한 사람만 다룬다.
revoke execute on function
  public.progress_sync(jsonb, jsonb, jsonb, bigint), public.account_delete() from public, anon;
grant execute on function
  public.progress_sync(jsonb, jsonb, jsonb, bigint), public.account_delete() to authenticated;
