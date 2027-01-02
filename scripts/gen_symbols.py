#!/usr/bin/env python3
"""노선 심볼 SVG를 앱이 바로 그릴 수 있는 마크업으로 바꾼다.

    python3 scripts/gen_symbols.py

출력: src/lib/data/symbols.ts (저장소에 커밋한다)

심볼 SVG는 `<style>`의 .cls-N 규칙에 색이 들어 있어 한 페이지에 여러 개를 인라인하면
class 이름이 충돌한다. 그래서 style 규칙을 각 요소의 fill 속성으로 펼쳐서 내보낸다.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from region_data import CIRCLES, REGIONS, ROOT

OUT = ROOT / "src" / "lib" / "data" / "symbols.ts"


def flatten_circle(path: Path) -> tuple[str, str, str]:
    """심볼 SVG를 (viewBox, 브랜드 색, style 없는 inner 마크업)으로 바꾼다."""
    svg = path.read_text(encoding="utf-8")

    view_box = re.search(r'viewBox="([^"]*)"', svg)
    view_box = view_box.group(1) if view_box else "0 0 25.7 25.7"

    # .cls-N { fill: #xxx } 규칙 수집
    fills: dict[str, str] = {}
    style_block = re.search(r"<style>(.*?)</style>", svg, re.S)
    if style_block:
        body = style_block.group(1)
        for rule in re.finditer(r"([^{}]+)\{([^}]*)\}", body):
            selectors = [s.strip() for s in rule.group(1).split(",")]
            fill = re.search(r"fill:\s*([^;]+);", rule.group(2))
            if not fill:
                continue
            for sel in selectors:
                if sel.startswith("."):
                    fills[sel[1:]] = fill.group(1).strip()

    inner = re.sub(r"<defs>.*?</defs>", "", svg, flags=re.S)
    inner = re.sub(r"^.*?<svg[^>]*>", "", inner, flags=re.S)
    inner = re.sub(r"</svg>\s*$", "", inner, flags=re.S)

    # class="cls-N" → fill="#xxx" (인라인 시 class 충돌 방지)
    def swap(m: re.Match[str]) -> str:
        names = m.group(1).split()
        color = next((fills[n] for n in names if n in fills), None)
        return f'fill="{color}"' if color else ""

    inner = re.sub(r'class="([^"]*)"', swap, inner)
    inner = re.sub(r"\s+", " ", inner).strip()

    # 첫 번째로 칠해지는 도형이 동그라미 배경 = 그 호선의 브랜드 색.
    brand = re.search(r'fill="([^"]*)"', inner)
    return view_box, (brand.group(1) if brand else "#888888"), inner


def render() -> str:
    def text(value: str) -> str:
        return json.dumps(value, ensure_ascii=False)

    out = [
        "// 이 파일은 scripts/gen_symbols.py가 만든다. 직접 고치지 않는다.",
        "",
        "export type LineSymbol = {",
        "  /** 노선 심볼 배경색. 진행도·플레이어 강조색으로도 쓴다. */",
        "  color: string;",
        "  viewBox: string;",
        "  /** <svg> 안에 그대로 넣는 마크업. class 없이 fill 속성만 남아 있다. */",
        "  symbol: string;",
        "};",
        "",
        "/** 지역 → 노선 → 심볼. */",
        "export const SYMBOLS: Record<string, Record<string, LineSymbol>> = {",
    ]
    for region in REGIONS.values():
        out.append(f"  {region.id}: {{")
        for line in region.lines:
            view_box, color, inner = flatten_circle(CIRCLES / region.id / f"{line}.svg")
            out += [
                f"    {text(line)}: {{",
                f"      color: {text(color)},",
                f"      viewBox: {text(view_box)},",
                f"      symbol: {text(inner)},",
                "    },",
            ]
        out.append("  },")
    return "\n".join([*out, "};", ""])


if __name__ == "__main__":
    OUT.write_text(render(), encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)} 생성 완료")
