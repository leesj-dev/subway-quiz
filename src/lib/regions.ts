import {
  BUSAN_ALIASES,
  BUSAN_LINES,
  BUSAN_STATION_MASKS,
  DAEGU_ALIASES,
  DAEGU_LINES,
  DAEGU_STATION_MASKS,
  DAEJEON_ALIASES,
  DAEJEON_LINES,
  DAEJEON_STATION_MASKS,
  GWANGJU_ALIASES,
  GWANGJU_LINES,
  GWANGJU_STATION_MASKS,
  SEOUL_ALIASES,
  SEOUL_LINES,
  SEOUL_STATION_MASKS,
  type LineMeta,
} from "@/lib/data/generated";

/**
 * 화면에 보여 줄 순서.
 */
export const REGION_IDS = ["seoul", "busan", "daegu", "gwangju", "daejeon"] as const;

export type RegionId = (typeof REGION_IDS)[number];

/** 설정 화면에서 여러 노선을 한 번에 고르는 묶음. */
export type LineGroup = { label: string; lines: string[] };

export type Region = {
  id: RegionId;
  label: string;
  mapUrl: string;
  lines: LineMeta[];
  stationMasks: number[];
  /** 입력 편의를 위한 별칭. 정규화된 입력 → SVG 안의 역 id. */
  aliases: Record<string, string>;
  /** 제한시간 상한(분). */
  maxMinutes: number;
  /** '전체' 말고 따로 묶어 둘 노선들. */
  groups: LineGroup[];
};

const numbered = (last: number): LineGroup => ({
  label: `1~${last}호선`,
  lines: Array.from({ length: last }, (_, i) => `${i + 1}호선`),
});

/** 생성 스크립트가 알 수 없는, 손으로 넣는 별칭. */
const MANUAL_ALIASES: Record<RegionId, Record<string, string>> = {
  seoul: { 총신대입구: "이수" },
  busan: {},
  // 도시철도는 '대구역', 대경선은 '대구'로 적는다. 둘 다 맞는 이름이다.
  daegu: { 대구: "대구역", 동대구: "동대구역" },
  gwangju: { 증심사입구: "학동·증심사입구", 광주송정역: "광주송정" },
  daejeon: { 대전: "대전역" },
};

export const REGIONS: Record<RegionId, Region> = {
  seoul: {
    id: "seoul",
    label: "수도권",
    mapUrl: "/maps/seoul.svg",
    lines: SEOUL_LINES,
    stationMasks: SEOUL_STATION_MASKS,
    aliases: { ...SEOUL_ALIASES, ...MANUAL_ALIASES.seoul },
    maxMinutes: 99,
    groups: [
      numbered(9),
      {
        label: "광역",
        lines: [
          "경강선",
          "경의·중앙선",
          "경춘선",
          "공항철도",
          "서해선",
          "수인·분당선",
          "신분당선",
          "GTX-A",
        ],
      },
      {
        label: "경전철",
        lines: [
          "신림선",
          "우이신설선",
          "의정부경전철",
          "에버라인",
          "김포골드라인",
          "인천2호선",
        ],
      },
    ],
  },
  busan: {
    id: "busan",
    label: "부산",
    mapUrl: "/maps/busan.svg",
    lines: BUSAN_LINES,
    stationMasks: BUSAN_STATION_MASKS,
    aliases: { ...BUSAN_ALIASES, ...MANUAL_ALIASES.busan },
    maxMinutes: 60,
    groups: [numbered(4)],
  },
  daegu: {
    id: "daegu",
    label: "대구",
    mapUrl: "/maps/daegu.svg",
    lines: DAEGU_LINES,
    stationMasks: DAEGU_STATION_MASKS,
    aliases: { ...DAEGU_ALIASES, ...MANUAL_ALIASES.daegu },
    maxMinutes: 45,
    groups: [numbered(3)],
  },
  gwangju: {
    id: "gwangju",
    label: "광주",
    mapUrl: "/maps/gwangju.svg",
    lines: GWANGJU_LINES,
    stationMasks: GWANGJU_STATION_MASKS,
    aliases: { ...GWANGJU_ALIASES, ...MANUAL_ALIASES.gwangju },
    maxMinutes: 15,
    groups: [],
  },
  daejeon: {
    id: "daejeon",
    label: "대전",
    mapUrl: "/maps/daejeon.svg",
    lines: DAEJEON_LINES,
    stationMasks: DAEJEON_STATION_MASKS,
    aliases: { ...DAEJEON_ALIASES, ...MANUAL_ALIASES.daejeon },
    maxMinutes: 15,
    groups: [],
  },
};

/**
 * 한 노선만 크게 그린 노선도의 주소. 화면 모양에 따라 가로형과 세로형이 있다.
 * 노선이 하나뿐인 지역은 지역 노선도가 이미 그런 노선도라 따로 없다.
 */
export function lineMapUrl(region: Region, line: string, wide: boolean): string | null {
  const index = region.lines.findIndex((l) => l.id === line);
  if (index < 0 || region.lines.length === 1) return null;
  return `/maps/lines/${region.id}-${index + 1}-${wide ? "wide" : "tall"}.svg`;
}

/** 켠 호선들을 비트마스크로. */
export function linesToMask(region: Region, enabled: readonly string[]): number {
  const set = new Set(enabled);
  return region.lines.reduce(
    (acc, line, i) => (set.has(line.id) ? acc | (1 << i) : acc),
    0,
  );
}

/**
 * 켠 호선에 속한 역의 개수.
 * 환승역은 여러 호선에 걸쳐 있어도 한 번만 센다 — 그래서 호선별 개수의 합과 다르다.
 */
export function countStations(region: Region, enabled: readonly string[]): number {
  const mask = linesToMask(region, enabled);
  if (mask === 0) return 0;
  let n = 0;
  for (const m of region.stationMasks) if (m & mask) n++;
  return n;
}

/** 사용자 입력을 SVG 역 id 후보들로 바꾼다. 앞쪽 후보부터 시도한다. */
export function resolveStationIds(
  region: Region,
  rawInput: string,
  line: string,
): string[] {
  const input = rawInput.trim().replace(/\s+/g, "");
  if (!input) return [];
  const canonical = region.aliases[input] ?? input;
  // 같은 역명이 두 호선에 있으면 SVG id가 `역명_호선`이다. 붙인 쪽을 먼저 본다.
  return [`${canonical}_${line}`, canonical];
}
