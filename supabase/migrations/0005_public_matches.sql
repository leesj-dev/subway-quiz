-- 공개방 목록과 내보내기.
--
-- 이미 배포된 앱이 부르는 함수는 이름과 인자를 그대로 두고 속만 바꾼다. 그래서 새 앱을
-- 배포하기 전에 적용해도 된다. 새 앱은 이것이 적용된 뒤에 배포해야 한다.

alter table public.matches add column is_public boolean not null default false;

-- 방장이 내보낸 사람. 같은 방에 다시 들어오지 못한다.
create table public.match_bans (
  match_code  text not null references public.matches(code) on delete cascade,
  player_id   uuid not null,
  primary key (match_code, player_id)
);
alter table public.match_bans enable row level security;
revoke all on public.match_bans from anon, authenticated;

create index matches_public_idx on public.matches (created_at desc)
  where is_public and status = 'lobby';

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
create or replace function private.match_snapshot(p_code text, p_player uuid)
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

create or replace function public.match_create(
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
create or replace function public.match_join(p_code text, p_player uuid, p_secret uuid, p_name text)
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

revoke execute on all functions in schema private from public;
revoke execute on function
  public.match_set_public(text, uuid, uuid, boolean),
  public.match_kick(text, uuid, uuid, uuid),
  public.match_list()
  from public;
grant execute on function
  public.match_set_public(text, uuid, uuid, boolean),
  public.match_kick(text, uuid, uuid, uuid),
  public.match_list()
  to anon, authenticated;
