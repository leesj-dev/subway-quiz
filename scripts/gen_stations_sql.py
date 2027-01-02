#!/usr/bin/env python3
"""서버가 답안을 검사할 때 쓰는 역 목록을 SQL로 만든다.

    python3 scripts/gen_stations_sql.py

출력: supabase/stations.sql (저장소에 커밋한다)

역이나 노선이 바뀌면 다시 만들어, 새 앱을 배포하기 전에 DB에 적용한다. 몇 번을 적용해도 결과가 같다.
"""

from __future__ import annotations

from region_data import REGIONS, ROOT

OUT = ROOT / "supabase" / "stations.sql"


def quote(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def render() -> str:
    rows = [
        f"  ({quote(region.id)}, {quote(station)}, array[{', '.join(map(quote, lines))}])"
        for region in REGIONS.values()
        for station, lines in region.stations.items()
    ]
    return "\n".join([
        "-- 이 파일은 scripts/gen_stations_sql.py가 만든다. 직접 고치지 않는다.",
        "-- 역 목록을 통째로 갈아 끼운다. schema.sql을 적용한 DB에 적용한다.",
        "",
        "begin;",
        "",
        "delete from public.stations;",
        "insert into public.stations (region, id, lines) values",
        ",\n".join(rows) + ";",
        "",
        "commit;",
        "",
    ])


if __name__ == "__main__":
    OUT.write_text(render(), encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)} 생성 완료")
