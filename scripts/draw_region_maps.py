#!/usr/bin/env python3
"""부산 · 대구 · 광주 · 대전 노선도를 수도권 노선도와 같은 디자인으로 그린다.

    python3 scripts/draw_region_maps.py

선형(노선이 꺾이는 구조, 역의 순서와 상대 위치)은 각 운영사의 공식 노선도를 따른다.
부산은 기존 노선도의 방향성을 따라 배치했다.
대구는 역의 실제 위치(OpenStreetMap)에 맞춰 북쪽을 위로 두고 새로 배치했다.
두 곳도 역 구성과 환승은 공식 노선도와 같다.

  부산  부산교통공사가 2026년에 공개한 새 종합노선도(양산선 · 사상하단선 노선도디자인 설계용역 최종안)
  대구  대구교통공사 '도시철도 노선도'  https://www.dtro.or.kr/cmsh/dtro.or.kr/html/nosundo.html
  광주  광주교통공사 사이버스테이션      https://www.grtc.co.kr/cyber
  대전  대전교통공사 '노선도 Download.ai' https://www.djtc.kr/kor/page.do?menuIdx=39 (공공누리 제1유형)

부산에는 2026년 12월 31일에 개통하는 양산선과 2호선 양산중앙 연장을 미리 넣었다.

모양(선 두께, 모서리 반지름, 눈금, 환승 심볼, 종착 막대, 글자 크기)은 모두 seoul.svg의 치수다.
원본 파일을 옮겨 쓰지 않고 좌표부터 새로 그렸다.

글자가 다른 글자 · 선 · 심볼과 겹치거나, 역이 자기 노선 위에 있지 않으면 실패한다.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field, replace

from region_data import CIRCLES, MAPS

# ── seoul.svg에서 잰 치수 ────────────────────────────────────────────────────
THICK, THIN = 4.8, 2.4  # 도시 · 광역철도 / 경전철
RADIUS = 27.2  # 모서리 (선 중심 기준)
FONT = 9.5
GAP = 8.0  # 나란한 노선, 환승 심볼 안 점 사이 간격
BADGE_R = 12.8

Point = tuple[float, float]


@dataclass
class Line:
    id: str
    color: str
    symbol: str
    # 점 (x, y)는 직선, ("arc", 반지름, sweep, x, y)는 그 점까지의 원호.
    paths: list[list[tuple]]
    # 종착 막대: (x, y, 선이 뻗는 방향 "h" | "v")
    bars: list[tuple[float, float, str]] = field(default_factory=list)
    badges: list[Point] = field(default_factory=list)
    width: float = THICK


@dataclass
class Station:
    name: str
    x: float
    y: float
    side: str | float  # 글자 위치: r l b t, 원호 위의 역은 바깥쪽 각도(오른쪽 0, 아래 90)
    line: str
    dx: float = 0
    dy: float = 0
    rows: tuple[str, ...] = ()  # 두 줄로 나눠 적을 때


@dataclass
class Transfer:
    name: str
    dots: list[tuple[str, float, float]]
    side: str
    dx: float = 0
    dy: float = 0


@dataclass
class RegionMap:
    box: tuple[int, int, int, int]  # 왼쪽, 위, 오른쪽, 아래
    lines: list[Line]
    stations: list[Station]
    transfers: list[Transfer]

    @property
    def size(self) -> tuple[int, int]:
        return self.box[2] - self.box[0], self.box[3] - self.box[1]

    def shifted(self) -> RegionMap:
        """화면 왼쪽 위가 (0, 0)이 되도록 옮긴 사본."""
        ox, oy = -self.box[0], -self.box[1]
        return RegionMap(
            (0, 0, *self.size),
            [
                replace(
                    line,
                    paths=[[(*p[:-2], p[-2] + ox, p[-1] + oy) for p in path] for path in line.paths],
                    bars=[(x + ox, y + oy, way) for x, y, way in line.bars],
                    badges=[(x + ox, y + oy) for x, y in line.badges],
                )
                for line in self.lines
            ],
            [replace(s, x=s.x + ox, y=s.y + oy) for s in self.stations],
            [
                replace(t, dots=[(line, x + ox, y + oy) for line, x, y in t.dots])
                for t in self.transfers
            ],
        )


def run(line: str, names: str, start: Point, end: Point, side: str, **kw) -> list[Station]:
    """이름들을 start에서 end까지 고르게 놓는다(양 끝 포함)."""
    items = names.split()
    n = max(1, len(items) - 1)
    return [
        Station(
            name,
            start[0] + (end[0] - start[0]) * i / n,
            start[1] + (end[1] - start[1]) * i / n,
            side,
            line,
            **kw,
        )
        for i, name in enumerate(items)
    ]


# 좌표는 지역마다 기준점(0, 0)을 잡아 적고, box로 화면에 담을 범위를 정한다.
# 역 간격은 수도권(중앙값 가로 42 · 세로 34)보다 조금 넉넉하게 둔다.

# 부산: (0, 0)은 서면. 북쪽이 위다. 1호선이 노포에서 서면을 지나 남포까지 곧게 내려가고
# 서쪽으로 꺾여 다대포로 간다. 동해선은 거제에서 3호선과, 교대에서 1호선과 직각으로 만난다.
BUSAN = RegionMap(
    box=(-735, -584, 624, 402),
    lines=[
        Line(
            "동해선", "#0054A6", "동해",
            paths=[[
                (-46, -24), (-46, -148), (279, -148), (327, -100), (424, -100), (424, -520),
            ]],
            bars=[(-46, -24, "v"), (424, -520, "v")],
            badges=[(424, -541)],
        ),
        Line(
            "부산김해경전철", "#80499C", "부산/김해",
            paths=[[(-316, -38), (-478, -38), (-478, -252), (-706, -252), (-706, -534)]],
            bars=[(-706, -534, "v")],
            badges=[(-706, -555)],
            width=THIN,
        ),
        Line(
            "양산선", "#45B5AE", "양산",
            paths=[[(0, -474), (0, -526), (-414, -526)]],
            bars=[(-414, -526, "h")],
            badges=[(-435, -526)],
            width=THIN,
        ),
        Line(
            "4호선", "#426FB5", "4",
            paths=[[(-126, -186), (352, -186), (352, -328)]],
            bars=[(352, -328, "v")],
            badges=[(352, -349)],
        ),
        Line(
            "3호선", "#D4A556", "3",
            paths=[[(-470, -214), (-134, -214), (-134, -112), (240, -112), (240, -45)]],
            badges=[(-508, -214), (212, -45)],
        ),
        Line(
            "2호선", "#3CB44A", "2",
            paths=[[
                (-308, -518), (-308, 0), (88, 0), (88, 112), (248, 112), (248, -92), (566, -92),
            ]],
            bars=[(566, -92, "h")],
            badges=[(-308, -554), (587, -92)],
        ),
        Line(
            "1호선", "#F0602F", "1",
            paths=[[(0, -466), (0, 130), (-578, 130), (-578, 356)]],
            bars=[(-578, 356, "v")],
            badges=[(30, -470), (-578, 377)],
        ),
    ],
    stations=[
        *run("1호선", "범어사 남산 두실 구서 장전 부산대 온천장 명륜", (0, -435), (0, -218), "r"),
        *run("1호선", "시청 양정 부전", (0, -86), (0, -32), "r"),
        *run("1호선", "범내골 범일 좌천", (0, 40), (0, 96), "r"),
        *run(
            "1호선", "부산진 초량 부산역 중앙 남포 자갈치 토성 동대신 서대신 대티 괴정 사하 당리 하단",
            (-42, 130), (-536, 130), "b",
        ),
        *run(
            "1호선", "신평 동매 장림 신장림 낫개 다대포항 다대포해수욕장", (-578, 168), (-578, 336), "r",
        ),
        *run(
            "2호선", "양산 남양산 부산대양산캠퍼스 증산 호포 금곡 동원 율리 화명 수정",
            (-308, -491), (-308, -248), "r",
        ),
        *run("2호선", "구명 구남 모라 모덕 덕포", (-308, -180), (-308, -68), "r"),
        *run("2호선", "감전 주례 냉정 개금 동의대 가야 부암", (-268, 0), (-40, 0), "b"),
        *run("2호선", "전포", (46, 0), (46, 0), "t"),
        Station("국제금융센터·부산은행", 88, 40, "r", "2호선", rows=("국제금융센터·", "부산은행")),
        *run("2호선", "문현", (88, 73), (88, 73), "r"),
        *run("2호선", "지게골 못골 대연", (130, 112), (206, 112), "b"),
        *run("2호선", "경성대·부경대 남천 금련산 광안", (248, 72), (248, -15), "r"),
        *run("2호선", "민락 센텀시티", (292, -92), (336, -92), "b"),
        *run("2호선", "동백 해운대 중동 장산", (428, -92), (544, -92), "b"),
        *run("3호선", "체육공원 강서구청 구포", (-434, -214), (-350, -214), "b"),
        *run("3호선", "숙등 남산정 만덕", (-262, -214), (-178, -214), "b"),
        *run("3호선", "사직", (-134, -144), (-134, -144), "l"),
        *run("3호선", "종합운동장", (-92, -112), (-92, -112), "b"),
        *run("3호선", "물만골 배산 망미", (70, -112), (208, -112), "b"),
        *run("4호선", "수안 낙민 충렬사 명장 서동 금사", (42, -186), (232, -186), "t"),
        Station("반여농산물시장", 273, -186, "t", "4호선", rows=("반여농산물", "시장")),
        *run("4호선", "석대", (314, -186), (314, -186), "t"),
        *run("4호선", "영산대 윗반송 고촌 안평", (352, -224), (352, -308), "r"),
        *run("부산김해경전철", "괘법르네시떼", (-370, -38), (-370, -38), "b"),
        Station("서부산유통지구", -430, -38, "b", "부산김해경전철", rows=("서부산", "유통지구")),
        *run("부산김해경전철", "공항 덕두 등구", (-478, -82), (-478, -170), "l"),
        *run("부산김해경전철", "평강 대사 불암 지내 김해대학", (-520, -252), (-668, -252), "b"),
        *run(
            "부산김해경전철",
            "인제대 김해시청 부원 봉황 수로왕릉 박물관 연지공원 장신대 가야대",
            (-706, -290), (-706, -514), "r",
        ),
        *run("양산선", "사송 내송 양산시청", (-75, -526), (-231, -526), "b"),
        *run("양산선", "신기 북정", (-352, -526), (-394, -526), "b"),
        *run("동해선", "부전_동해선 거제해맞이", (-46, -44), (-46, -74), "l"),
        *run("동해선", "동래_동해선 안락 부산원동 재송 센텀", (50, -148), (234, -148), "b"),
        *run(
            "동해선",
            "신해운대 송정 오시리아 기장 일광 좌천_동해선 월내 서생 남창 망양 덕하 개운포 태화강 북울산",
            (424, -136), (424, -500), "r",
        ),
    ],
    transfers=[
        Transfer("노포", [("양산선", 0, -474), ("1호선", 0, -466)], "l"),
        Transfer("양산중앙", [("양산선", -308, -526), ("2호선", -308, -518)], "r", dy=6),
        Transfer("덕천", [("2호선", -308, -222), ("3호선", -308, -214)], "r", dy=-6),
        Transfer("대저", [("부산김해경전철", -478, -214), ("3호선", -470, -214)], "t", dx=9.4),
        Transfer("수영", [("3호선", 240, -45), ("2호선", 248, -45)], "r"),
        Transfer("미남", [("3호선", -134, -186), ("4호선", -126, -186)], "l"),
        Transfer("벡스코", [("동해선", 384, -100), ("2호선", 384, -92)], "t"),
        Transfer("사상", [("부산김해경전철", -316, -38), ("2호선", -308, -38)], "r"),
        Transfer("교대", [("1호선", 0, -156), ("동해선", 0, -148)], "r", dy=-6),
        Transfer("동래", [("1호선", 0, -194), ("4호선", 0, -186)], "l", dy=-6),
        Transfer("서면", [("2호선", 0, 0), ("1호선", 0, 8)], "r", dy=6),
        Transfer("연산", [("1호선", 0, -120), ("3호선", 0, -112)], "r", dy=-6),
        Transfer("거제", [("3호선", -46, -112), ("동해선", -46, -104)], "r", dy=6),
    ],
)

# 대구: (0, 0)은 반월당. 북쪽이 위다. 2호선이 동서로, 1호선과 3호선이 남북으로 지나고
# 3호선은 청라언덕에서 남산을 돌아 명덕에서 1호선과 직각으로 만난다.
# 대경선은 달성공원과 북구청 사이에서 3호선을, 사월과 정평 사이에서 2호선을 지난다.
DAEGU = RegionMap(
    box=(-560, -460, 680, 290),
    lines=[
        Line(
            "대경선", "#0054A6", "대경",
            paths=[[(-387, -100), (45, -100), (92, -147), (489, -147), (489, 122)]],
            bars=[(-387, -100, "h"), (489, 122, "v")],
            badges=[(-408, -100), (489, 143)],
        ),
        Line(
            "3호선", "#FFB100", "3",
            paths=[[
                (-450, -396), (-450, -205), (-70, -205), (-70, 80), (322, 80), (322, 229),
            ]],
            bars=[(-450, -396, "v"), (322, 229, "v")],
            badges=[(-450, -417), (322, 250)],
        ),
        Line(
            "2호선", "#00AA80", "2",
            paths=[[(-516, -165), (-516, 0), (622, 0)]],
            bars=[(-516, -165, "v"), (622, 0, "h")],
            badges=[(-516, -186), (643, 0)],
        ),
        Line(
            "1호선", "#D93F5C", "1",
            paths=[[(-507, 212), (0, 212), (0, -155), (578, -155), (578, -351)]],
            bars=[(-507, 212, "h"), (578, -351, "v")],
            badges=[(-528, 212), (578, -372)],
        ),
    ],
    stations=[
        *run(
            "1호선", "설화명곡 화원 대곡 진천 월배 상인 월촌 송현 서부정류장 대명 안지랑",
            (-485, 212), (-45, 212), "b",
        ),
        *run("1호선", "현충로 영대병원 교대", (0, 174), (0, 112), "r"),
        *run("1호선", "중앙로", (0, -46), (0, -46), "r"),
        *run("1호선", "칠성시장 신천", (55, -155), (107, -155), "t"),
        *run(
            "1호선", "동구청 아양교 동촌 해안 방촌 용계 율하 신기 반야월",
            (205, -155), (533, -155), "t",
        ),
        *run("1호선", "각산 안심 대구한의대병원 부호 하양", (578, -195), (578, -331), "l"),
        *run("2호선", "문양 다사 대실 강창", (-516, -145), (-516, -40), "r"),
        *run(
            "2호선", "계명대 성서산업단지 이곡 용산 죽전 감삼 두류 내당 반고개",
            (-471, 0), (-115, 0), "b",
        ),
        *run(
            "2호선", "경대병원 대구은행 범어 수성구청 만촌 담티 연호 수성알파시티 고산 신매 사월",
            (62, 0), (466, 0), "b",
        ),
        *run("2호선", "정평 임당 영남대", (512, 0), (600, 0), "b"),
        *run("3호선", "칠곡경대병원 학정 팔거 동천 칠곡운암", (-450, -376), (-450, -244), "r"),
        *run(
            "3호선", "구암 태전 매천 매천시장 팔달 공단 만평 팔달시장",
            (-406, -205), (-114, -205), "b",
        ),
        *run("3호선", "원대 북구청", (-70, -166), (-70, -133), "l"),
        *run("3호선", "달성공원 서문시장", (-70, -68), (-70, -36), "l"),
        *run("3호선", "남산", (-70, 37), (-70, 37), "l"),
        *run("3호선", "건들바위 대봉교 수성시장", (48, 80), (138, 80), "b"),
        Station("수성구민운동장", 186, 80, "b", "3호선", rows=("수성구민", "운동장")),
        *run("3호선", "어린이세상 황금", (234, 80), (278, 80), "b"),
        *run("3호선", "수성못 지산 범물 용지", (322, 119), (322, 209), "r"),
        *run("대경선", "구미 사곡 북삼 왜관 서대구", (-365, -100), (-129, -100), "b"),
        *run("대경선", "경산", (489, 100), (489, 100), "r"),
    ],
    transfers=[
        Transfer("청라언덕", [("2호선", -70, 0), ("3호선", -70, 8)], "r", dy=6),
        Transfer("반월당", [("2호선", 0, 0), ("1호선", 0, 8)], "r", dy=6),
        Transfer("명덕", [("1호선", 0, 72), ("3호선", 0, 80)], "r", dy=-6),
        Transfer("대구역", [("대경선", 0, -100), ("1호선", 0, -92)], "r", dy=6),
        Transfer("동대구역", [("1호선", 156, -155), ("대경선", 156, -147)], "b"),
    ],
)

# 광주: 사이버스테이션 노선도의 ㄹ자 배치. (0, 0)은 평동.
GWANGJU = RegionMap(
    box=(-175, -104, 465, 296),
    lines=[
        Line(
            "1호선", "#009088", "1",
            paths=[[(-22, 0), (339, 0), (339, 96), (-49, 96), (-49, 192), (312, 192)]],
            bars=[(-22, 0, "h"), (312, 192, "h")],
            badges=[(-43, 0), (333, 192)],
        ),
    ],
    stations=[
        *run("1호선", "평동 도산 광주송정 송정공원 공항 김대중컨벤션센터", (0, 0), (290, 0), "b"),
        *run("1호선", "상무", (339, 48), (339, 48), "r"),
        *run("1호선", "운천 쌍촌 화정 농성 돌고개 양동시장", (290, 96), (0, 96), "b"),
        *run("1호선", "금남로5가", (-49, 144), (-49, 144), "r"),
        *run("1호선", "금남로4가 문화전당 남광주 학동·증심사입구 소태 녹동", (0, 192), (290, 192), "b"),
    ],
    transfers=[],
)

# 대전: 공사가 배포하는 원본의 계단 모양. 꼭짓점에 걸린 역(현충원 · 정부청사 · 탄방)은
# 모서리를 둥글리면서 바로 옆 직선으로 옮겼다. (0, 0)은 반석.
DAEJEON = RegionMap(
    box=(-52, -84, 760, 376),
    lines=[
        Line(
            "1호선", "#007448", "1",
            paths=[[(0, -22), (0, 146), (288, 146), (288, 306), (690, 306)]],
            bars=[(0, -22, "v"), (690, 306, "h")],
            badges=[(0, -43), (711, 306)],
        ),
    ],
    stations=[
        *run("1호선", "반석 지족 노은 월드컵경기장", (0, 0), (0, 105), "r"),
        *run("1호선", "현충원 구암 유성온천 갑천 월평 갈마", (44, 146), (244, 146), "b"),
        *run("1호선", "정부청사 시청 탄방", (288, 189), (288, 263), "r"),
        *run(
            "1호선", "용문 오룡 서대전네거리 중구청 중앙로 대전역 대동 신흥 판암",
            (332, 306), (668, 306), "b",
        ),
    ],
    transfers=[],
)

REGIONS = {"busan": BUSAN, "daegu": DAEGU, "gwangju": GWANGJU, "daejeon": DAEJEON}

# ── 그리기 ──────────────────────────────────────────────────────────────────
DIGITS = {
    "1": "m14.49,17.52h-1.92v-7.38h-.05l-2.11,1.32v-1.69l2.27-1.45h1.8v9.19Z",
    "2": "m9.59,16.14l3.3-3.03c.86-.83,1.32-1.33,1.32-2.06,0-.81-.62-1.32-1.46-1.32"
    "s-1.42.55-1.42,1.42h-1.82c-.01-1.8,1.32-2.95,3.26-2.95s3.28,1.12,3.28,2.72"
    "c0,1.04-.51,1.9-2.4,3.62l-1.4,1.36v.05h3.92v1.57h-6.58v-1.38Z",
    "3": "m9.32,14.93h1.93c.04.69.7,1.14,1.59,1.14s1.57-.52,1.56-1.26c.01-.75-.66-1.28"
    "-1.74-1.28h-.85v-1.41h.85c.9,0,1.54-.5,1.54-1.22s-.53-1.18-1.35-1.18-1.49.46"
    "-1.51,1.16h-1.83c.03-1.59,1.46-2.68,3.34-2.68s3.2,1.13,3.19,2.59c.01,1.03-.71"
    ",1.76-1.74,1.94v.08c1.35.17,2.09.99,2.08,2.13.01,1.57-1.49,2.7-3.55,2.7"
    "s-3.47-1.12-3.5-2.72Z",
}


def text_width(text: str, size: float) -> float:
    """Pretendard Bold 기준 어림값. 겹침 검사용이라 조금 넉넉하게 잡는다."""
    return sum(size * (0.35 if ch == "·" else 0.65 if ch.isascii() else 0.9) for ch in text)


def num(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".")


def css_class(name: str) -> str:
    """숫자로 시작하는 class 이름은 CSS에서 이스케이프해야 한다."""
    escaped = name.replace("·", "\\·")
    return f"\\3{escaped[0]}{escaped[1:]}" if escaped[0].isdigit() else escaped


def trace(points: list[tuple], radius: float = RADIUS) -> tuple[str, list[Point]]:
    """꺾이는 점을 둥글린 path 문자열과, 검사용으로 촘촘히 찍은 점들."""
    ends = [(p[-2], p[-1]) for p in points]
    d = f"M{num(ends[0][0])},{num(ends[0][1])}"
    samples: list[Point] = [ends[0]]

    def straight(to: Point) -> None:
        nonlocal d
        x0, y0 = samples[-1]
        steps = max(1, int(math.dist((x0, y0), to)))
        samples.extend(
            (x0 + (to[0] - x0) * i / steps, y0 + (to[1] - y0) * i / steps)
            for i in range(1, steps + 1)
        )
        d += f"L{num(to[0])},{num(to[1])}"

    def arc(r: float, sweep: int, to: Point) -> None:
        nonlocal d
        x0, y0 = samples[-1]
        half = math.dist((x0, y0), to) / 2
        h = math.sqrt(max(0.0, r * r - half * half))
        ux, uy = (to[0] - x0) / (2 * half), (to[1] - y0) / (2 * half)
        s = 1 if sweep else -1
        cx, cy = (x0 + to[0]) / 2 - s * uy * h, (y0 + to[1]) / 2 + s * ux * h
        a0 = math.atan2(y0 - cy, x0 - cx)
        turn = (math.atan2(to[1] - cy, to[0] - cx) - a0) % (2 * math.pi)
        if not sweep:
            turn -= 2 * math.pi
        steps = max(4, int(abs(turn) * r))
        samples.extend(
            (cx + r * math.cos(a0 + turn * i / steps), cy + r * math.sin(a0 + turn * i / steps))
            for i in range(1, steps + 1)
        )
        d += f"A{num(r)},{num(r)} 0 0 {sweep} {num(to[0])},{num(to[1])}"

    for i in range(1, len(points)):
        if points[i][0] == "arc":
            arc(points[i][1], points[i][2], ends[i])
            continue
        p, corner = ends[i - 1], ends[i]
        if i + 1 == len(points) or points[i + 1][0] == "arc":
            straight(corner)
            continue
        q = ends[i + 1]
        a, b = math.dist(p, corner), math.dist(corner, q)
        u = ((corner[0] - p[0]) / a, (corner[1] - p[1]) / a)
        v = ((q[0] - corner[0]) / b, (q[1] - corner[1]) / b)
        cross = u[0] * v[1] - u[1] * v[0]
        theta = math.acos(max(-1.0, min(1.0, u[0] * v[0] + u[1] * v[1])))
        cut = radius * math.tan(theta / 2)
        straight((corner[0] - u[0] * cut, corner[1] - u[1] * cut))
        arc(radius, 1 if cross > 0 else 0, (corner[0] + v[0] * cut, corner[1] + v[1] * cut))
    return d, samples


SIDES = {"r": (1, 0), "l": (-1, 0), "b": (0, 1), "t": (0, -1)}


def direction(side: str | float) -> tuple[float, float]:
    if isinstance(side, str):
        return SIDES[side]
    return math.cos(math.radians(side)), math.sin(math.radians(side))


def mark(station: str, x: float, y: float, side: str | float, width: float) -> str:
    """선을 글자 쪽에서 파고드는 흰 눈금."""
    ux, uy = direction(side)
    half, r, depth = width / 2, (1.6 if width == THICK else 0.8), (2.0 if width == THICK else 0.9)

    def at(along: float, across: float) -> str:
        return f"{num(x + ux * along - uy * across)},{num(y + uy * along + ux * across)}"

    out, inner = half + 0.3, half - depth
    return (
        f'<path class="mark" data-station="{station}" d="M{at(out, r)}L{at(inner, r)}'
        f'A{r},{r} 0 0 1 {at(inner, -r)}L{at(out, -r)}Z"/>'
    )


def label_origin(side: str | float, x: float, y: float, reach: float) -> tuple[float, float, str]:
    """글자 기준점. reach는 선 중심에서 가장자리까지의 거리."""
    if not isinstance(side, str):
        ux, uy = direction(side)
        return x + (reach + 4.6) * ux, y + (reach + 4.6) * uy + 3.4, "start" if ux > 0 else "end"
    if side == "r":
        return x + reach + 4.6, y + 3.4, "start"
    if side == "l":
        return x - reach - 4.6, y + 3.4, "end"
    if side == "b":
        return x, y + reach + 11.6, "middle"
    return x, y - reach - 5.0, "middle"


def transfer_origin(side: str, x: float, y: float, reach: float) -> tuple[float, float, str]:
    """환승역 글자 기준점. 보통역보다 심볼에 조금 더 붙인다."""
    ux, uy = SIDES[side]
    x, y, anchor = label_origin(side, x, y, reach)
    return x - ux * 1.7, y - uy * 1.2, anchor


Box = tuple[float, float, float, float]


def text_box(text: str, x: float, y: float, anchor: str) -> Box:
    w = text_width(text, FONT)
    left = {"start": x, "end": x - w, "middle": x - w / 2}[anchor]
    return left, y - 8.0, left + w, y + 1.6


def hits(a: Box, b: Box) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def draw(region: str, spec: RegionMap) -> str:
    spec = spec.shifted()
    width, height = spec.size
    errors: list[str] = []
    by_id = {line.id: line for line in spec.lines}
    traced = {line.id: [trace(p) for p in line.paths] for line in spec.lines}
    texts: list[tuple[str, Box]] = []
    solids: list[tuple[str, Box]] = []
    out_marks: list[str] = []
    out_stations: list[str] = []

    def require_on_line(name: str, line: str, x: float, y: float, slack: float = 1.2) -> None:
        gap = min(math.dist((x, y), p) for _, pts in traced[line] for p in pts)
        if gap > slack:
            errors.append(f"{name}: {line} 위에 있지 않음 ({gap:.1f})")

    def add_text(name: str, rows: tuple[str, ...], lines: list[str], x, y, anchor, side) -> None:
        if side == "t":
            y -= 10 * (len(rows) - 1)
        elif side != "b":
            y -= 5 * (len(rows) - 1)
        for i, row in enumerate(rows):
            texts.append((name, text_box(row, x, y + 10 * i, anchor)))
        body = rows[0] if len(rows) == 1 else "".join(
            f'<tspan x="0" y="{10 * i}">{row}</tspan>' for i, row in enumerate(rows)
        )
        anchor_attr = "" if anchor == "start" else f' text-anchor="{anchor}"'
        out_stations.append(
            f'<text id="{name}" class="station {" ".join(lines)}"{anchor_attr} '
            f'transform="translate({num(x)} {num(y)})" visibility="hidden">{body}</text>'
        )

    for s in spec.stations:
        w = by_id[s.line].width
        require_on_line(s.name, s.line, s.x, s.y)
        out_marks.append(mark(s.name, s.x, s.y, s.side, w))
        x, y, anchor = label_origin(s.side, s.x, s.y, w / 2)
        add_text(s.name, s.rows or (s.name.split("_")[0],), [s.line], x + s.dx, y + s.dy, anchor, s.side)

    out_transfers: list[str] = []
    for t in spec.transfers:
        for line, x, y in t.dots:
            # 원호 위에서는 점을 나란히 두려고 선 폭 안에서 조금 비켜 놓는다.
            require_on_line(t.name, line, x, y, slack=2.0)
        xs, ys = [d[1] for d in t.dots], [d[2] for d in t.dots]
        x0, x1, y0, y1 = min(xs) - 4.9, max(xs) + 4.9, min(ys) - 4.9, max(ys) + 4.9
        horizontal = x1 - x0 > y1 - y0
        if horizontal:
            x0, x1 = x0 - 0.9, x1 + 0.9
        else:
            y0, y1 = y0 - 0.9, y1 + 0.9
        solids.append((t.name, (x0 - 0.9, y0 - 0.9, x1 + 0.9, y1 + 0.9)))
        rect = f'x="{num(x0)}" y="{num(y0)}" width="{num(x1 - x0)}" height="{num(y1 - y0)}" rx="4.9"'
        dots = "".join(
            f'\n            <circle class="fill {line}" cx="{num(x)}" cy="{num(y)}" r="2.4"/>'
            for line, x, y in t.dots
        )
        out_transfers.append(
            f'        <g class="transfer" data-station="{t.name}">\n'
            f'            <rect class="transferFill" {rect}/>\n'
            f'            <rect class="transferBorder" {rect}/>{dots}\n        </g>'
        )
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
        reach = (x1 - x0) / 2 if t.side in "rl" else (y1 - y0) / 2
        x, y, anchor = transfer_origin(t.side, cx, cy, reach)
        add_text(t.name, (t.name,), [d[0] for d in t.dots], x + t.dx, y + t.dy, anchor, t.side)

    out_lines: list[str] = []
    out_badges: list[str] = []
    for line in spec.lines:
        thin = ' class="thin"' if line.width == THIN else ""
        shapes = [d for d, _ in traced[line.id]]
        reach = 7 if line.width == THICK else 4.3
        for x, y, way in line.bars:
            require_on_line("종착 막대", line.id, x, y)
            shapes.append(
                f"M{num(x)},{num(y - reach)}V{num(y + reach)}"
                if way == "h"
                else f"M{num(x - reach)},{num(y)}H{num(x + reach)}"
            )
        body = "\n".join(f'            <path{thin} d="{d}"/>' for d in shapes)
        out_lines.append(f'        <g class="line {line.id}">\n{body}\n        </g>')
        rows = line.symbol.split("/")
        size = {1: 13, 2: 10}.get(len(line.symbol), 8 if len(rows) > 1 else 9)
        for x, y in line.badges:
            solids.append((f"{line.id} 기호", (x - BADGE_R, y - BADGE_R, x + BADGE_R, y + BADGE_R)))
            spans = "".join(
                f'<text class="circleText" x="{num(x)}" '
                f'y="{num(y + size * 0.36 + (i - (len(rows) - 1) / 2) * 8.6)}" '
                f'text-anchor="middle" font-size="{size}">{row}</text>'
                for i, row in enumerate(rows)
            )
            out_badges.append(
                f'        <g class="circle {line.id}"><circle class="fill {line.id}" '
                f'cx="{num(x)}" cy="{num(y)}" r="{BADGE_R}"/>{spans}</g>'
            )

    # ── 검사 ──
    names = [s.name for s in spec.stations] + [t.name for t in spec.transfers]
    errors += [f"역 이름 중복: {n}" for n in {n for n in names if names.count(n) > 1}]
    for i, (name, box) in enumerate(texts):
        if box[0] < 4 or box[1] < 4 or box[2] > width - 4 or box[3] > height - 4:
            errors.append(f"화면 밖: {name}")
        errors += [f"글자끼리 겹침: {name} / {n}" for n, b in texts[i + 1:] if n != name and hits(box, b)]
        errors += [f"글자가 심볼과 겹침: {name} / {n}" for n, b in solids if hits(box, b)]
        for line in spec.lines:
            pad = line.width / 2
            for _, pts in traced[line.id]:
                if any(box[0] - pad < x < box[2] + pad and box[1] + 0.8 - pad < y < box[3] - 1 + pad for x, y in pts):
                    errors.append(f"글자가 선과 겹침: {name} / {line.id}")
    for i, (name, box) in enumerate(solids):
        errors += [f"심볼끼리 겹침: {name} / {n}" for n, b in solids[i + 1:] if hits(box, b)]
    if errors:
        print(f"[{region}]\n  " + "\n  ".join(dict.fromkeys(errors)))
        FAILED.append(region)

    colors = "\n".join(
        f"      .line.{css_class(line.id)} {{ stroke: {line.color}; }} "
        f".fill.{css_class(line.id)} {{ fill: {line.color}; }}"
        for line in spec.lines
    )

    def group(name: str, items: list[str]) -> str:
        return f'    <g id="{name}">\n' + "\n".join(items) + "\n    </g>"

    indent = "        "
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<!-- scripts/draw_region_maps.py가 만든 파일. 직접 고치지 않는다. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}">
    <defs><style>
      @font-face {{ font-family: Pretendard; src: url('../fonts/Pretendard-Regular.subset.woff2'); font-weight: 400; }}
      @font-face {{ font-family: Pretendard; src: url('../fonts/Pretendard-Bold.woff2'); font-weight: 700; }}
      .white, .transferFill, .mark {{ fill: #FFFFFF; }}
      .line {{ fill: none; stroke-width: 4.8; }}
      .line .thin {{ stroke-width: 2.4; }}
      .transferBorder {{ fill: none; stroke: #2c2522; stroke-width: 1.8; }}
      .station, .circleText {{ font-family: Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; font-weight: 700; }}
      .station {{ font-size: {FONT}px; }}
      .circleText {{ fill: #FFFFFF; }}
{colors}
    </style></defs>
    <rect class="white" width="{width}" height="{height}"/>
{group("lines", out_lines)}
{group("circles", out_badges)}
{group("marks", [indent + m for m in out_marks])}
{group("transfers", out_transfers)}
{group("stations", [indent + s for s in out_stations])}
</svg>
"""


FAILED: list[str] = []


def circle_svg(line: Line) -> str:
    glyph = (
        f'<path fill="#ffffff" d="{DIGITS[line.symbol]}"/>'
        if line.symbol in DIGITS
        else '<text fill="#ffffff" x="12.65" y="17.1" text-anchor="middle" font-size="11.6" '
        'font-weight="700" letter-spacing="-0.4" font-family="Pretendard, &quot;Apple SD '
        f'Gothic Neo&quot;, sans-serif">{line.symbol}</text>'
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25.7 25.7">\n'
        f'  <path fill="{line.color}" d="m25.7,12.85c0,7.1-5.75,12.85-12.85,12.85S0,19.95,0,12.85'
        ',5.77,0,12.85,0c7.1,0,12.85,5.76,12.85,12.85"/>\n'
        f"  {glyph}\n</svg>\n"
    )


def main() -> None:
    drawn = {region: draw(region, spec) for region, spec in REGIONS.items()}
    if FAILED:
        raise SystemExit(1)
    for region, svg in drawn.items():
        (MAPS / f"{region}.svg").write_text(svg, encoding="utf-8")
        folder = CIRCLES / region
        folder.mkdir(parents=True, exist_ok=True)
        for line in REGIONS[region].lines:
            # 부산은 원래 있던 심볼을 그대로 쓰고, 새로 생긴 양산선과 색을 고친 동해선만 만든다.
            if region != "busan" or line.id in ("양산선", "동해선"):
                (folder / f"{line.id}.svg").write_text(circle_svg(line), encoding="utf-8")
        w, h = REGIONS[region].size
        print(f"public/maps/{region}.svg: 역 {svg.count('class=\"station')}개, {w}×{h} ({w / h:.2f}:1)")


if __name__ == "__main__":
    main()
