-- 대구 · 광주 · 대전 추가
--
-- rooms.region의 check 제약이 수도권/부산만 허용하고 있어서, 넓히지 않으면
-- 새 지역으로 방 설정을 바꾸는 순간 update가 거부된다.
-- 앱을 배포하기 전에 먼저 적용한다. (기존 두 지역은 그대로 유효해 순서상 안전하다.)

alter table public.rooms drop constraint if exists rooms_region_check;
alter table public.rooms add constraint rooms_region_check
  check (region in ('seoul', 'busan', 'daegu', 'gwangju', 'daejeon'));
