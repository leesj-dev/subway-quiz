import busan from "@/lib/data/regions/busan.json";
import daegu from "@/lib/data/regions/daegu.json";
import daejeon from "@/lib/data/regions/daejeon.json";
import gwangju from "@/lib/data/regions/gwangju.json";
import seoul from "@/lib/data/regions/seoul.json";
import { SYMBOLS, type LineSymbol } from "@/lib/data/symbols";

/**
 * 지역, 노선, 역. 원본은 data/regions의 JSON이고, 무엇이 역이고 무엇이 정답인지는 모두 여기서 정한다.
 * 노선도 SVG는 그림일 뿐이라 여기서 읽지 않는다. 둘이 맞는지는 scripts/check_maps.py가 검사한다.
 */

/** 화면에 보여 줄 순서. */
export const REGION_IDS = ["seoul", "busan", "daegu", "gwangju", "daejeon"] as const;

export type RegionId = (typeof REGION_IDS)[number];

/** data/regions/*.json의 모양. 뜻은 scripts/region_data.py에 적어 두었다. */
type RegionData = {
  lines: { id: string; bit: number; routes: string[][] }[];
  stations: Record<string, { name?: string; aliases?: string[] }>;
};

export type Station = {
  /** 노선도의 요소 id이자 기록에 남는 값. 역명이 바뀌어도 그대로 둔다. */
  id: string;
  name: string;
  /** 지나는 노선. 끈 노선도 들어 있다. */
  lines: string[];
};

export type LineMeta = LineSymbol & {
  /** 노선도의 class 이름이자 화면 표시 이름. */
  id: string;
  /** 최고기록의 키에서 이 노선을 가리키는 자리. 목록의 순서와 상관없이 고정돼 있다. */
  bit: number;
  /** 역 id. 본선을 따라가고 지선은 그 뒤에 붙는다. */
  stations: string[];
  stationCount: number;
};

/** 설정 화면에서 여러 노선을 한 번에 고르는 묶음. */
export type LineGroup = { label: string; lines: string[] };

export type Region = {
  id: RegionId;
  label: string;
  mapUrl: string;
  lines: LineMeta[];
  stations: ReadonlyMap<string, Station>;
  /** 노선 → 정답으로 받아 줄 이름 → 역. */
  answers: ReadonlyMap<string, ReadonlyMap<string, Station>>;
  /** 제한시간 상한(분). */
  maxMinutes: number;
  /** '전체' 말고 따로 묶어 둘 노선들. */
  groups: LineGroup[];
};

/** 띄어쓰기와 가운뎃점은 있으나 없으나 같다. 가운뎃점 대신 온점을 쳐도 된다. */
const normalize = (name: string) => name.replace(/[\s·.]/g, "");

function buildRegion(
  id: RegionId,
  data: RegionData,
  rest: Pick<Region, "label" | "maxMinutes" | "groups">,
): Region {
  const stations = new Map<string, Station>();
  const answers = new Map<string, Map<string, Station>>();
  const lines = data.lines.map(({ id: line, bit, routes }): LineMeta => {
    const accepted = new Map<string, Station>();
    const ids = [...new Set(routes.flat())];
    for (const stationId of ids) {
      const { name = stationId, aliases = [] } = data.stations[stationId] ?? {};
      const station = stations.get(stationId) ?? { id: stationId, name, lines: [] };
      station.lines.push(line);
      stations.set(stationId, station);
      for (const answer of [name, ...aliases]) accepted.set(normalize(answer), station);
    }
    answers.set(line, accepted);
    return { id: line, bit, stations: ids, stationCount: ids.length, ...SYMBOLS[id][line] };
  });
  return { id, mapUrl: `/maps/${id}.svg`, lines, stations, answers, ...rest };
}

const numbered = (last: number): LineGroup => ({
  label: `1~${last}호선`,
  lines: Array.from({ length: last }, (_, i) => `${i + 1}호선`),
});

export const REGIONS: Record<RegionId, Region> = {
  seoul: buildRegion("seoul", seoul, {
    label: "수도권",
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
        lines: ["신림선", "우이신설선", "의정부경전철", "에버라인", "김포골드라인", "인천2호선"],
      },
    ],
  }),
  busan: buildRegion("busan", busan, { label: "부산", maxMinutes: 60, groups: [numbered(4)] }),
  daegu: buildRegion("daegu", daegu, { label: "대구", maxMinutes: 45, groups: [numbered(3)] }),
  gwangju: buildRegion("gwangju", gwangju, { label: "광주", maxMinutes: 15, groups: [] }),
  daejeon: buildRegion("daejeon", daejeon, { label: "대전", maxMinutes: 15, groups: [] }),
};

/**
 * 한 노선만 크게 그린 노선도의 주소. 화면 모양에 따라 가로형과 세로형이 있다.
 * 노선이 하나뿐인 지역은 지역 노선도가 이미 그런 노선도라 따로 없다.
 */
export function lineMapUrl(region: Region, line: string, wide: boolean): string | null {
  const found = region.lines.find((l) => l.id === line);
  if (!found || region.lines.length === 1) return null;
  return `/maps/lines/${region.id}-${found.bit + 1}-${wide ? "wide" : "tall"}.svg`;
}

/** 켠 호선들을 비트마스크로. */
export const linesToMask = (region: Region, enabled: readonly string[]): number =>
  region.lines.reduce((mask, { id, bit }) => (enabled.includes(id) ? mask | (1 << bit) : mask), 0);

/** 비트마스크를 다시 호선들로. */
export const maskToLines = (region: Region, mask: number): string[] =>
  region.lines.filter(({ bit }) => mask & (1 << bit)).map(({ id }) => id);

/** 켠 호선이 지나는 역들. 환승역은 여러 호선에 걸쳐 있어도 한 번만 나온다. */
export const stationsOn = (region: Region, enabled: readonly string[]): Station[] =>
  [...region.stations.values()].filter(({ lines }) => lines.some((l) => enabled.includes(l)));

/** 켠 호선에 속한 역의 개수. 환승역 때문에 호선별 개수의 합과 다르다. */
export const countStations = (region: Region, enabled: readonly string[]): number =>
  stationsOn(region, enabled).length;

/** 그 노선에서 이 이름으로 부르는 역. 없으면 null. */
export const findStation = (region: Region, input: string, line: string): Station | null =>
  region.answers.get(line)?.get(normalize(input)) ?? null;

/** 기록에 남은 역 id를 읽을 이름으로. 이름이 같은 역이 또 있으면 노선까지 적는다. */
export function stationName(region: Region, id: string): string {
  const station = region.stations.get(id);
  // 없어진 역. id가 `역명_노선`일 수 있다.
  if (!station) return id.replace(/_(.+)$/, "($1)");
  const twins = [...region.stations.values()].filter(({ name }) => name === station.name);
  return twins.length > 1 && station.lines.length === 1
    ? `${station.name}(${station.lines[0]})`
    : station.name;
}
