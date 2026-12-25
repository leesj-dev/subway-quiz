import { REGIONS, type RegionId } from "@/lib/regions";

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
};

export const DEFAULT_VIEW: ViewSettings = {
  dim: 30,
  transferColors: true,
  zoomOnSelect: true,
};

export function defaultSettings(region: RegionId = "seoul"): GameSettings {
  return {
    region,
    lines: REGIONS[region].lines.map((l) => l.id),
    minutes: REGIONS[region].defaultMinutes,
    showMarks: true,
  };
}

/** 방식을 바꾸면 제한시간도 그 방식에 맞게 다시 잡는다. 위치 맞히기는 짧게 여러 번 하는 쪽이 재미있다. */
export function withSoloMode(settings: GameSettings, mode: SoloMode): GameSettings {
  const { defaultMinutes } = REGIONS[settings.region];
  return { ...settings, minutes: mode === "locate" ? Math.min(5, defaultMinutes) : defaultMinutes };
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
