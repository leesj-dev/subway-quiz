import { solvedBadges, streakBadges, winBadges } from "@/lib/badges";
import type { MultiMode, SoloMode } from "@/lib/game";
import type { Play } from "@/lib/plays";
import { findStation, REGIONS, stationsOn, type RegionId, type Station } from "@/lib/regions";

/**
 * 한 판의 규칙. 화면도 노선도도 서버도 모르고, 모두 값을 받아 값을 돌려주는 함수다.
 *
 * Round는 이 기기에서 벌어진 일(맞힌 역, 넘긴 역, 끝난 까닭)만 담는다. 점수나 못 맞힌 역처럼
 * 거기서 셀 수 있는 것은 담지 않고 tally가 그때그때 센다. 여럿이 하는 판의 답안은 서버에
 * 쌓이므로 Round에 넣지 않고 tally에 따로 준다.
 */

export type RoundSetup = {
  mode: SoloMode | MultiMode;
  region: RegionId;
  /** 켠 노선. */
  lines: readonly string[];
  /** 위치 맞히기에서 이 역들만 묻는다. 틀린 역만 다시 푸는 판이고, 기록에 남기지 않는다. */
  only?: readonly string[] | null;
};

/** 판이 끝난 까닭. 시간이 다 됐거나, 다 맞혔거나(다 물었거나), 직접 그만뒀다. */
export type Ending = "time" | "cleared" | "stopped";

export type Round = {
  readonly setup: RoundSetup;
  /** 혼자 할 때 맞힌 역 id를 맞힌 순서대로. */
  readonly solved: readonly string[];
  /** 위치 맞히기에서 물을 순서. 다른 방식에서는 비어 있다. */
  readonly questions: readonly string[];
  /** 몇 번째 역을 묻고 있는지. */
  readonly turn: number;
  /** 답을 보여 주고 다음 역으로 넘어가는 사이. */
  readonly between: boolean;
  /** 못 맞히고 넘긴 역. */
  readonly skipped: readonly string[];
  /** 넘기지 않고 이어서 맞힌 수와, 그 가운데 가장 길었던 것. */
  readonly streak: number;
  readonly bestStreak: number;
  readonly ending: Ending | null;
};

export type RoundEvent =
  | { type: "solve"; station: string }
  | { type: "skip" }
  /** 답을 다 보여 줬다. 다음 역을 묻는다. */
  | { type: "next" }
  | { type: "end"; by: Ending };

/** 순서를 섞은 새 배열. */
export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function startRound(setup: RoundSetup, random = Math.random): Round {
  const ids = stationsOn(REGIONS[setup.region], setup.lines).map(({ id }) => id);
  const asked = setup.only ? ids.filter((id) => setup.only?.includes(id)) : ids;
  return {
    setup,
    solved: [],
    questions: setup.mode === "locate" ? shuffle(asked, random) : [],
    turn: 0,
    between: false,
    skipped: [],
    streak: 0,
    bestStreak: 0,
    ending: null,
  };
}

/** 지금 묻는 역. 답을 보여 주는 동안에도 그 역이고, 다 물었으면 null이다. */
export const askedNow = (round: Round): string | null => round.questions[round.turn] ?? null;

/** 일어난 일을 반영한 새 판. 그때 일어날 수 없는 일이면 받은 판을 그대로 돌려준다. */
export function playRound(round: Round, event: RoundEvent): Round {
  if (round.ending) return round;
  const asking = round.between ? null : askedNow(round);

  switch (event.type) {
    case "solve": {
      const { station } = event;
      if (round.solved.includes(station)) return round;
      const solved = [...round.solved, station];
      if (round.setup.mode !== "locate") return { ...round, solved };
      if (station !== asking) return round;
      const streak = round.streak + 1;
      const bestStreak = Math.max(round.bestStreak, streak);
      return { ...round, solved, streak, bestStreak, between: true };
    }
    case "skip":
      if (!asking) return round;
      return { ...round, skipped: [...round.skipped, asking], streak: 0, between: true };
    case "next":
      return round.between ? { ...round, turn: round.turn + 1, between: false } : round;
    case "end":
      // 묻는 도중에 끝났으면 그 역도 못 맞힌 것이다.
      return {
        ...round,
        skipped: asking ? [...round.skipped, asking] : round.skipped,
        ending: event.by,
      };
  }
}

// ── 채점 ────────────────────────────────────────────────────────────────────

export type Verdict =
  | { kind: "wrong" }
  /** 맞는 이름이지만 이미 나온 역이다. */
  | { kind: "known"; station: Station }
  | { kind: "right"; station: Station };

/**
 * 친 답을 채점한다. 위치 맞히기는 지금 묻는 역의 이름인지, 나머지는 고른 노선에 있는 역인지 본다.
 * known은 이미 노선도에 드러난 역들.
 */
export function judge(
  { setup, ...round }: Round,
  input: string,
  line: string | null,
  known: ReadonlySet<string>,
): Verdict {
  const region = REGIONS[setup.region];
  if (setup.mode === "locate") {
    const station = region.stations.get(round.questions[round.turn] ?? "");
    const right = station?.lines.some((l) => findStation(region, input, l) === station);
    return station && right ? { kind: "right", station } : { kind: "wrong" };
  }
  const station = line && setup.lines.includes(line) ? findStation(region, input, line) : null;
  if (!station) return { kind: "wrong" };
  return { kind: known.has(station.id) ? "known" : "right", station };
}

// ── 집계 ────────────────────────────────────────────────────────────────────

/** 여럿이 하는 판에서 서버에 쌓인 답안 하나. 대결에서는 내 것만 온다. */
export type Claim = { station: string; player: string };

export type Tally = {
  /** 내가 맞힌 역 수. */
  score: number;
  /** 점수 옆에 적는 수. 위치 맞히기는 지금까지 물어본 역의 수, 나머지는 켠 노선의 역 수다. */
  outOf: number;
  /** 노선 → 내가 맞힌 역 수. */
  solvedByLine: Record<string, number>;
  /** 노선도에 드러난 역. 땅따먹기는 남이 차지한 역도 들어 있다. */
  known: ReadonlySet<string>;
  /** 시간이 남았어도 더 할 것이 없는지. 여럿이 할 때는 서버가 정하므로 늘 false다. */
  cleared: boolean;
  /** 못 맞힌 역. 위치 맞히기는 물어본 역 가운데서만 센다. */
  missed: string[];
};

export function tally(round: Round, claims?: { all: readonly Claim[]; me: string }): Tally {
  const { mode, region, lines } = round.setup;
  const { stations } = REGIONS[region];
  const mine = claims
    ? claims.all.filter(({ player }) => player === claims.me).map(({ station }) => station)
    : round.solved;
  const known = new Set(claims ? claims.all.map(({ station }) => station) : round.solved);
  const locating = mode === "locate";

  const solvedByLine = Object.fromEntries(lines.map((line) => [line, 0]));
  for (const id of mine) {
    for (const line of stations.get(id)?.lines ?? []) {
      if (line in solvedByLine) solvedByLine[line] += 1;
    }
  }

  const inPlay = stationsOn(REGIONS[region], lines);
  return {
    score: mine.length,
    outOf: locating ? mine.length + round.skipped.length : inPlay.length,
    solvedByLine,
    known,
    cleared: locating
      ? round.turn >= round.questions.length
      : !claims && inPlay.length > 0 && mine.length >= inPlay.length,
    missed: locating
      ? [...round.skipped]
      : inPlay.filter(({ id }) => !known.has(id)).map(({ id }) => id),
  };
}

/** 노선마다 못 맞힌 역의 이름을, 노선을 따라가는 순서로. */
export function missedByLine({ region, lines }: RoundSetup, missed: readonly string[]) {
  const left = new Set(missed);
  const { lines: all, stations } = REGIONS[region];
  return Object.fromEntries(
    all
      .filter(({ id }) => lines.includes(id))
      .map((line) => [
        line.id,
        line.stations.filter((id) => left.has(id)).map((id) => stations.get(id)?.name ?? id),
      ]),
  );
}

/**
 * 결과 화면에 쓸 노선과 역 수. 위치 맞히기는 물어본 역만 세고, 한 번도 묻지 않은 노선은 뺀다.
 */
export function resultLines({ setup, solved, skipped }: Round) {
  const lines = REGIONS[setup.region].lines.filter(({ id }) => setup.lines.includes(id));
  if (setup.mode !== "locate") return lines;
  const asked = new Set([...solved, ...skipped]);
  return lines
    .map((line) => ({
      ...line,
      stationCount: line.stations.filter((id) => asked.has(id)).length,
    }))
    .filter((line) => line.stationCount > 0);
}

// ── 배지와 기록 ─────────────────────────────────────────────────────────────

type Rival = { score: number; isMe: boolean };

/** 지금까지 한 것으로 얻는 배지. 틀린 역만 다시 푸는 판에서는 주지 않는다. */
export function earnedBadges(
  { setup, bestStreak, ending }: Round,
  { score, solvedByLine }: Tally,
  players?: readonly Rival[],
): string[] {
  if (setup.only) return [];
  const { mode } = setup;
  const won = ending && players && (mode === "territory" || mode === "versus");
  return [
    ...solvedBadges(setup.region, solvedByLine, score),
    ...streakBadges(bestStreak),
    ...(won ? winBadges(mode, [...players]) : []),
  ];
}

/** 끝난 판을 내 기록에 남길 모양으로. */
export function toPlay(
  { setup }: Round,
  { score, outOf, missed }: Tally,
  rest: Pick<Play, "id" | "at" | "minutes" | "before"> & {
    startedAt: number;
    players?: readonly Rival[];
  },
): Play {
  const { startedAt, players = [], ...kept } = rest;
  const rivals = players.filter(({ isMe }) => !isMe);
  return {
    ...kept,
    mode: setup.mode,
    region: setup.region,
    lines: [...setup.lines],
    seconds: Math.max(0, Math.round((rest.at - startedAt) / 1000)),
    score,
    total: outOf,
    missed,
    ...(rivals.length > 0 && {
      rank: 1 + rivals.filter((p) => p.score > score).length,
      tied: rivals.some((p) => p.score === score),
      players: rivals.length + 1,
    }),
  };
}
