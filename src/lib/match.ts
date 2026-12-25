import { PLAYER_COLORS, type GameSettings, type MultiMode } from "@/lib/game";
import { REGION_IDS, type RegionId } from "@/lib/regions";
import { getSupabase } from "@/lib/supabase";

/**
 * 멀티플레이 서버와 주고받는 말.
 * 규칙과 판정은 전부 supabase/migrations의 match_* 함수 안에 있다.
 */

export type Identity = { id: string; secret: string };

export type MatchSettings = GameSettings & { mode: MultiMode };

export type MatchAnswer = { station: string; player: string; lines: string[] };

export type MatchPlayer = {
  id: string;
  name: string;
  color: string;
  score: number;
  /** 지금 연결돼 있는지. */
  online: boolean;
  /** 판 도중에 스스로 나갔는지. */
  left: boolean;
};

export type MatchSnapshot = {
  /** 이 응답을 만든 서버 시각(에폭 ms). */
  now: number;
  code: string;
  hostId: string;
  /** 공개방 목록에 뜨는지. */
  isPublic: boolean;
  settings: MatchSettings;
  status: "lobby" | "playing";
  round: number;
  startsAt: number | null;
  endsAt: number | null;
  players: MatchPlayer[];
  /** 땅따먹기는 모두의 답안, 대결은 내 답안만. */
  answers: MatchAnswer[];
};

export type AnswerResult = "won" | "taken" | "late";

export type MatchErrorCode =
  | "match_gone"
  | "match_full"
  | "not_in_match"
  | "not_host"
  | "need_players"
  | "no_lines"
  | "kicked"
  | "bad_name"
  | "network";

const MESSAGES: Record<MatchErrorCode, string> = {
  match_gone: "존재하지 않는 방입니다.",
  match_full: "방이 가득 찼습니다.",
  not_in_match: "참가 중인 방이 아닙니다.",
  not_host: "방장 권한이 필요합니다.",
  need_players: "상대가 들어와야 시작할 수 있습니다.",
  no_lines: "노선을 선택하세요.",
  kicked: "방장이 내보낸 방입니다.",
  bad_name: "사용할 수 없는 닉네임입니다.",
  network: "서버에 연결할 수 없습니다. 잠시 후 다시 시도하세요.",
};

export class MatchError extends Error {
  constructor(readonly code: MatchErrorCode) {
    super(MESSAGES[code]);
  }
}

/** 응답이 이보다 늦으면 끊긴 것으로 보고 다시 시도한다. */
const TIMEOUT_MS = 6_000;

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase()
    .rpc(name, args)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (!error) return data as T;
  // 규칙에 걸린 것은 함수가 코드를 그대로 적어 보낸다. 나머지는 모두 통신 문제로 친다.
  throw new MatchError(error.message in MESSAGES ? (error.message as MatchErrorCode) : "network");
}

type RawSnapshot = Omit<MatchSnapshot, "settings" | "players" | "isPublic"> & {
  public: boolean;
  mode: MultiMode;
  region: RegionId;
  lines: string[];
  minutes: number;
  showMarks: boolean;
  players: (Omit<MatchPlayer, "color"> & { seat: number })[];
};

async function snapshot(name: string, args: Record<string, unknown>): Promise<MatchSnapshot> {
  const raw = await call<RawSnapshot>(name, args);
  return {
    now: raw.now,
    code: raw.code,
    hostId: raw.hostId,
    isPublic: raw.public,
    settings: {
      mode: raw.mode,
      region: raw.region,
      lines: raw.lines,
      minutes: raw.minutes,
      showMarks: raw.showMarks,
    },
    status: raw.status,
    round: raw.round,
    startsAt: raw.startsAt,
    endsAt: raw.endsAt,
    players: raw.players.map(({ seat, ...player }) => ({
      ...player,
      color: PLAYER_COLORS[seat],
    })),
    answers: raw.answers,
  };
}

const who = (me: Identity) => ({ p_player: me.id, p_secret: me.secret });

const rules = (s: GameSettings) => ({
  p_region: s.region,
  p_lines: s.lines,
  p_minutes: s.minutes,
  p_show_marks: s.showMarks,
});

export const createMatch = (me: Identity, name: string, settings: GameSettings) =>
  snapshot("match_create", { ...who(me), p_name: name, ...rules(settings) });

export const joinMatch = (code: string, me: Identity, name: string) =>
  snapshot("match_join", { p_code: code, ...who(me), p_name: name });

export const syncMatch = (code: string, me: Identity) =>
  snapshot("match_sync", { p_code: code, ...who(me) });

export const configureMatch = (code: string, me: Identity, settings: MatchSettings) =>
  snapshot("match_configure", {
    p_code: code,
    ...who(me),
    p_mode: settings.mode,
    ...rules(settings),
  });

export const startMatch = (
  code: string,
  me: Identity,
  settings: MatchSettings,
  total: number,
) =>
  snapshot("match_start", {
    p_code: code,
    ...who(me),
    p_mode: settings.mode,
    ...rules(settings),
    p_total: total,
  });

export const setMatchPublic = (code: string, me: Identity, isPublic: boolean) =>
  snapshot("match_set_public", { p_code: code, ...who(me), p_public: isPublic });

export const kickPlayer = (code: string, me: Identity, target: string) =>
  snapshot("match_kick", { p_code: code, ...who(me), p_target: target });

/** 공개방 목록의 한 줄. */
export type OpenMatch = {
  code: string;
  mode: MultiMode;
  region: RegionId;
  lines: string[];
  minutes: number;
  host: string;
  players: number;
};

/** 지금 들어갈 수 있는 공개방. 이 앱이 아직 모르는 지역의 방은 뺀다. */
export const listMatches = async () =>
  (await call<OpenMatch[]>("match_list", {})).filter(({ region }) => REGION_IDS.includes(region));

export const rematch = (code: string, me: Identity) =>
  snapshot("match_rematch", { p_code: code, ...who(me) });

export const answerMatch = (
  code: string,
  me: Identity,
  round: number,
  station: string,
  lines: string[],
) =>
  call<{ result: AnswerResult; score: number | null; endsAt: number | null }>("match_answer", {
    p_code: code,
    ...who(me),
    p_round: round,
    p_station: station,
    p_lines: lines,
  });

export const leaveMatch = (code: string, me: Identity) =>
  call<null>("match_leave", { p_code: code, ...who(me) });
