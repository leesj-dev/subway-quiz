import type { GameSettings, SoloMode } from "@/lib/game";
import type { Identity } from "@/lib/match";
import { linesToMask, REGIONS } from "@/lib/regions";

/**
 * 최고기록은 판 구성이 같을 때만 비교할 수 있다.
 * 호선을 몇 개 끄고 친 기록과 전 노선 기록을 같은 칸에 넣으면 의미가 없어서
 * (지역, 켠 호선, 제한시간)을 키에 함께 넣는다.
 * 방식이 다른 판도 섞지 않는다. 예전 기록이 이어지도록 모두 맞히기의 키는 그대로 둔다.
 */
function key(settings: GameSettings, mode: SoloMode) {
  const mask = linesToMask(REGIONS[settings.region], settings.lines);
  return `sq:hs:${mode === "locate" ? "locate:" : ""}${settings.region}:${mask}:${settings.minutes}`;
}

export function readHighScore(settings: GameSettings, mode: SoloMode = "recall"): number {
  const raw = window.localStorage.getItem(key(settings, mode));
  return raw ? (Number(raw) || 0) : 0;
}

export function writeHighScore(
  settings: GameSettings,
  score: number,
  mode: SoloMode = "recall",
): number {
  const best = Math.max(readHighScore(settings, mode), score);
  window.localStorage.setItem(key(settings, mode), String(best));
  return best;
}

const PLAYER_NAME_KEY = "sq:playerName";
const IDENTITY_KEY = "sq:me";
const MATCH_KEY = "sq:match";

/**
 * 로그인이 없으므로 임의의 값 한 쌍으로 신원을 대신한다.
 *
 * 브라우저가 아니라 탭마다 하나씩 둔다. 새로고침해도 그대로 남아 하던 판으로 돌아올 수
 * 있고, 한 브라우저에서 탭 두 개를 열면 서로 다른 사람이 된다.
 */
export function getIdentity(): Identity {
  const saved = window.sessionStorage.getItem(IDENTITY_KEY);
  if (saved) return JSON.parse(saved) as Identity;
  const me = { id: crypto.randomUUID(), secret: crypto.randomUUID() };
  window.sessionStorage.setItem(IDENTITY_KEY, JSON.stringify(me));
  return me;
}

/** 지금 들어가 있는 방. 새로고침한 뒤 돌아갈 곳이다. */
export function readCurrentMatch(): string | null {
  return window.sessionStorage.getItem(MATCH_KEY);
}

export function writeCurrentMatch(code: string | null) {
  if (code) window.sessionStorage.setItem(MATCH_KEY, code);
  else window.sessionStorage.removeItem(MATCH_KEY);
}

export function readPlayerName(): string | null {
  return window.localStorage.getItem(PLAYER_NAME_KEY);
}

export function writePlayerName(name: string) {
  window.localStorage.setItem(PLAYER_NAME_KEY, name);
}
