import type { MultiMode, SoloMode } from "@/lib/game";
import { linesToMask, REGION_IDS, REGIONS, type RegionId } from "@/lib/regions";

/**
 * 끝까지 한 판들의 기록. 통계와 그래프는 모두 여기서 계산한다. React에 의존하지 않음.
 * 이름과 뜻이 그대로 저장되는 값이라 한번 배포하면 바꾸지 않는다.
 */
export type PlayMode = SoloMode | MultiMode;

export type Play = {
  id: string;
  /** 끝난 시각(에폭 ms). */
  at: number;
  mode: PlayMode;
  region: RegionId;
  lines: string[];
  minutes: number;
  /** 실제로 한 시간(초). */
  seconds: number;
  score: number;
  /** 물어본 역의 수. 위치 맞히기는 시간 안에 나온 역만 센다. */
  total: number;
  /** 이 판을 하기 전의 최고기록. 혼자 한 판에만 있다. */
  before: number;
  /** 못 맞힌 역의 노선도 id. */
  missed: string[];
  /** 여럿이 한 판에만 있다. tied는 같은 등수가 또 있는지. */
  rank?: number;
  tied?: boolean;
  players?: number;
};

/** 브라우저와 서버 모두 최근 것부터 이만큼만 둔다. supabase/schema.sql과 같아야 한다. */
export const PLAYS_KEPT = 3000;

const PLAYS_KEY = "sq:plays";
/**
 * 지운 판의 자리. 그냥 없애면 다른 기기나 서버에 남은 것이 되돌아오므로 지웠다는 것을 남겨 함께 주고받는다.
 * 지역이 없어서 이것을 모르는 예전 앱도 모르는 지역의 판으로 여겨 건너뛴다.
 */
type Removed = Pick<Play, "id" | "at"> & { deleted: true };
/** 서버와 주고받는 것. */
export type PlayRecord = Play | Removed;
/** owner는 이 판을 이미 올려 둔 계정. 다른 계정으로 로그인하면 다시 올린다. */
type Stored = PlayRecord & { owner?: string };

const isRemoved = (play: PlayRecord): play is Removed => "deleted" in play;

function read(): Stored[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(PLAYS_KEY) ?? "[]");
    return Array.isArray(saved) ? (saved as Stored[]) : [];
  } catch {
    return [];
  }
}

function write(plays: Stored[]) {
  const kept = plays.sort((a, b) => a.at - b.at).slice(-PLAYS_KEPT);
  // 저장 공간이 모자라면 오래된 판의 못 맞힌 역부터 비운다. 점수와 시각은 남는다.
  for (let bare = 0; ; bare = Math.min(kept.length, bare + Math.ceil(kept.length / 4))) {
    const slim = kept.map((play, i) =>
      i < bare && !isRemoved(play) ? { ...play, missed: [] } : play,
    );
    try {
      window.localStorage.setItem(PLAYS_KEY, JSON.stringify(slim));
      return;
    } catch {
      if (bare >= kept.length) return;
    }
  }
}

/** 오래된 것부터. 지운 판과 이 앱이 모르는 지역의 판은 뺀다. */
export const readPlays = (): Play[] =>
  read().filter((play): play is Play => !isRemoved(play) && REGION_IDS.includes(play.region));

/** 끝난 판을 새로고침하면 같은 판이 또 끝난다. 이미 있는 판은 그대로 둔다. */
export function addPlay(play: Play) {
  const plays = read();
  if (!plays.some(({ id }) => id === play.id)) write([...plays, play]);
}

/** 판 하나를 지운다. 따로 저장된 최고기록과 배지는 건드리지 않는다. */
export const removePlay = (id: string) =>
  write(read().map((play) => (play.id === id ? { id, at: play.at, deleted: true } : play)));

/** 이 계정에 아직 올리지 않은 판. 올린 뒤에 지운 판도 들어간다. */
export const unsentPlays = (owner: string, limit: number): PlayRecord[] =>
  read()
    .filter((play) => play.owner !== owner)
    .slice(0, limit)
    .map((play) => {
      const bare = { ...play };
      delete bare.owner;
      return bare;
    });

/** 올린 판에 표시하고, 받아 온 판을 더한다. */
export function mergePlays(owner: string, sent: PlayRecord[], received: PlayRecord[]) {
  if (sent.length === 0 && received.length === 0) return;
  const done = new Map(sent.map((play) => [play.id, isRemoved(play)]));
  // 올리는 사이에 지운 판은 지웠다는 것을 아직 올리지 못했다. 표시하지 않고 다음에 올린다.
  const plays = new Map<string, Stored>(
    read().map((play) => [
      play.id,
      done.get(play.id) === isRemoved(play) ? { ...play, owner } : play,
    ]),
  );
  for (const play of received) {
    const mine = plays.get(play.id);
    if (mine && isRemoved(mine) && !isRemoved(play)) continue;
    plays.set(play.id, { ...play, owner });
  }
  write([...plays.values()]);
}

export const clearPlays = () => window.localStorage.removeItem(PLAYS_KEY);

// ── 같은 구성끼리 묶기 ──────────────────────────────────────────────────────

/**
 * 최고기록은 판 구성이 같을 때만 비교할 수 있다.
 * 호선을 몇 개 끄고 친 기록과 전 노선 기록을 같은 칸에 넣으면 의미가 없어서
 * (지역, 켠 호선, 제한시간)을 키에 함께 넣는다.
 * 방식이 다른 판도 섞지 않는다. 예전 기록이 이어지도록 모두 맞히기의 키는 그대로 둔다.
 */
export function setupKey(
  { region, lines, minutes }: Pick<Play, "region" | "lines" | "minutes">,
  mode: PlayMode,
) {
  const prefix = mode === "recall" ? "" : `${mode}:`;
  return `${prefix}${region}:${linesToMask(REGIONS[region], lines)}:${minutes}`;
}

export type Setup = Pick<Play, "mode" | "region" | "lines" | "minutes">;

/** 키를 판 구성으로 되돌린다. 판 기록이 없는 예전 최고기록은 키밖에 남아 있지 않다. */
function parseKey(key: string): Setup | null {
  const parts = key.split(":");
  const mode = (parts.length === 4 ? parts.shift() : "recall") as PlayMode;
  const region = REGION_IDS.find((id) => id === parts[0]);
  if (!region || parts.length !== 3) return null;
  const mask = Number(parts[1]);
  const lines = REGIONS[region].lines.filter((_, i) => mask & (1 << i)).map(({ id }) => id);
  return lines.length > 0 ? { mode, region, lines, minutes: Number(parts[2]) } : null;
}

export type Track = Setup & {
  key: string;
  best: number;
  plays: Play[];
};

/** 같은 구성으로 한 판들. 최근에 한 구성이 앞에 온다. */
export function tracksOf(plays: Play[], scores: Record<string, number>): Track[] {
  const tracks = new Map<string, Track>();
  const track = (key: string, setup: Setup) => {
    const found = tracks.get(key) ?? { ...setup, key, best: scores[key] ?? 0, plays: [] };
    tracks.set(key, found);
    return found;
  };
  for (const play of plays) {
    const { mode, region, lines, minutes } = play;
    const into = track(setupKey(play, mode), { mode, region, lines, minutes });
    into.plays.push(play);
    into.best = Math.max(into.best, play.score, play.before);
  }
  for (const key of Object.keys(scores)) {
    const setup = parseKey(key);
    if (setup) track(key, setup);
  }
  return [...tracks.values()].sort((a, b) => (b.plays.at(-1)?.at ?? 0) - (a.plays.at(-1)?.at ?? 0));
}

/** 판마다 그때까지의 최고기록과, 그 판에서 기록을 깼는지. */
export function bestSoFar(plays: Play[]) {
  let best = 0;
  return plays.map(({ score, before }) => {
    best = Math.max(best, before);
    const record = score > best;
    best = Math.max(best, score);
    return { best, record };
  });
}

// ── 통계 ────────────────────────────────────────────────────────────────────

/** 비긴 1등은 무승부다. 혼자 한 판이면 null. */
export function outcome({ rank, tied }: Play): "win" | "draw" | "loss" | null {
  if (rank === undefined) return null;
  return rank > 1 ? "loss" : tied ? "draw" : "win";
}

export function summarize(plays: Play[]) {
  const sum = { games: plays.length, solved: 0, seconds: 0, win: 0, draw: 0, loss: 0 };
  for (const play of plays) {
    sum.solved += play.score;
    sum.seconds += play.seconds;
    const result = outcome(play);
    if (result) sum[result] += 1;
  }
  return sum;
}

export type Missed = { region: RegionId; station: string; count: number };

/** 두 번 이상 못 맞힌 역을 많은 것부터. 횟수가 같으면 최근에 못 맞힌 것이 앞에 온다. */
export function oftenMissed(plays: Play[], region: RegionId): Missed[] {
  const counts = new Map<string, Missed>();
  for (const play of plays.toReversed()) {
    if (play.region !== region) continue;
    for (const station of play.missed) {
      const found = counts.get(station);
      if (found) found.count += 1;
      else counts.set(station, { region, station, count: 1 });
    }
  }
  return [...counts.values()].filter(({ count }) => count > 1).sort((a, b) => b.count - a.count);
}

/** 노선도 id를 읽을 이름으로. 이름이 같은 두 역은 id에 노선이 붙어 있어 그것까지 적는다. */
export const stationName = (id: string) => id.replace(/_(.+)$/, "($1)");

/** 켠 노선을 짧게. */
export function linesLabel({ region, lines }: Pick<Play, "region" | "lines">) {
  if (lines.length >= REGIONS[region].lines.length) return "전 노선";
  return lines.length > 2 ? `${lines[0]} 외 ${lines.length - 1}개` : lines.join(", ");
}
