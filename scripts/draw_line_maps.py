#!/usr/bin/env python3
"""노선 하나만 놓고 할 때 쓰는 노선도를 그린다.

    python3 scripts/draw_line_maps.py

짧은 노선은 일직선, 긴 노선은 열차 안 노선도처럼 몇 줄로 접고, 2호선은 한 바퀴 도는 고리로 그린다.
역 간격은 고르게 두고, 어느 쪽에서 시작해 어느 쪽으로 접을지는 지역 노선도의 동서남북에 맞춘다. 환승 노선은 이름의 반대쪽에 그 노선의 색으로 적는다.

노선마다 가로로 넓은 화면용(wide)과 세로로 긴 화면용(tall)을 만든다.
wide는 역을 가로로 늘어놓고 이름을 아래에, tall은 세로로 늘어놓고 이름을 오른쪽에 적는다.
출력: public/maps/lines/<지역>-<노선 순번>-<wide|tall>.svg

역 이름 · id · 환승 노선은 지역 노선도에서 가져온다. 그래서 정답 판정은 어느 노선도로 하든 같다.
노선도의 역이 바뀌면 아래 역 순서를 고친 뒤 다시 그린다. 역이 빠지거나 글자가 겹치면 실패한다.
노선이 하나뿐인 광주 · 대전은 지역 노선도를 그대로 쓴다.
"""

from __future__ import annotations

import math
import re
import xml.etree.ElementTree as ET
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field, replace

from draw_region_maps import FONT, Box, css_class, hits, num, text_box, text_width, trace
from gen_map_data import CIRCLES, LINE_ORDER, MAPS, flatten_circle

OUT = MAPS / "lines"

# 치수의 단위는 지역 노선도와 같다. 글자 크기도 같으므로 앱은 두 노선도를 똑같이 다룬다.
WIDTH = 4.4
RADIUS = 20.0
LABEL = 9.5  # 노선 중심에서 역 이름까지
TEXT_ROW = 10.5
TAG = 7.5  # 노선 중심에서 환승 표시까지
TAG_FONT = 6.6
TAG_SIZE = 9.4
TAG_ROW = 10.4
BADGE = 20.0  # 종점의 노선 기호 지름
PAD = 12.0
TWIG = 23.0  # 한 역짜리 가지의 길이

PITCH = {"wide": 30.0, "tall": 22.0}  # 최소 역 간격
TURN = {"wide": 0.85, "tall": 1.25}  # 줄 끝의 역에서 꺾이는 곳까지 (역 간격의 배수)
STRIP_GAP = {"wide": 9.0, "tall": 10.0}

# 노선도가 놓일 자리의 크기(px).
SCREENS = {"wide": (1080, 740), "tall": (366, 560)}
# 역이 적은 노선이 너무 크게 보이지 않게 하는 최소 크기.
MIN_SIZE = {"wide": (420, 288), "tall": (200, 306)}
# 휴대폰에서 키보드 위에 남는 자리. 여기에 다 넣어도 글자가 READABLE px은 되는 짧은 노선은
# 이 자리에 맞춰 네모나게 접는다. 나머지는 세로로 길게 두고, 키보드가 올라오면 앱이 일부만 보여 준다.
TYPING_SCREEN, TYPING_MIN = (366, 205), (200, 112)
READABLE = 9.0
# 역 이름이 이만큼(px) 크게 보이면 줄을 더 접지 않는다.
COMFORT = {"wide": 13.5, "tall": 10.4}

SHORT = {
    "경의·중앙선": "경의중앙", "수인·분당선": "수인분당", "의정부경전철": "의정부",
    "김포골드라인": "김포골드", "공항철도": "공항", "부산김해경전철": "부산김해",
}

# 가로로 늘어놓을 때 두 줄로 나눠 적는 역 이름.
BREAKS = {
    name.replace("|", ""): name.split("|")
    for name in (
        "4·19|민주묘지 가산|디지털단지 가정|중앙시장 간석|오거리 거제|해맞이 검단|사거리 검단|호수공원 경기도청|북부청사 경성대·|부경대 경인교대|입구 "
        "경전철|의정부 고속|터미널 공항|화물청사 광명|사거리 괘법|르네시떼 구로|디지털단지 국제금융센터·|부산은행 국제|업무지구 국회|의사당 남동인더스|파크 남부|터미널 "
        "남한산성|입구 다대포|해수욕장 단대|오거리 대구한의대|병원 대모산|입구 동대문역사|문화공원 동두천|중앙 디지털|미디어시티 모래내|시장 문학|경기장 미아|사거리 "
        "반여농산물|시장 별내|별가람 보라매|공원 보라매|병원 부산대|양산캠퍼스 부천|종합운동장 부평|삼거리 북한산|보국문 북한산|우이 삼산|체육관 삼양|사거리 "
        "서부산|유통지구 서부|여성회관 서부|정류장 서울대|벤처타운 서울대|입구 서울지방|병무청 석바위|시장 석천|사거리 성서|산업단지 성신여대|입구 세종|대왕릉 "
        "센트럴|파크 송도달빛|축제공원 수성구민|운동장 수성|알파시티 숭실대|입구 시청·|용인대 신검단|중앙 신대방|삼거리 신둔|도예촌 신정|네거리 아시아드|경기장 "
        "암사역사|공원 압구정|로데오 양재|시민의숲 어린이|대공원 어린이|세상 영등포|구청 영등포|시장 올림픽|공원 용인|중앙시장 월드컵|경기장 을지로|입구 을지로|4가 "
        "의정부|시청 의정부|중앙 인천공항|1터미널 인천공항|2터미널 인천|대공원 인천대|입구 인천|터미널 장자|호수공원 전대·|에버랜드 정부|과천청사 종합|운동장 "
        "주안|국가산단 중앙|보훈병원 지식|정보단지 청계산|입구 청라|국제도시 총신대입구|(이수) 칠곡|경대병원 캠퍼스|타운 테크노|파크 하남|검단산 한국|항공대 한성대|입구 효창|공원앞 "
    ).split()
}

# 역이 많아 촘촘하게 놓는 가로형. 이름 사이를 좁히고, 자리를 많이 차지하는 이름은 더 잘게 나눈다.
TIGHT: dict[str, dict[str, list[str]]] = {
    "1호선": {"종로3가": ["종로", "3가"], "종로5가": ["종로", "5가"]},
    "경의·중앙선": {"디지털미디어시티": ["디지털", "미디어", "시티"]},
}
TIGHT_PITCH = 26.0

ORDER = {
    "seoul": {
        "3호선": "대화 주엽 정발산 마두 백석 대곡 화정 원당 원흥 삼송 지축 구파발 연신내 불광 녹번 홍제 무악재 독립문 "
        "경복궁 안국 종로3가 을지로3가 충무로 동대입구 약수 금호 옥수 압구정 신사 잠원 고속터미널 교대 남부터미널 양재 "
        "매봉 도곡 대치 학여울 대청 일원 수서 가락시장 경찰병원 오금",
        "4호선": "진접 오남 별내별가람 불암산 상계 노원 창동 쌍문 수유 미아 미아사거리 길음 성신여대입구 한성대입구 혜화 "
        "동대문 동대문역사문화공원 충무로 명동 회현 서울역 숙대입구 삼각지 신용산 이촌 동작 이수 사당 남태령 선바위 경마공원 "
        "대공원 과천 정부과천청사 인덕원 평촌 범계 금정 산본 수리산 대야미 반월 상록수 한대앞 중앙 고잔 초지 안산 "
        "신길온천 정왕 오이도",
        "7호선": "장암 도봉산 수락산 마들 노원 중계 하계 공릉 태릉입구 먹골 중화 상봉 면목 사가정 용마산 중곡 군자 "
        "어린이대공원 건대입구 자양 청담 강남구청 학동 논현 반포 고속터미널 내방 이수 남성 숭실대입구 상도 장승배기 "
        "신대방삼거리 보라매 신풍 대림 남구로 가산디지털단지 철산 광명사거리 천왕 온수 까치울 부천종합운동장 춘의 신중동 "
        "부천시청 상동 삼산체육관 굴포천 부평구청 산곡 석남",
        "8호선": "별내 다산 동구릉 구리 장자호수공원 암사역사공원 암사 천호 강동구청 몽촌토성 잠실 석촌 송파 가락시장 문정 "
        "장지 복정 남위례 산성 남한산성입구 단대오거리 신흥 수진 모란",
        "9호선": "개화 김포공항 공항시장 신방화 마곡나루 양천향교 가양 증미 등촌 염창 신목동 선유도 당산 국회의사당 여의도 "
        "샛강 노량진 노들 흑석 동작 구반포 신반포 고속터미널 사평 신논현 언주 선정릉 삼성중앙 봉은사 종합운동장 삼전 "
        "석촌고분 석촌 송파나루 한성백제 올림픽공원 둔촌오륜 중앙보훈병원",
        "경강선": "판교 성남 이매 삼동 경기광주 초월 곤지암 신둔도예촌 이천 부발 세종대왕릉 여주",
        "공항철도": "인천공항2터미널 인천공항1터미널 공항화물청사 운서 영종 청라국제도시 검암 계양 김포공항 마곡나루 "
        "디지털미디어시티 홍대입구 공덕 서울역",
        "김포골드라인": "양촌 구래 마산 장기 운양 걸포북변 사우 풍무 고촌 김포공항",
        "서해선": "일산 풍산 백마 곡산 대곡 능곡 김포공항 원종 부천종합운동장 소사 소새울 시흥대야 신천 신현 시흥시청 "
        "시흥능곡 달미 선부 초지 시우 원시",
        "수인·분당선": "청량리 왕십리 서울숲 압구정로데오 강남구청 선정릉 선릉 한티 도곡 구룡 개포동 대모산입구 수서 복정 "
        "가천대 태평 모란 야탑 이매 서현 수내 정자 미금 오리 죽전 보정 구성 신갈 기흥 상갈 청명 영통 망포 매탄권선 "
        "수원시청 매교 수원 고색 오목천 어천 야목 사리 한대앞 중앙 고잔 초지 안산 신길온천 정왕 오이도 달월 월곶 "
        "소래포구 인천논현 호구포 남동인더스파크 원인재 연수 송도 인하대 숭의 신포 인천",
        "신림선": "샛강 대방 서울지방병무청 보라매 보라매공원 보라매병원 당곡 신림 서원 서울대벤처타운 관악산",
        "신분당선": "신사 논현 신논현 강남 양재 양재시민의숲 청계산입구 판교 정자 미금 동천 수지구청 성복 상현 광교중앙 광교",
        "에버라인": "기흥 강남대 지석 어정 동백 초당 삼가 시청·용인대 명지대 김량장 용인중앙시장 고진 보평 둔전 전대·에버랜드",
        "우이신설선": "북한산우이 솔밭공원 4·19민주묘지 가오리 화계 삼양 삼양사거리 솔샘 북한산보국문 정릉 성신여대입구 "
        "보문 신설동",
        "의정부경전철": "발곡 회룡 범골 경전철의정부 의정부시청 흥선 의정부중앙 동오 새말 경기도청북부청사 효자 곤제 어룡 송산 "
        "탑석",
        "인천1호선": "검단호수공원 신검단중앙 아라 계양 귤현 박촌 임학 계산 경인교대입구 작전 갈산 부평구청 부평시장 부평 동수 "
        "부평삼거리 간석오거리 인천시청 예술회관 인천터미널 문학경기장 선학 신연수 원인재 동춘 동막 캠퍼스타운 테크노파크 "
        "지식정보단지 인천대입구 센트럴파크 국제업무지구 송도달빛축제공원",
        "인천2호선": "검단오류 왕길 검단사거리 마전 완정 독정 검암 검바위 아시아드경기장 서해구청 가정 가정중앙시장 석남 "
        "서부여성회관 인천가좌 가재울 주안국가산단 주안 시민공원 석바위시장 인천시청 석천사거리 모래내시장 만수 남동구청 "
        "인천대공원 운연",
    },
    "busan": {
        "1호선": "노포 범어사 남산 두실 구서 장전 부산대 온천장 명륜 동래 교대 연산 시청 양정 부전 서면 범내골 범일 좌천 "
        "부산진 초량 부산역 중앙 남포 자갈치 토성 동대신 서대신 대티 괴정 사하 당리 하단 신평 동매 장림 신장림 낫개 "
        "다대포항 다대포해수욕장",
        "2호선": "양산중앙 양산 남양산 부산대양산캠퍼스 증산 호포 금곡 동원 율리 화명 수정 덕천 구명 구남 모라 모덕 덕포 사상 "
        "감전 주례 냉정 개금 동의대 가야 부암 서면 전포 국제금융센터·부산은행 문현 지게골 못골 대연 경성대·부경대 남천 "
        "금련산 광안 수영 민락 센텀시티 벡스코 동백 해운대 중동 장산",
        "3호선": "대저 체육공원 강서구청 구포 덕천 숙등 남산정 만덕 미남 사직 종합운동장 거제 연산 물만골 배산 망미 수영",
        "4호선": "미남 동래 수안 낙민 충렬사 명장 서동 금사 반여농산물시장 석대 영산대 윗반송 고촌 안평",
        "부산김해경전철": "사상 괘법르네시떼 서부산유통지구 공항 덕두 등구 대저 평강 대사 불암 지내 김해대학 인제대 김해시청 "
        "부원 봉황 수로왕릉 박물관 연지공원 장신대 가야대",
        "동해선": "부전 거제해맞이 거제 교대 동래 안락 부산원동 재송 센텀 벡스코 신해운대 송정 오시리아 기장 일광 좌천 월내 "
        "서생 남창 망양 덕하 개운포 태화강 북울산",
        "양산선": "노포 사송 내송 양산시청 양산중앙 신기 북정",
    },
    "daegu": {
        "1호선": "설화명곡 화원 대곡 진천 월배 상인 월촌 송현 서부정류장 대명 안지랑 현충로 영대병원 교대 명덕 반월당 중앙로 "
        "대구역 칠성시장 신천 동대구역 동구청 아양교 동촌 해안 방촌 용계 율하 신기 반야월 각산 안심 대구한의대병원 부호 하양",
        "2호선": "문양 다사 대실 강창 계명대 성서산업단지 이곡 용산 죽전 감삼 두류 내당 반고개 청라언덕 반월당 경대병원 "
        "대구은행 범어 수성구청 만촌 담티 연호 수성알파시티 고산 신매 사월 정평 임당 영남대",
        "3호선": "칠곡경대병원 학정 팔거 동천 칠곡운암 구암 태전 매천 매천시장 팔달 공단 만평 팔달시장 원대 북구청 달성공원 "
        "서문시장 청라언덕 남산 명덕 건들바위 대봉교 수성시장 수성구민운동장 어린이세상 황금 수성못 지산 범물 용지",
        "대경선": "구미 사곡 북삼 왜관 서대구 대구역 동대구역 경산",
    },
}

# 지선이나 순환이 있어 한 줄로 이어지지 않는 노선들.
L1_NORTH = (
    "연천 전곡 청산 소요산 동두천 보산 동두천중앙 지행 덕정 덕계 양주 녹양 가능 의정부 회룡 망월사 도봉산 도봉 방학 창동 "
    "녹천 월계 광운대 석계 신이문 외대앞 회기 청량리 제기동 신설동 동묘앞 동대문 종로5가 종로3가 종각 시청 서울역 남영 "
    "용산 노량진 대방 신길 영등포 신도림 구로"
).split()
L1_WEST = (
    "구일 개봉 오류동 온수 역곡 소사 부천 중동 송내 부개 부평 백운 동암 간석 주안 도화 제물포 도원 동인천 인천"
).split()
L1_SOUTH = (
    "가산디지털단지 독산 금천구청 석수 관악 안양 명학 금정 군포 당정 의왕 성균관대 화서 수원 세류 병점 세마 오산대 "
    "오산 진위 송탄 서정리 평택지제 평택 성환 직산 두정 천안 봉명 쌍용 아산 탕정 배방 온양온천 신창"
).split()
# 시청에서 시계 방향으로 한 바퀴.
L2_RING = (
    "시청 을지로입구 을지로3가 을지로4가 동대문역사문화공원 신당 상왕십리 왕십리 한양대 뚝섬 성수 건대입구 구의 강변 "
    "잠실나루 잠실 잠실새내 종합운동장 삼성 선릉 역삼 강남 교대 서초 방배 사당 낙성대 서울대입구 봉천 신림 신대방 "
    "구로디지털단지 대림 신도림 문래 영등포구청 당산 합정 홍대입구 신촌 이대 아현 충정로"
).split()
L2_EAST = "용답 신답 용두 신설동".split()
L2_WEST = "도림천 양천구청 신정네거리 까치산".split()
L5_MAIN = (
    "방화 개화산 김포공항 송정 마곡 발산 우장산 화곡 까치산 신정 목동 오목교 양평 영등포구청 영등포시장 신길 여의도 "
    "여의나루 마포 공덕 애오개 충정로 서대문 광화문 종로3가 을지로4가 동대문역사문화공원 청구 신금호 행당 왕십리 마장 "
    "답십리 장한평 군자 아차산 광나루 천호 강동"
).split()
L5_HANAM = "길동 굽은다리 명일 고덕 상일동 강일 미사 하남풍산 하남시청 하남검단산".split()
L5_MACHEON = "둔촌동 올림픽공원 방이 오금 개롱 거여 마천".split()
L6_MAIN = (
    "신내 봉화산 화랑대 태릉입구 석계 돌곶이 상월곡 월곡 고려대 안암 보문 창신 동묘앞 신당 청구 약수 버티고개 한강진 "
    "이태원 녹사평 삼각지 효창공원앞 공덕 대흥 광흥창 상수 합정 망원 마포구청 월드컵경기장 디지털미디어시티 증산 새절"
).split()
GJ_MAIN = (
    "임진강 운천 문산 파주 월롱 금촌 금릉 운정 야당 탄현 일산 풍산 백마 곡산 대곡 능곡 행신 강매 한국항공대 수색 "
    "디지털미디어시티 가좌 홍대입구 서강대 공덕 효창공원앞 용산 이촌 서빙고 한남 옥수 응봉 왕십리 청량리 회기 중랑 상봉 "
    "망우 양원 구리 도농 양정 덕소 도심 팔당 운길산 양수 신원 국수 아신 오빈 양평 원덕 용문 지평"
).split()
GC_MAIN = (
    "청량리 회기 중랑 상봉 망우 신내 갈매 별내 퇴계원 사릉 금곡 평내호평 천마산 마석 대성리 청평 상천 가평 굴봉산 백양리 "
    "강촌 김유정 남춘천 춘천"
).split()


@dataclass
class Strip:
    """역이 늘어선 한 줄. top번째 칸부터 bottom번째 칸까지 고르게 놓는다. 빈 이름은 비워 두는 칸이다."""

    names: list[str]
    top: float
    bottom: float

    def slot(self, i: int) -> float:
        n = len(self.names) - 1
        return self.top + (self.bottom - self.top) * i / n if n else self.top


# 선이 지나는 점. 역 이름이거나 (줄 번호, 칸).
Stop = str | tuple[int, float]


@dataclass
class Layout:
    strips: list[Strip]
    paths: list[list[Stop]]
    ends: list[tuple[str, int]]  # 노선 기호를 달 종점: (역 이름, 앞쪽 -1 | 뒤쪽 1)
    beside: set[str] = field(default_factory=set)  # 지선이 나가는 자리라 환승 표시를 옆으로 비키는 역
    twigs: dict[str, str] = field(default_factory=dict)  # 한 역짜리 가지: 역 이름 → 갈림역


def split(names: list[str], count: int) -> list[list[str]]:
    """앞쪽부터 되도록 고르게 나눈다."""
    base, extra = divmod(len(names), count)
    out, at = [], 0
    for i in range(count):
        size = base + (i < extra)
        out.append(names[at:at + size])
        at += size
    return out


def snake(names: list[str], count: int, turn: float, first: int = 0, forward: bool = True, last: float | None = None):
    """여러 줄로 접는다. (줄들, 선, 종점의 방향)을 돌려준다."""
    parts = split(names, count)
    if last is None:
        last = max(len(p) for p in parts) - 1
    strips, path = [], []
    for i, part in enumerate(parts):
        ahead = forward == (i % 2 == 0)
        strips.append(Strip(part if ahead else part[::-1], 0, last))
        if i:
            edge = -turn if ahead else last + turn
            path += [(first + i - 1, edge), (first + i, edge)]
        path += [part[0], part[-1]]
    return strips, path, 1 if forward == (count % 2 == 1) else -1


def plain(names: list[str], count: int, shape: str) -> Layout:
    strips, path, way = snake(names, count, TURN[shape])
    return Layout(strips, [path], [(names[0], -1), (names[-1], way)])


def fork(trunk: list[str], count: int, branches: list[tuple[list[str], int]], shape: str) -> Layout:
    """본선 끝에서 갈라지는 노선. 지선들은 본선이 끝난 쪽 가장자리를 함께 타고 내려간다."""
    turn = TURN[shape]
    last = max(math.ceil(len(n) / c) for n, c in [(trunk, count), *branches]) - 1
    strips, path, way = snake(trunk, count, turn, last=last)
    edge = last + turn if way > 0 else -turn
    layout = Layout(strips, [path], [(trunk[0], -1)])
    for i, (names, folds) in enumerate(branches):
        first = len(layout.strips)
        more, route, out = snake(names, folds, turn, first, way < 0, last)
        # 역이 적은 줄은 갈라진 쪽에 붙인다. 되돌아와 끝나는 줄은 가장자리를 타는 선을 비켜야 한다.
        for k, strip in enumerate(more):
            room = last - (len(strip.names) - 1)
            back = out == way and k == len(more) - 1 and i < len(branches) - 1
            size = (len(strip.names) - 1) if folds == 1 else last - (2 * turn if back else 0)
            assert room >= 0
            strip.top, strip.bottom = (last - size, last) if way > 0 else (0, size)
            if back:
                strip.top, strip.bottom = (0, size) if way > 0 else (last - size, last)
        layout.strips += more
        layout.paths.append([trunk[-1], (count - 1, edge), (first, edge), *route])
        layout.ends.append((names[-1], out))
    return layout


def mirror(layout: Layout, along: bool, across: bool) -> Layout:
    """늘어놓은 방향이나 줄을 쌓은 방향으로 뒤집는다."""
    last, count = max(s.bottom for s in layout.strips), len(layout.strips)
    strips = [
        Strip(s.names[::-1], last - s.bottom, last - s.top) if along else replace(s) for s in layout.strips
    ][:: -1 if across else 1]

    def moved(stop: Stop) -> Stop:
        if isinstance(stop, str):
            return stop
        return (count - 1 - stop[0] if across else stop[0], last - stop[1] if along else stop[1])

    return Layout(
        strips,
        [[moved(s) for s in path] for path in layout.paths],
        [(n, -way if along else way) for n, way in layout.ends],
        layout.beside,
        layout.twigs,
    )


# 종점 말고도 방향을 맞춰 볼 역. 6호선의 서쪽 끝과 1호선이 갈라지는 곳.
LANDMARKS = ("불광", "구로")


def likeness(layout: Layout, shape: str, places: dict[str, tuple[float, float]]) -> float:
    """역의 자리가 지역 노선도의 동서남북과 얼마나 맞는지. 1이면 꼭 맞고 -1이면 거꾸로다."""
    spots = [(places[n], s.slot(j), i) for i, s in enumerate(layout.strips) for j, n in enumerate(s.names) if n]

    def match(a: list[float], b: list[float]) -> float:
        ma, mb = sum(a) / len(a), sum(b) / len(b)
        size = math.sqrt(sum((v - ma) ** 2 for v in a) * sum((v - mb) ** 2 for v in b))
        return sum((v - ma) * (w - mb) for v, w in zip(a, b)) / size if size else 0.0

    east, south = [p[0] for p, _, _ in spots], [p[1] for p, _, _ in spots]
    along, across = [s for _, s, _ in spots], [float(i) for _, _, i in spots]
    spans = max(east) - min(east), max(south) - min(south)
    if len(layout.strips) == 1:
        # 한 줄이면 노선이 길게 뻗은 쪽만 본다. 서쪽이나 북쪽이 앞에 온다.
        return match(along, east if spans[0] >= spans[1] else south)
    x, y = (along, across) if shape == "wide" else (across, along)
    whole = (match(x, east) * spans[0] + match(y, south) * spans[1]) / sum(spans)

    # 눈에 먼저 들어오는 것은 종점이다. 두 종점을 잇는 방향이 실제와 맞는지 본다.
    at = {n: (x[i], y[i]) for i, n in enumerate(n for s in layout.strips for n in s.names if n)}
    size = max(x) - min(x), max(y) - min(y)
    tips = [n for n, _ in layout.ends] + [n for n in LANDMARKS if n in at]
    agree = []
    for i, a in enumerate(tips):
        for b in tips[i + 1:]:
            real = [(places[b][k] - places[a][k]) / max(spans) for k in (0, 1)]
            drawn = [(at[b][k] - at[a][k]) / size[k] for k in (0, 1)]
            agree.append((real[0] * drawn[0] + real[1] * drawn[1]) / ((math.hypot(*real) * math.hypot(*drawn)) or 1))
    first = at[tips[0]][1] - min(y) < size[1] / 2
    return 0.35 * whole + 0.65 * sum(agree) / len(agree) + (0.1 if first else 0)


def oriented(layout: Layout, shape: str, places: dict[str, tuple[float, float]]) -> tuple[Layout, float]:
    turned = [mirror(layout, a, c) for a in (False, True) for c in (False, True)]
    return max(((one, likeness(one, shape, places)) for one in turned), key=lambda pair: pair[1])


def add_stub(layout: Layout, junction: str, names: list[str], behind: str, shape: str) -> Layout:
    """갈림역 앞에 짧은 지선 줄을 끼운다. 본선의 이웃 역 behind의 반대쪽으로 뻗는다."""
    at = next(i for i, s in enumerate(layout.strips) if junction in s.names)
    strip = layout.strips[at]
    index = strip.names.index(junction)
    slot = strip.slot(index)
    way = 1 if index and strip.names[index - 1] == behind else -1
    near = slot + way * TURN[shape]
    far = near + way * (len(names) - 1)
    stub = Strip(names[::way], min(near, far), max(near, far))
    shift = lambda s: (s[0] + (s[0] >= at), s[1]) if isinstance(s, tuple) else s  # noqa: E731
    return Layout(
        [*layout.strips[:at], stub, *layout.strips[at:]],
        [*([shift(s) for s in p] for p in layout.paths), [junction, (at, slot), names[-1]]],
        [*layout.ends, (names[-1], way)],
        layout.beside | {junction},
    )


def line_1(shape: str) -> Iterator[Layout]:
    # 구로에서 먼저 갈라지는 쪽은 두 줄 이하여야 다른 쪽으로 가는 선과 겹치지 않는다.
    if shape == "wide":
        yield fork(L1_NORTH, 2, [(L1_WEST, 1), (L1_SOUTH, 2)], shape)
    else:
        yield fork(L1_NORTH, 2, [(L1_SOUTH, 2), (L1_WEST, 1)], shape)


def line_5(shape: str) -> Iterator[Layout]:
    # 강동에서 하남 방면은 곧게 나아가고 마천 방면은 옆 줄로 갈라진다. 갈라지는 자리를 한 칸 비운다.
    turn = TURN[shape]
    first, second, third = L5_MAIN[:16], L5_MAIN[16:32], L5_MAIN[32:]
    east = [*third, "", *L5_HANAM]
    last, gap = len(east) - 1, len(third)
    yield Layout(
        [
            Strip(first, 0, last), Strip(second[::-1], 0, last), Strip(east, 0, last),
            Strip(L5_MACHEON, gap + 1, gap + len(L5_MACHEON)),
        ],
        [
            [
                first[0], first[-1], (0, last + turn), (1, last + turn), second[0], second[-1],
                (1, -turn), (2, -turn), third[0], L5_HANAM[-1],
            ],
            ["강동", (2, gap), (3, gap), "둔촌동", "마천"],
        ],
        [("방화", -1), ("하남검단산", 1), ("마천", 1)],
    )


def line_6(shape: str) -> Iterator[Layout]:
    turn = TURN[shape]
    for count in (2, 3) if shape == "wide" else (2,):
        strips, path, way = snake(L6_MAIN, count, turn)
        last = strips[0].bottom
        edge = last + turn if way > 0 else -turn
        far = edge - way * (2 + 2 * turn)
        # 응암에서 한 바퀴 돌아 응암으로 돌아온다.
        near, back = ["응암", "역촌", "불광"], ["구산", "연신내", "독바위"]
        low, high = sorted((edge - way * turn, far + way * turn))
        yield Layout(
            [*strips, Strip(near[::-way], low, high), Strip(back[::-way], low, high)],
            [
                [*path, (count - 1, edge), (count, edge), "응암"],
                [
                    "응암", "불광", (count, far), (count + 1, far), "독바위", "구산",
                    (count + 1, edge), (count, edge), "응암",
                ],
            ],
            [("신내", -1)],
        )


def gtx_a(shape: str) -> Iterator[Layout]:
    # 서울역과 수서 사이는 이어져 있지 않다.
    north, south = "운정중앙 킨텍스 대곡 연신내 서울역".split(), "수서 성남 구성 동탄".split()
    names = [*north, *[""] * 3, *south]
    yield Layout(
        [Strip(names, 0, len(names) - 1)],
        [[north[0], north[-1]], [south[0], south[-1]]],
        [(north[0], -1), (north[-1], 1), (south[0], -1), (south[-1], 1)],
    )
    yield Layout(
        [Strip(north, 0, 4), Strip(south, 0, 4)],
        [[north[0], north[-1]], [south[0], south[-1]]],
        [(north[0], -1), (north[-1], 1), (south[0], -1), (south[-1], 1)],
    )


def gyeongui(shape: str) -> Iterator[Layout]:
    # 가좌에서 줄을 접고, 서울역 방면은 그 줄에서 그대로 곧게 나아간다. 갈라지는 자리를 한 칸 비운다.
    turn = TURN[shape]
    cut = GJ_MAIN.index("가좌") + 1
    first, (second, third) = GJ_MAIN[:cut], split(GJ_MAIN[cut:], 2)
    bend, last = cut - 1, cut + 2
    yield Layout(
        [Strip([*first, "", "신촌", "서울역"], 0, last), Strip(second[::-1], 0, bend), Strip(third, 0, last)],
        [
            [
                first[0], "가좌", (0, bend + turn), (1, bend + turn), second[0], second[-1],
                (1, -turn), (2, -turn), third[0], third[-1],
            ],
            ["가좌", "서울역"],
        ],
        [(first[0], -1), ("서울역", 1), (third[-1], 1)],
    )


def gyeongchun(shape: str) -> Iterator[Layout]:
    for count in (1, 2, 3):
        yield plain(GC_MAIN, count, shape)


SPECIAL = {
    ("seoul", "1호선"): line_1,
    ("seoul", "5호선"): line_5,
    ("seoul", "6호선"): line_6,
    ("seoul", "GTX-A"): gtx_a,
    ("seoul", "경의·중앙선"): gyeongui,
    ("seoul", "경춘선"): gyeongchun,
}

# 앞에서부터 차례로 접은 모양 그대로 두는 노선.
KEEP = {("seoul", "3호선"), ("seoul", "경의·중앙선")}

# 접는 줄 수를 정해 두는 노선. 점수가 비슷해 역 이름을 조금만 옮겨도 모양이 바뀐다.
FOLDS = {("seoul", "의정부경전철", "tall"): 4}

# 방향을 정한 뒤에 붙이는 지선.
BRANCHES = {
    ("seoul", "1호선"): lambda layout, shape: replace(layout, twigs={"광명": "금천구청", "서동탄": "병점"}),
    ("seoul", "경춘선"): lambda layout, shape: add_stub(layout, "상봉", ["광운대"], "망우", shape),
}


@dataclass
class Info:
    id: str
    shown: str
    lines: list[str]
    place: tuple[float, float]  # 지역 노선도에서의 자리


def read_stations(region: str) -> list[Info]:
    out = []
    for el in ET.parse(MAPS / f"{region}.svg").iter():
        cls = (el.get("class") or "").split()
        if cls[:1] == ["station"]:
            sid = el.get("id")
            # '신촌(지하)'처럼 다른 노선의 같은 이름과 가르는 표기는 한 노선만 있을 때 필요 없다.
            shown = sid.split("_")[0] if "_" in sid else re.sub(r"\s+", "", "".join(el.itertext()))
            x, y = re.match(r"translate\(([-\d.]+)[ ,]+([-\d.]+)\)", el.get("transform")).groups()
            out.append(Info(sid, shown, cls[1:], (float(x), float(y))))
    return out


def tag_name(line: str) -> str:
    if re.fullmatch(r"\d호선", line):
        return line[0]
    return SHORT.get(line) or re.sub(r"(호선|선)$", "", line)


def tag_width(line: str) -> float:
    return max(TAG_SIZE, text_width(tag_name(line), TAG_FONT) + 5)


def tag_rows(lines: list[str]) -> list[list[str]]:
    """환승 표시를 쌓을 줄. 두 글자까지는 한 줄에 둘씩 묶는다."""
    rows: list[list[str]] = []
    for line in sorted(lines, key=lambda name: len(tag_name(name))):
        if rows and len(rows[-1]) < 2 and all(len(tag_name(n)) <= 2 for n in (*rows[-1], line)):
            rows[-1].append(line)
        else:
            rows.append([line])
    return rows


def row_width(row: list[str]) -> float:
    return sum(map(tag_width, row)) + 1.2 * (len(row) - 1)


Point = tuple[float, float]
SIDE = {"r": (1, 0), "l": (-1, 0), "b": (0, 1), "t": (0, -1)}


@dataclass
class Spot:
    """역의 자리. side는 이름을 적는 쪽이고 환승 표시는 그 반대쪽에 놓인다."""

    x: float
    y: float
    side: str
    beside: bool = False


@dataclass
class Plan:
    spots: dict[str, Spot]
    paths: list[list[Point]]
    badges: list[Point]


class Sheet:
    """한 노선의 역 정보와, 그것을 적는 데 드는 크기."""

    def __init__(self, region: str, line: str, screen: Point, least: Point) -> None:
        self.screen, self.least = screen, least
        self.region, self.line = region, line
        self.tight = region == "seoul" and line in TIGHT
        self.breaks = TIGHT[line] if self.tight else {}
        self.info = {s.id.split("_")[0]: s for s in read_stations(region) if line in s.lines}
        self.others = {n: [o for o in LINE_ORDER[region] if o in s.lines and o != line] for n, s in self.info.items()}
        self.colors = {n: flatten_circle(CIRCLES / region / f"{n}.svg")[1] for n in LINE_ORDER[region]}

    def rows(self, name: str, broken: bool = True) -> list[str]:
        shown = self.info[name].shown
        if not broken:
            return [shown]
        return self.breaks.get(shown) or BREAKS.get(shown, [shown])

    def label(self, name: str, broken: bool = True) -> tuple[float, float]:
        rows = self.rows(name, broken)
        return max(text_width(r, FONT) for r in rows), 9 + TEXT_ROW * (len(rows) - 1)

    def tags(self, name: str) -> tuple[float, float]:
        rows = tag_rows(self.others[name])
        return max(map(row_width, rows), default=0), len(rows) * TAG_ROW


def strips_plan(sheet: Sheet, shape: str, layout: Layout, stretch: Point) -> Plan:
    """줄로 늘어놓은 노선. 역 간격과 줄 간격을 이름과 환승 표시가 들어가는 만큼 벌린다.

    stretch는 역 간격에 곱할 배수와, 줄 사이의 최소 간격.
    """
    wide = shape == "wide"
    pitch = TIGHT_PITCH if wide and sheet.tight else PITCH[shape]
    if wide:
        for strip in layout.strips:
            placed = [(strip.slot(i), n) for i, n in enumerate(strip.names) if n]
            for (sa, a), (sb, b) in zip(placed, placed[1:]):
                for size, gap in ((sheet.label, 4 if sheet.tight else 6), (sheet.tags, 3)):
                    pitch = max(pitch, ((size(a)[0] + size(b)[0]) / 2 + gap) / (sb - sa))
    pitch *= stretch[0]

    cross: list[float] = []
    edge = 0.0
    for strip in layout.strips:
        names = [n for n in strip.names if n]
        axis = 1 if wide else 0
        before = max([BADGE / 2, *(TAG + sheet.tags(n)[axis] for n in names if sheet.others[n])])
        for n in layout.beside & {n for n in names if sheet.others[n]}:
            before = max(before, TAG + (sheet.tags(n)[1] + TAG_ROW if wide else row_width(sheet.others[n])))
        if set(names) & set(layout.twigs.values()):
            wing = max(LABEL + sheet.label(n, False)[0] for n in layout.twigs)
            before = max(before, TWIG + (8 if wide else wing))
        after = max([BADGE / 2, *(LABEL + sheet.label(n, wide)[axis] for n in names)])
        at = edge + before
        if cross:
            at = max(at, cross[-1] + 2 * RADIUS, cross[-1] + stretch[1])
        cross.append(at)
        edge = at + after + STRIP_GAP[shape]

    def point(strip: int, slot: float) -> Point:
        return (slot * pitch, cross[strip]) if wide else (cross[strip], slot * pitch)

    def badge(name: str, way: int) -> Point:
        strip, slot = where[name]
        away = TURN[shape] * pitch
        if wide:
            away = max(away, max(sheet.label(name)[0], sheet.tags(name)[0]) / 2 + BADGE / 2 + 3)
        return point(strip, slot + way * away / pitch)

    where = {n: (i, s.slot(j)) for i, s in enumerate(layout.strips) for j, n in enumerate(s.names) if n}
    side = "b" if wide else "r"
    spots = {n: Spot(*point(*w), side, n in layout.beside) for n, w in where.items()}
    paths = [[point(*(where[s] if isinstance(s, str) else s)) for s in path] for path in layout.paths]
    for name, junction in layout.twigs.items():
        x, y = point(*where[junction])
        spots[name] = Spot(x, y - TWIG, "r") if wide else Spot(x - TWIG, y, "l")
        paths.append([(x, y), (spots[name].x, spots[name].y)])
    return Plan(spots, paths, [badge(n, way) for n, way in layout.ends])


def ring_plan(sheet: Sheet, shape: str, stretch: Point) -> Plan:
    """2호선. 네모난 고리의 안쪽에 역 이름을, 바깥쪽에 환승 노선을 적고 지선은 바깥으로 뺀다."""
    ring = L2_RING
    # 윗변의 첫 역(시청에서 센 순서)과 위 · 오른쪽 · 아래 · 왼쪽 변의 역 수.
    start, counts = (-5, (10, 11, 12, 10)) if shape == "wide" else (-1, (3, 19, 3, 18))
    order = ring[start:] + ring[:start]
    sides, at = [], 0
    for count in counts:
        sides.append(order[at:at + count])
        at += count
    top, right, bottom, left = sides[0], sides[1], sides[2][::-1], sides[3][::-1]

    widest = lambda names: max(sheet.label(n)[0] for n in names)  # noqa: E731
    corner_x, corner_y = 30.0, 42.0
    pitch_x = 0.0
    for row in (top, bottom):
        for a, b in zip(row, row[1:]):
            pitch_x = max(pitch_x, (sheet.label(a)[0] + sheet.label(b)[0]) / 2 + 6)
    long = max(len(top), len(bottom)) - 1
    width = max(pitch_x * long + corner_x * 2, widest(left) + widest(right) + LABEL * 2 + 16) * stretch[0]
    height = (max(len(left), len(right)) - 1) * 23.0 * stretch[1] + corner_y * 2

    spots: dict[str, Spot] = {}
    for names, y, side in ((top, 0.0, "b"), (bottom, height, "t")):
        step = (width - corner_x * 2) / (len(names) - 1)
        spots |= {n: Spot(corner_x + step * i, y, side) for i, n in enumerate(names)}
    for names, x, side in ((left, 0.0, "r"), (right, width, "l")):
        step = (height - corner_y * 2) / (len(names) - 1)
        spots |= {n: Spot(x, corner_y + step * i, side) for i, n in enumerate(names)}

    middle = width / 2
    paths = [[(middle, 0.0), (width, 0.0), (width, height), (0.0, height), (0.0, 0.0), (middle, 0.0)]]
    badges = []
    for junction, names, way in (("성수", L2_EAST, 1), ("신도림", L2_WEST, -1)):
        x, y = spots[junction].x, spots[junction].y
        spots[junction].beside = True
        beside = right if way > 0 else left
        tags = max(sheet.tags(n)[0] for n in beside if spots[n].y <= y and sheet.others[n])
        own = max(sheet.tags(n)[0] for n in names)
        out = x + way * (TAG + tags + 8 + TAG + own)
        for i, name in enumerate(names):
            spots[name] = Spot(out, y - 28 - 23 * i, "r" if way > 0 else "l")
        tip = (out, y - 28 - 23 * (len(names) - 1) - 27)
        paths.append([(x, y), (out, y), tip])
        badges.append(tip)
    return Plan(spots, paths, badges)


def simplify(points: list[Point]) -> list[Point]:
    """한 직선 위의 중간 점을 뺀다. 남아 있으면 모서리가 제대로 둥글어지지 않는다."""
    out: list[Point] = []
    for p in points:
        if out and math.dist(out[-1], p) < 0.01:
            continue
        if len(out) > 1:
            (ax, ay), (bx, by) = out[-2:]
            if abs((bx - ax) * (p[1] - by) - (by - ay) * (p[0] - bx)) < 0.01:
                out.pop()
        out.append(p)
    return out


def ink_on(color: str) -> str:
    """환승 표시 위의 글자색. 밝은 색 위에는 검은 글자를 쓴다."""
    r, g, b = (int(color.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4))
    return "#1d1d1f" if 0.299 * r + 0.587 * g + 0.114 * b > 165 else "#ffffff"


def render(sheet: Sheet, shape: str, plan: Plan) -> tuple[str, Point, list[str]]:
    errors: list[str] = []
    region, line, info, others = sheet.region, sheet.line, sheet.info, sheet.others
    if set(plan.spots) != set(info):
        errors.append(f"역이 다름: 빠짐 {sorted(set(info) - set(plan.spots))}, 없는 역 {sorted(set(plan.spots) - set(info))}")
        return "", (1, 1), errors

    traced = [simplify(p) for p in plan.paths]
    # 종점의 기호까지 선을 잇는다.
    for badge in plan.badges:
        near = min(plan.spots.values(), key=lambda s: math.dist((s.x, s.y), badge))
        traced.append([(near.x, near.y), badge])
    for points in traced:
        for a, b in zip(points, points[1:]):
            if min(abs(a[0] - b[0]), abs(a[1] - b[1])) > 0.01:
                errors.append(f"비스듬한 선: {a} {b}")
            if len(points) > 2 and math.dist(a, b) < RADIUS:
                errors.append(f"모서리를 둥글릴 자리가 모자람: {a} {b}")
    drawn = [trace(points, RADIUS) for points in traced]

    texts: list[tuple[str, Box]] = []
    solids: list[Box] = [(x - BADGE / 2, y - BADGE / 2, x + BADGE / 2, y + BADGE / 2) for x, y in plan.badges]
    marks, transfers, stations = [], [], []
    # 세로로 이웃한 환승 표시 묶음이 닿으면 서로 조금씩 물러난다.
    nudge = dict.fromkeys(plan.spots, 0.0)
    upright = sorted(
        (n for n, s in plan.spots.items() if s.side in "rl" and others[n]),
        key=lambda n: (plan.spots[n].x, plan.spots[n].y),
    )
    for _ in range(12):
        for a, b in zip(upright, upright[1:]):
            one, two = plan.spots[a], plan.spots[b]
            if one.x == two.x and not one.beside and not two.beside:
                gap = two.y + nudge[b] - one.y - nudge[a] - (sheet.tags(a)[1] + sheet.tags(b)[1]) / 2
                if gap < 0.6:
                    nudge[a] -= (0.7 - gap) / 2
                    nudge[b] += (0.7 - gap) / 2
    for name, spot in plan.spots.items():
        s, x, y = info[name], spot.x, spot.y
        sx, sy = SIDE[spot.side]
        rows = sheet.rows(name, shape == "wide" or line == "2호선" and region == "seoul")
        anchor = {"r": "start", "l": "end"}.get(spot.side, "middle")
        tx = x + sx * LABEL
        lift = (len(rows) - 1) * TEXT_ROW
        ty = {0: y + 3.4 - lift / 2, 1: y + LABEL + 7.6, -1: y - LABEL - 1.4 - lift}[sy]
        texts += [(name, text_box(r, tx, ty + i * TEXT_ROW, anchor)) for i, r in enumerate(rows)]
        content = rows[0] if len(rows) == 1 else "".join(
            f'<tspan x="0" y="{num(i * TEXT_ROW)}">{r}</tspan>' for i, r in enumerate(rows)
        )
        # 환승역만 굵게 적는다.
        end = f' text-anchor="{anchor}"' if anchor != "start" else ""
        stations.append(
            f'<text id="{s.id}" class="station {" ".join(s.lines)}"{end} '
            f'transform="translate({num(tx)} {num(ty)})" visibility="hidden">{content}</text>'
        )
        if not others[name]:
            marks.append(f'<circle class="mark" cx="{num(x)}" cy="{num(y)}" r="2.7"/>')
            continue

        shapes = []
        stack = [others[name]] if spot.beside and sx else tag_rows(others[name])
        tall = len(stack) * TAG_ROW - (TAG_ROW - TAG_SIZE)
        wide_row = max(map(row_width, stack))
        # 환승 표시 묶음의 왼쪽 위. 지선이 나가는 역은 선과 이웃 역의 표시를 비킨다.
        left = {0: x - wide_row / 2, 1: x - TAG - wide_row, -1: x + TAG}[sx]
        up = {0: y - tall / 2 + nudge[name], 1: y - TAG - tall, -1: y + TAG}[sy]
        if spot.beside:
            left, up = (left, y + 5) if sx else (x + 5, up - TAG_ROW)
        for i, row in enumerate(stack):
            w = row_width(row)
            pen = {0: left + (0 if spot.beside else (wide_row - w) / 2), 1: left + wide_row - w, -1: left}[sx]
            for other in row:
                size, ry = tag_width(other), up + i * TAG_ROW
                texts.append((f"{name} 환승", (pen, ry, pen + size, ry + TAG_SIZE)))
                shapes.append(
                    f'<g class="fill {other}"><rect x="{num(pen)}" y="{num(ry)}" width="{num(size)}" '
                    f'height="{TAG_SIZE}" rx="{TAG_SIZE / 2}"/><text x="{num(pen + size / 2)}" '
                    f'y="{num(ry + 7.05)}" fill="{ink_on(sheet.colors[other])}">{tag_name(other)}</text></g>'
                )
                pen += size + 1.2
        shapes.append(f'<circle class="transferFill" cx="{num(x)}" cy="{num(y)}" r="3.9"/>')
        shapes.append(f'<circle class="transferBorder {line}" cx="{num(x)}" cy="{num(y)}" r="3.9"/>')
        body = "\n".join(f"            {shape_}" for shape_ in shapes)
        transfers.append(f'        <g id="환승역_{name}" class="transfer">\n{body}\n        </g>')

    # ── 화면 크기 ──
    half = WIDTH / 2
    around = [b for _, b in texts] + solids + [(x - half, y - half, x + half, y + half) for p in traced for x, y in p]
    x0, y0 = min(b[0] for b in around) - PAD, min(b[1] for b in around) - PAD
    natural = max(b[2] for b in around) + PAD - x0, max(b[3] for b in around) + PAD - y0
    width, height = (max(a, b) for a, b in zip(natural, sheet.least))
    x0, y0 = x0 - (width - natural[0]) / 2, y0 - (height - natural[1]) / 2

    if abs(x0) > 0.01 or abs(y0) > 0.01:
        # 노선도의 왼쪽 위가 (0, 0)이 되도록 옮겨 다시 그린다.
        moved = Plan(
            {n: replace(s, x=s.x - x0, y=s.y - y0) for n, s in plan.spots.items()},
            [[(x - x0, y - y0) for x, y in path] for path in plan.paths],
            [(x - x0, y - y0) for x, y in plan.badges],
        )
        return render(sheet, shape, moved)

    # ── 검사 ──
    for i, (name, box) in enumerate(texts):
        errors += [f"글자끼리 겹침: {name} / {n}" for n, b in texts[i + 1:] if n != name and hits(box, b)]
        errors += [f"글자가 기호와 겹침: {name}" for b in solids if hits(box, b)]
        for _, points in drawn:
            if any(box[0] - half < x < box[2] + half and box[1] - half < y < box[3] + half for x, y in points):
                errors.append(f"글자가 선과 겹침: {name}")

    view_box, color, symbol = flatten_circle(CIRCLES / region / f"{line}.svg")
    circles = [
        f'<svg class="circle {line}" x="{num(x - BADGE / 2)}" y="{num(y - BADGE / 2)}" '
        f'width="{num(BADGE)}" height="{num(BADGE)}" viewBox="{view_box}">{symbol}</svg>'
        for x, y in plan.badges
    ]
    used = sorted({n for many in others.values() for n in many}, key=LINE_ORDER[region].index)
    fills = "\n".join(f"      .fill.{css_class(n)} {{ fill: {sheet.colors[n]}; }}" for n in used)

    def group(name: str, items: list[str], indent: str = "        ") -> str:
        return f'    <g id="{name}">\n' + "\n".join(indent + i for i in items) + "\n    </g>"

    paths = "\n".join(f'            <path d="{d}"/>' for d, _ in drawn)
    svg = f"""<?xml version="1.0" encoding="UTF-8"?>
<!-- scripts/draw_line_maps.py가 만든 파일. 직접 고치지 않는다. -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {num(width)} {num(height)}" data-line="{line}">
    <defs><style>
      @font-face {{ font-family: Pretendard; src: url('../../fonts/Pretendard-Bold.woff2'); font-weight: 700; }}
      .white, .transferFill, .mark {{ fill: #FFFFFF; }}
      .line {{ fill: none; stroke: {color}; stroke-width: {WIDTH}; }}
      .mark {{ stroke: {color}; stroke-width: 1.3; }}
      .transferBorder {{ fill: none; stroke: #2c2522; stroke-width: 1.7; }}
      .station, .transfer text {{ font-family: Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; font-weight: 700; }}
      .station {{ font-size: {FONT}px; }}
      .transfer text {{ font-size: {num(TAG_FONT)}px; text-anchor: middle; }}
{fills}
    </style></defs>
    <rect class="white" width="{num(width)}" height="{num(height)}"/>
    <g id="lines">
        <g class="line {line}">
{paths}
        </g>
    </g>
{group("circles", circles)}
{group("marks", marks)}
{group("transfers", transfers, "")}
{group("stations", stations)}
</svg>
"""
    return svg, (width, height), errors


def fit(sheet: Sheet, shape: str, make, gaps: list[float]) -> tuple[str, float, list[str]]:
    """화면에 들어가는 크기를 정한 뒤, 그보다 작아지지 않는 만큼 역 간격과 줄 간격을 벌린다."""
    screen = sheet.screen

    def draw(loose: float, gap: float) -> tuple[str, float, list[str]]:
        svg, (w, h), errors = render(sheet, shape, make((loose, gap)))
        return svg, min(screen[0] / w, screen[1] / h), errors

    tries = [draw(loose, gaps[-1]) for loose in (1.0, 1.1, 1.2)]
    start = next((i for i, one in enumerate(tries) if not one[2]), None)
    if start is None:
        return tries[0]
    base = tries[start]
    chosen = (1 + start * 0.1, gaps[-1])
    result = base
    for gap in gaps:
        one = draw(chosen[0], gap)
        if not one[2] and one[1] >= base[1] * 0.985:
            chosen, result = (chosen[0], gap), one
            break
    for loose in (1.3, 1.25, 1.2, 1.15, 1.1, 1.05):
        one = draw(chosen[0] * loose, chosen[1])
        if not one[2] and one[1] >= base[1] * 0.985:
            return one
    return result


def best(region: str, line: str, shape: str) -> tuple[str, float, list[str]]:
    if shape == "tall" and (region, line) not in KEEP:
        short = choose(Sheet(region, line, TYPING_SCREEN, TYPING_MIN), shape)
        if not short[2] and short[1] * FONT >= READABLE:
            return short
    return choose(Sheet(region, line, SCREENS[shape], MIN_SIZE[shape]), shape)


def choose(sheet: Sheet, shape: str) -> tuple[str, float, list[str]]:
    region, line = sheet.region, sheet.line
    if (region, line) == ("seoul", "2호선"):
        return fit(sheet, shape, lambda stretch: ring_plan(sheet, shape, stretch), [1.3, 1.2, 1.1, 1.0])
    if (region, line) in SPECIAL:
        layouts = list(SPECIAL[region, line](shape))
    else:
        names = ORDER[region][line].split()
        few = 3 if sheet.screen == TYPING_SCREEN else 5  # 한 줄에 놓는 최소 역 수
        fixed = FOLDS.get((region, line, shape))
        counts = [fixed] if fixed else [n for n in range(1, 8) if n == 1 or len(names) / n >= few]
        layouts = [plain(names, count, shape) for count in counts]
    gaps = [float(g) for g in range(96, 39, -4)]
    places = {n: s.place for n, s in sheet.info.items()}
    finish = BRANCHES.get((region, line), lambda layout, shape: layout)
    good, bad = [], []
    for base in layouts:
        layout, like = (base, 0.0) if (region, line) in KEEP else oriented(base, shape, places)
        done = finish(layout, shape)
        drawn = fit(sheet, shape, lambda s, one=done: strips_plan(sheet, shape, one, s), gaps)
        (bad if drawn[2] else good).append((drawn, len(base.strips), like))
    if not good:
        return bad[0][0]
    # 충분히 크게 보이면 덜 접은 쪽이 따라 읽기 쉽다. 더 접어서 동서남북이 확연히 맞으면 그쪽을 고른다.
    aim = min(COMFORT[shape] / FONT, max(drawn[1] for drawn, _, _ in good) * 0.97)
    fair = [one for one in good if one[0][1] >= aim]
    if fair[0][1] == 1 or (region, line) in KEEP:
        return fair[0][0]
    return max(fair, key=lambda one: one[2] - 0.1 * one[1])[0]


def file_name(region: str, line: str, shape: str) -> str:
    return f"{region}-{LINE_ORDER[region].index(line) + 1}-{shape}.svg"


def main() -> None:
    made: dict[str, str] = {}
    failed = False
    jobs = [(r, n, s) for r, lines in LINE_ORDER.items() if len(lines) > 1 for n in lines for s in SCREENS]
    with ProcessPoolExecutor() as pool:
        results = list(pool.map(best, *zip(*jobs)))
    for (region, line, shape), (svg, scale, errors) in zip(jobs, results):
        made[file_name(region, line, shape)] = svg
        print(f"{region} {line} {shape}: 글자 {scale * FONT:.1f}px")
        if errors:
            failed = True
            print("  " + "\n  ".join(dict.fromkeys(errors)))
    if failed:
        raise SystemExit(1)
    OUT.mkdir(exist_ok=True)
    for old in OUT.glob("*.svg"):
        if old.name not in made:
            old.unlink()
    for name, svg in made.items():
        (OUT / name).write_text(svg, encoding="utf-8")
    print(f"public/maps/lines: {len(made)}개")


if __name__ == "__main__":
    main()
