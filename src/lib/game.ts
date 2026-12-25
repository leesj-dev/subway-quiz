import { countStations, REGIONS, type RegionId } from "@/lib/regions";

/** 방장이 고르는 멀티플레이 규칙. */
export type MultiMode = "territory" | "versus";

export const MULTI_MODE_INFO: Record<
  MultiMode,
  { label: string; blurb: string }
> = {
  territory: {
    label: "땅따먹기",
    blurb: "역 이름을 먼저 입력한 사람이 그 역을 차지합니다.",
  },
  versus: {
    label: "대결",
    blurb: "제한시간 안에 더 많은 역을 맞히면 승리합니다.",
  },
};

/** 혼자 할 때의 방식. recall은 노선을 골라 아는 역을 모두 적고, locate는 표시된 역의 이름을 적는다. */
export type SoloMode = "recall" | "locate";

export const SOLO_MODE_INFO: Record<SoloMode, { label: string; blurb: string }> = {
  recall: {
    label: "모두 맞히기",
    blurb: "노선을 골라 아는 역 이름을 모두 입력합니다.",
  },
  locate: {
    label: "위치 맞히기",
    blurb: "노선도에 표시된 역의 이름을 입력합니다.",
  },
};

export type GameSettings = {
  region: RegionId;
  /** 켜 둔 호선. 기본값은 전부. */
  lines: string[];
  minutes: number;
  showMarks: boolean;
};

/** 게임 중에도 바꿀 수 있는, 점수와 무관한 화면 설정. */
export type ViewSettings = {
  /** 선택하지 않은 노선의 투명도(0~100). */
  dim: number;
  transferColors: boolean;
  zoomOnSelect: boolean;
  /** 한 노선만 할 때 그 노선만 크게 그린 노선도를 쓸지. */
  lineMap: boolean;
};

export const DEFAULT_VIEW: ViewSettings = {
  dim: 30,
  transferColors: true,
  zoomOnSelect: true,
  lineMap: true,
};

/** 제한시간으로 자주 고르는 값(분). +/- 버튼은 이 값들 사이를 오간다. */
const MINUTE_STOPS = [1, 2, 3, 4, 5, 7, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90];

/** 그 지역에서 고를 수 있는 값들. 상한은 늘 끝에 넣는다. */
const minuteStops = (region: RegionId) => {
  const { maxMinutes } = REGIONS[region];
  return [...MINUTE_STOPS.filter((m) => m < maxMinutes), maxMinutes];
};

/** +/- 버튼을 눌렀을 때의 제한시간. 직접 적은 어중간한 값에서는 가까운 다음 값으로 간다. */
export function stepMinutes(region: RegionId, minutes: number, way: 1 | -1): number {
  const stops = minuteStops(region);
  return way > 0
    ? (stops.find((m) => m > minutes) ?? stops[stops.length - 1])
    : (stops.findLast((m) => m < minutes) ?? stops[0]);
}

/**
 * 고른 노선의 역 수에 맞는 제한시간.
 * 역이 적을수록 역마다 주는 시간이 조금씩 늘어난다. 655역은 역당 8초, 20역은 12초쯤이다.
 */
export function suggestMinutes(region: RegionId, lines: readonly string[]): number {
  const wanted = 0.274 * countStations(REGIONS[region], lines) ** 0.893;
  const stops = minuteStops(region);
  return stops.find((m) => m >= wanted) ?? stops[stops.length - 1];
}

/** 위치 맞히기는 짧게 여러 번 하는 쪽이 재미있어 역이 많아도 5분을 넘기지 않는다. */
const minutesFor = (mode: SoloMode, region: RegionId, lines: readonly string[]) =>
  Math.min(suggestMinutes(region, lines), mode === "locate" ? 5 : Infinity);

/** 노선을 바꾼다. 제한시간은 역 수를 따라가되, 직접 고친 값이면 그대로 둔다. */
export function withLines(
  settings: GameSettings,
  lines: string[],
  mode: SoloMode = "recall",
): GameSettings {
  const { region, minutes } = settings;
  const untouched = minutes === minutesFor(mode, region, settings.lines);
  return { ...settings, lines, minutes: untouched ? minutesFor(mode, region, lines) : minutes };
}

export function defaultSettings(region: RegionId = "seoul"): GameSettings {
  const lines = REGIONS[region].lines.map((l) => l.id);
  return {
    region,
    lines,
    minutes: suggestMinutes(region, lines),
    showMarks: true,
  };
}

/** 방식을 바꾸면 제한시간도 그 방식에 맞게 다시 잡는다. */
export function withSoloMode(settings: GameSettings, mode: SoloMode): GameSettings {
  return { ...settings, minutes: minutesFor(mode, settings.region, settings.lines) };
}

/**
 * 지역을 바꾼다. 호선 목록이 지역마다 다르므로 전부 켠 상태로 되돌리고,
 * 역 수가 수십 배까지 차이 나므로 제한시간도 그 지역의 기본값으로 다시 잡는다.
 */
export function withRegion(settings: GameSettings, region: RegionId): GameSettings {
  if (region === settings.region) return settings;
  return { ...defaultSettings(region), showMarks: settings.showMarks };
}

/** 무채색 UI 위에서 서로 구분되고, 노선도 위에 얹어도 읽히는 색들. */
export const PLAYER_COLORS = [
  "#e11d48",
  "#2563eb",
  "#16a34a",
  "#d97706",
  "#7c3aed",
  "#0891b2",
] as const;

export function randomPlayerName() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 9000;
  return `승객${1000 + n}`;
}
