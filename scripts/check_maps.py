#!/usr/bin/env python3
"""역 데이터(src/lib/data/regions)와 노선도 SVG, 만들어 둔 파일이 서로 맞는지 검사한다.

    python3 scripts/check_maps.py

  - 노선 번호(bit)가 겹치지 않는지, 이름과 별칭이 실제 역의 것인지, 한 노선 안에서 정답이 겹치지 않는지
  - 노선도의 역, 역이 지나는 노선, 보이는 이름이 데이터와 같은지. 정답이 처음부터 보이지 않는지
  - 역마다 자리(눈금이나 환승 심볼)가 꼭 하나씩 있고 이름 가까이에 있는지
  - 환승 심볼의 색 조각이 그 역의 노선과 같은지
  - 한 노선만 그린 노선도(maps/lines)도 위와 같은지
  - symbols.ts와 stations.sql이 지금 데이터로 만든 것인지
  - 노선별 역 수가 아래 '영업 중인 역 수'와 같은지
"""

from __future__ import annotations

import json
import math
import re
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

import gen_stations_sql
import gen_symbols
from region_data import DATA, MAPS, REGIONS, ROOT, Region

# 2026-12-24 기준 영업 중인 역 수. 노선도를 고치면 여기도 함께 고친다.
# 부산은 2026-12-31에 개통하는 양산선, 2호선 양산중앙 연장, 동해선 북울산 연장을 미리 넣었다.
OPERATING = {
    "seoul": {
        "1호선": 102, "2호선": 51, "3호선": 44, "4호선": 51, "5호선": 56, "6호선": 39,
        "7호선": 53, "8호선": 24, "9호선": 38, "경강선": 12, "경의·중앙선": 57,
        "경춘선": 25, "공항철도": 14, "김포골드라인": 10, "서해선": 21, "수인·분당선": 63,
        "신림선": 11, "신분당선": 16, "에버라인": 15, "우이신설선": 13, "의정부경전철": 15,
        "인천1호선": 33, "인천2호선": 27, "GTX-A": 9,
    },
    "busan": {
        "1호선": 40, "2호선": 44, "3호선": 17, "4호선": 14, "부산김해경전철": 21, "동해선": 24,
        "양산선": 7,
    },
    "daegu": {"1호선": 35, "2호선": 29, "3호선": 30, "대경선": 8},
    "gwangju": {"1호선": 20},
    "daejeon": {"1호선": 22},
}


# 이름에서 그 역의 자리까지 가장 먼 거리(노선도 좌표). 이보다 멀면 눈금에 다른 역을 적은 것이다.
REACH = 85


def classes(el: ET.Element) -> list[str]:
    return (el.get("class") or "").split()


def bare(name: str) -> str:
    return re.sub(r"[\s·.]", "", name)


def check_data(region: Region) -> list[str]:
    errors: list[str] = []
    bits = list(region.bits.values())
    if len(set(bits)) != len(bits) or not all(0 <= bit <= 30 for bit in bits):
        errors.append(f"노선 번호(bit)가 겹치거나 0~30을 벗어남: {bits}")
    extra = json.loads((DATA / f"{region.id}.json").read_text(encoding="utf-8"))["stations"]
    errors += [f"노선에 없는 역의 이름이나 별칭: {s}" for s in extra if s not in region.stations]
    for line in region.lines:
        count = len(region.on(line))
        if count != OPERATING[region.id].get(line):
            errors.append(f"{line} 역 수가 다름 (데이터/영업 중): {count}, {OPERATING[region.id].get(line)}")
        answers = Counter(
            answer
            for s in region.on(line)
            for answer in {bare(region.names[s]), *map(bare, extra.get(s, {}).get("aliases", []))}
        )
        errors += [f"{line}에서 정답이 겹침: {answer}" for answer, n in answers.items() if n > 1]
    return errors


def spot(el: ET.Element) -> tuple[float, float]:
    """눈금이나 환승 심볼의 자리. 가까운지만 보면 되므로 시작점으로 어림한다."""
    shape = next((c for c in el.iter() if c.get("d") or c.get("x") or c.get("cx")), el)
    if shape.get("d"):
        x, y = re.match(r"M\s*(-?[\d.]+)[ ,]*(-?[\d.]+)", shape.get("d")).groups()
        return float(x), float(y)
    return float(shape.get("cx") or shape.get("x")), float(shape.get("cy") or shape.get("y"))


def check_map(region: Region, path: Path, line: str | None = None) -> list[str]:
    """노선도 하나. line을 주면 그 노선만 그린 노선도다."""
    if not path.exists():
        return ["파일이 없음"]
    root = ET.parse(path).getroot()
    errors: list[str] = []
    expected = {s: lines for s, lines in region.stations.items() if line is None or line in lines}

    texts = [el for el in root.iter() if classes(el)[:1] == ["station"]]
    ids = Counter(el.get("id") for el in root.iter() if el.get("id"))
    errors += [f"역 id 중복: {s}" for s in expected if ids[s] > 1]
    found = {el.get("id"): classes(el)[1:] for el in texts}
    errors += [f"노선도에 없는 역: {s}" for s in expected if s not in found]
    errors += [f"데이터에 없는 역: {s}" for s in found if s not in expected]
    places: dict[str, tuple[float, float]] = {}
    for el in texts:
        sid = el.get("id")
        if sid not in expected:
            continue
        if set(found[sid]) != set(expected[sid]):
            errors.append(f"역의 노선이 다름: {sid} {found[sid]} / {expected[sid]}")
        # '신촌(지하)'처럼 괄호로 덧붙인 표기는 허용한다.
        shown = re.sub(r"\s+", "", "".join(el.itertext()))
        if region.names[sid] not in (shown, re.sub(r"\(.*\)", "", shown)):
            errors.append(f"이름과 보이는 글자가 다름: {sid} / {shown}")
        if el.get("visibility") != "hidden":
            errors.append(f"정답이 처음부터 보임: {sid}")
        x, y = re.match(r"translate\(([-\d.]+)[ ,]+([-\d.]+)\)", el.get("transform")).groups()
        places[sid] = float(x), float(y)

    spots = Counter()
    for el in root.iter():
        kind = next((k for k in ("mark", "transfer") if k in classes(el)), None)
        if kind is None:
            continue
        sid = el.get("data-station")
        spots[sid] += 1
        if sid not in expected:
            errors.append(f"자리에 적힌 역이 없음: {sid}")
            continue
        # 지선이 갈라지는 역은 한 노선만 지나도 환승 심볼을 쓴다.
        if kind == "mark" and len(expected[sid]) > 1:
            errors.append(f"환승 심볼이어야 함: {sid}")
        if sid in places and math.dist(spot(el), places[sid]) > REACH:
            errors.append(f"이름과 자리가 멂: {sid} {math.dist(spot(el), places[sid]):.0f}")
        if kind == "transfer":
            fills = {c for child in el for c in classes(child)[1:] if classes(child)[0] == "fill"}
            if fills != set(expected[sid]) - {line}:
                errors.append(f"환승 심볼의 노선이 다름: {sid} {sorted(fills)}")
    errors += [f"자리가 하나가 아님: {s} {spots[s]}개" for s in expected if spots[s] != 1]

    groups = {" ".join(classes(el)[1:]) for el in root.iter() if classes(el)[:1] == ["line"]}
    if groups != ({line} if line else set(region.lines)):
        errors.append(f"노선 그룹이 다름: {sorted(groups)}")
    if root.get("data-line") != line:
        errors.append(f"data-line이 다름: {root.get('data-line')}")
    return errors


def main() -> None:
    failed = False

    def report(name: str, errors: list[str]) -> None:
        nonlocal failed
        failed |= bool(errors)
        print(f"{name} — {'실패' if errors else '통과'}")
        for error in errors:
            print(f"  - {error}")

    regions_ts = (ROOT / "src/lib/regions.ts").read_text(encoding="utf-8")
    listed = re.findall(r'"(\w+)"', re.search(r"REGION_IDS = \[(.*?)\]", regions_ts, re.S).group(1))
    same = set(listed) == set(REGIONS) == {p.stem for p in DATA.glob("*.json")} == {p.stem for p in MAPS.glob("*.svg")}
    report("지역 목록", [] if same else [f"앱 {listed}, 스크립트 {list(REGIONS)}, 데이터·노선도 파일과 다름"])

    for made in (gen_symbols, gen_stations_sql):
        fresh = made.OUT.exists() and made.OUT.read_text(encoding="utf-8") == made.render()
        report(made.OUT.name, [] if fresh else [f"scripts/{made.__name__}.py를 다시 실행해야 함"])

    for region in REGIONS.values():
        errors = check_data(region) + check_map(region, MAPS / f"{region.id}.svg")
        if len(region.lines) > 1:
            for line in region.lines:
                for shape in ("wide", "tall"):
                    path = MAPS / "lines" / f"{region.id}-{region.bits[line] + 1}-{shape}.svg"
                    errors += [f"{path.name}: {e}" for e in check_map(region, path, line)]
        report(f"{region.id}: {len(region.lines)}개 노선 {len(region.stations)}역", errors)
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
