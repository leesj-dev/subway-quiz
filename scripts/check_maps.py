#!/usr/bin/env python3
"""노선도 SVG와 생성 데이터가 서로 맞는지 검사한다.

    python3 scripts/check_maps.py

  - 역 id 중복, 빈 역명, 숨김 처리 누락
  - generated.ts의 호선 · 호선별 역 수 · 역 비트마스크가 SVG에서 다시 계산한 값과 같은지
  - 별칭이 실제 역을 가리키는지, 다른 역 이름을 가리지 않는지
  - 환승역 심볼의 호선 조각이 역명 텍스트의 호선과 같은지
  - regions.ts · DB 제약 · 지도 파일의 지역 목록이 같은지
  - 한 노선만 그린 노선도(maps/lines)의 역과 환승이 지역 노선도와 같은지
  - 호선별 역 수가 아래 '영업 중인 역 수'와 같은지
"""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from collections import Counter

from gen_map_data import LINE_ORDER, MAPS, OUT, ROOT, cdot_aliases, parse_stations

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


def check_region(region: str, generated: str, regions_ts: str) -> list[str]:
    svg = (MAPS / f"{region}.svg").read_text(encoding="utf-8")
    root = ET.fromstring(svg)
    stations = parse_stations(svg)
    ids = {sid for sid, _ in stations}
    lines_of = dict(stations)
    order = LINE_ORDER[region]
    upper = region.upper()
    errors: list[str] = []

    errors += [f"역 id 중복: {k}" for k, n in Counter(s for s, _ in stations).items() if n > 1]
    all_ids = Counter(el.get("id") for el in root.iter() if el.get("id"))
    errors += [f"역 id가 다른 요소와 겹침: {sid}" for sid in ids if all_ids[sid] > 1]

    for el in root.iter():
        if "station" not in (el.get("class") or "").split():
            continue
        sid = el.get("id") or ""
        shown = re.sub(r"\s+", "", "".join(el.itertext()))
        # '신촌(지하)', '총신대입구(이수)'처럼 괄호로 병기한 표기는 허용한다.
        name = re.sub(r"\s+", "", sid.split("_")[0])
        if name not in (shown, *re.split(r"[()]", shown)):
            errors.append(f"역 id와 보이는 글자가 다름: {sid} / {shown}")
        if el.get("visibility") != "hidden":
            errors.append(f"정답이 처음부터 보임: {sid}")

    # 생성 데이터
    block = re.search(rf"export const {upper}_LINES.*?\n\];", generated, re.S)
    masks = re.search(rf"{upper}_STATION_MASKS: number\[\] = (\[.*?\]);", generated)
    aliases = re.search(rf"{upper}_ALIASES: Record<string, string> = (\{{.*?\}});", generated)
    if not (block and masks and aliases):
        return [*errors, "generated.ts에 지역이 없음"]
    counts = {
        name: int(n)
        for name, n in re.findall(r'id: "([^"]+)",.*?stationCount: (\d+)', block.group(0), re.S)
    }
    actual = Counter(ln for _, lines in stations for ln in lines)
    if list(counts) != order:
        errors.append(f"호선 순서가 다름: {list(counts)}")
    for name in {*counts, *actual, *OPERATING[region]}:
        trio = (counts.get(name), actual.get(name), OPERATING[region].get(name))
        if len(set(trio)) != 1:
            errors.append(f"{name} 역 수가 다름 (생성/SVG/영업 중): {trio}")
    expected = [sum(1 << order.index(ln) for ln in lines) for _, lines in stations]
    if json.loads(masks.group(1)) != expected:
        errors.append("역 비트마스크가 SVG와 다름")

    # 별칭
    if json.loads(aliases.group(1)) != cdot_aliases([sid for sid, _ in stations]):
        errors.append("가운뎃점 별칭이 SVG와 다름")
    manual_table = re.search(r"const MANUAL_ALIASES.*?\n\};", regions_ts, re.S)
    manual = re.search(rf"\n  {region}: \{{(.*?)\}}", manual_table.group(0), re.S)
    for alias, target in re.findall(r'([^\s,{]+): "([^"]+)"', manual.group(1) if manual else ""):
        if target not in ids:
            errors.append(f"별칭이 없는 역을 가리킴: {alias} → {target}")
        if alias in ids:
            errors.append(f"별칭이 실제 역 이름을 가림: {alias}")

    # 노선 그룹과 환승 심볼
    groups = Counter()
    transfer_lines: list[tuple[str, set[str]]] = []
    for el in root.iter():
        cls = (el.get("class") or "").split()
        if cls[:1] == ["line"]:
            groups[" ".join(cls[1:])] += 1
        if "transfer" in cls:
            fills = {
                c for child in el for c in (child.get("class") or "").split()
                if "fill" in (child.get("class") or "").split() and c != "fill"
            }
            name = re.sub(r"^환승역_|_환승$", "", el.get("id") or "")
            transfer_lines.append((name, fills))
    if set(groups) != set(order):
        errors.append(f"노선 그룹이 다름: {set(groups) ^ set(order)}")
    symbols = {name: fills for name, fills in transfer_lines}
    for sid, lines in lines_of.items():
        if len(lines) > 1 and sid not in symbols:
            errors.append(f"환승 심볼 없음: {sid}")
        elif len(lines) > 1 and symbols[sid] != set(lines):
            errors.append(f"환승 심볼의 호선이 다름: {sid} {sorted(symbols[sid] ^ set(lines))}")
    return errors


def check_line_maps(region: str) -> list[str]:
    """한 노선만 그린 노선도가 지역 노선도와 같은 역 · 같은 환승을 담고 있는지."""
    stations = parse_stations((MAPS / f"{region}.svg").read_text(encoding="utf-8"))
    errors = []
    for i, line in enumerate(LINE_ORDER[region], 1):
        expected = {sid: lines for sid, lines in stations if line in lines}
        for shape in ("wide", "tall"):
            path = MAPS / "lines" / f"{region}-{i}-{shape}.svg"
            if not path.exists():
                errors.append(f"노선도 없음: {path.name}")
                continue
            svg = path.read_text(encoding="utf-8")
            found = parse_stations(svg)
            if len(found) != len(expected) or dict(found) != expected:
                errors.append(f"{path.name}: 역이나 환승 노선이 지역 노선도와 다름")
            if f'data-line="{line}"' not in svg:
                errors.append(f"{path.name}: {line} 노선도가 아님")
            if svg.count('visibility="hidden"') != len(found):
                errors.append(f"{path.name}: 정답이 처음부터 보임")
    return errors


def main() -> None:
    generated = OUT.read_text(encoding="utf-8")
    regions_ts = (ROOT / "src/lib/regions.ts").read_text(encoding="utf-8")
    migrations = "".join(
        p.read_text(encoding="utf-8") for p in sorted((ROOT / "supabase/migrations").glob("*.sql"))
    )
    failed = False

    ids = re.findall(r'"(\w+)"', re.search(r"REGION_IDS = \[(.*?)\]", regions_ts).group(1))
    allowed = re.findall(r"'(\w+)'", re.findall(r"region in \((.*?)\)", migrations)[-1])
    files = [p.stem for p in MAPS.glob("*.svg")]
    if not set(ids) == set(allowed) == set(files) == set(LINE_ORDER):
        failed = True
        print(f"지역 목록 불일치\n  앱 {ids}\n  DB {allowed}\n  지도 {files}")

    for region in LINE_ORDER:
        errors = check_region(region, generated, regions_ts)
        if len(LINE_ORDER[region]) > 1:
            errors += check_line_maps(region)
        total = len(parse_stations((MAPS / f"{region}.svg").read_text(encoding="utf-8")))
        print(f"{region}: {len(LINE_ORDER[region])}개 노선 {total}역 — {'실패' if errors else '통과'}")
        for error in errors:
            print(f"  - {error}")
        failed |= bool(errors)
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
