import type { LineMeta } from "@/lib/data/generated";
import type { MultiMode } from "@/lib/game";
import { REGION_IDS, REGIONS, type RegionId } from "@/lib/regions";

/**
 * 배지. 무엇을 얻었는지는 progress.ts가 저장하고, 여기서는 어떤 배지가 있고 언제 얻는지만 정한다.
 * id는 저장되는 값이라 한번 배포하면 바꾸지 않는다.
 */
export type Badge = {
  id: string;
  label: string;
  /** 어떻게 얻는지. */
  hint: string;
  kind: "line" | "region" | "streak" | "win";
  /** 노선 배지는 노선 심볼을 그대로 쓴다. */
  line?: LineMeta;
};

/** 위치 맞히기에서 넘기지 않고 이만큼 이어서 맞히면 얻는다. */
export const STREAKS = [10, 30, 50];

const lineId = (region: RegionId, line: string) => `line:${region}:${line}`;
const regionId = (region: RegionId) => `region:${region}`;
const streakId = (count: number) => `streak:${count}`;
const winId = (mode: MultiMode) => `win:${mode}`;

/** 1호선은 지역마다 있다. 수도권이 아니면 '부산 1호선'처럼 지역을 붙인다. 동해선처럼 하나뿐인 이름은 그대로 둔다. */
const lineName = (region: RegionId, line: string) =>
  region !== "seoul" && /^\d+호선$/.test(line) ? `${REGIONS[region].label} ${line}` : line;

export const BADGE_GROUPS: { label: string; badges: Badge[] }[] = [
  ...REGION_IDS.map((id) => {
    const { label, lines } = REGIONS[id];
    return {
      label,
      badges: [
        ...lines.map((line): Badge => ({
          id: lineId(id, line.id),
          label: lineName(id, line.id),
          hint: `한 판에 ${lineName(id, line.id)}의 모든 역 맞히기`,
          kind: "line",
          line,
        })),
        // 노선이 하나뿐인 지역은 완주가 노선 배지와 같은 것이라 따로 두지 않는다.
        ...(lines.length > 1
          ? [
              {
                id: regionId(id),
                label: `${label} 완주`,
                hint: `한 판에 ${label}의 모든 역 맞히기`,
                kind: "region" as const,
              },
            ]
          : []),
      ],
    };
  }),
  {
    label: "위치 맞히기",
    badges: STREAKS.map((count) => ({
      id: streakId(count),
      label: `${count}연속`,
      hint: `위치 맞히기에서 넘기지 않고 ${count}역 연속으로 맞히기`,
      kind: "streak" as const,
    })),
  },
  {
    label: "멀티플레이",
    badges: [
      {
        id: winId("territory"),
        label: "땅따먹기 승리",
        hint: "땅따먹기에서 단독 1등 하기",
        kind: "win",
      },
      { id: winId("versus"), label: "대결 승리", hint: "대결에서 단독 1등 하기", kind: "win" },
    ],
  },
];

const ALL = new Map(BADGE_GROUPS.flatMap(({ badges }) => badges).map((b) => [b.id, b]));
export const BADGE_COUNT = ALL.size;
/** 저장된 id 가운데 지금은 없는 배지(없어진 노선 등)는 undefined다. */
export const badgeOf = (id: string) => ALL.get(id);

/** 지금까지 맞힌 것으로 얻는 노선·지역 배지. */
export function solvedBadges(
  region: RegionId,
  solvedByLine: Record<string, number>,
  solved: number,
) {
  const { lines, stationMasks } = REGIONS[region];
  const ids = lines
    .filter((line) => (solvedByLine[line.id] ?? 0) >= line.stationCount)
    .map((line) => lineId(region, line.id));
  if (lines.length > 1 && solved >= stationMasks.length) ids.push(regionId(region));
  return ids;
}

export const streakBadges = (streak: number) =>
  STREAKS.filter((count) => streak >= count).map(streakId);

/** 비긴 것은 이긴 것이 아니다. 아무도 못 맞힌 판도 마찬가지다. */
export function winBadges(mode: MultiMode, players: { score: number; isMe: boolean }[]) {
  const mine = players.find((p) => p.isMe)?.score ?? 0;
  const others = players.filter((p) => !p.isMe);
  const won = mine > 0 && others.length > 0 && others.every((p) => p.score < mine);
  return won ? [winId(mode)] : [];
}
