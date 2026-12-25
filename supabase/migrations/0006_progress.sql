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

/* 끝까지 한 판 하나. 내용(data)의 모양은 src/lib/plays.ts가 정한다. */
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
  on conflict do nothing;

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
      and p.id not in (select e.value->>'id' from jsonb_array_elements(p_plays) e)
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

revoke execute on all functions in schema private from public;
revoke execute on function
  public.progress_sync(jsonb, jsonb, jsonb, bigint), public.account_delete() from public, anon;
grant execute on function
  public.progress_sync(jsonb, jsonb, jsonb, bigint), public.account_delete() to authenticated;
