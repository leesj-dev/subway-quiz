-- v2에서만 쓰던 테이블과 함수를 지운다. v3(0003_matches.sql)를 배포한 뒤에 적용한다.

drop function if exists public.create_room(text, uuid, text, text, text, text[], integer, boolean);
drop function if exists public.server_now();
drop table if exists public.claims, public.players, public.rooms;
