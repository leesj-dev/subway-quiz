"""역과 노선의 원본 데이터(src/lib/data/regions/*.json)를 읽는다.

JSON 한 파일이 한 지역이다. 앱도 같은 파일을 읽는다.

  lines     화면에 보여 줄 순서대로 늘어놓은 노선
    id      노선 이름. 노선도의 class와 저장된 기록에도 쓴다
    bit     저장된 최고기록에서 이 노선을 가리키는 번호. 한번 정하면 바꾸거나 다시 쓰지 않는다
    routes  역 id를 지나는 순서대로. 첫 줄이 본선이고, 지선은 갈림역부터 적는다
  stations  id만으로 모자란 역
    name    보이는 이름. 없으면 id가 곧 이름이다
    aliases 정답으로 받아 줄 다른 이름

역 id는 저장된 기록에 남으므로 바꾸지 않는다. 역명이 바뀌면 id는 그대로 두고 name과 노선도에 적힌 역명을 고친다.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "lib" / "data" / "regions"
MAPS = ROOT / "public" / "maps"
CIRCLES = ROOT / "assets" / "circles"

REGION_IDS = ["seoul", "busan", "daegu", "gwangju", "daejeon"]


@dataclass
class Region:
    id: str
    lines: list[str]
    bits: dict[str, int]
    routes: dict[str, list[list[str]]]
    names: dict[str, str]
    # 역 id → 지나는 노선. 노선은 화면에 보여 줄 순서다.
    stations: dict[str, list[str]]

    def on(self, line: str) -> list[str]:
        """노선의 역을 본선, 지선 순서로."""
        return list(dict.fromkeys(s for route in self.routes[line] for s in route))


def load(region: str) -> Region:
    raw = json.loads((DATA / f"{region}.json").read_text(encoding="utf-8"))
    stations: dict[str, list[str]] = {}
    for line in raw["lines"]:
        for station in dict.fromkeys(s for route in line["routes"] for s in route):
            stations.setdefault(station, []).append(line["id"])
    return Region(
        region,
        [line["id"] for line in raw["lines"]],
        {line["id"]: line["bit"] for line in raw["lines"]},
        {line["id"]: line["routes"] for line in raw["lines"]},
        {s: raw["stations"].get(s, {}).get("name", s) for s in stations},
        stations,
    )


REGIONS = {region: load(region) for region in REGION_IDS}
