/**
 * 이 브라우저에 쌓인 최고기록과 배지. 로그인하지 않아도 여기에 그대로 남고,
 * 로그인하면 account.ts가 이것을 통째로 서버의 것과 합친다. 판마다의 기록은 plays.ts에 있다.
 */
export type Progress = {
  /** 판 구성 → 맞힌 역 수. */
  scores: Record<string, number>;
  /** 배지 → 처음 얻은 시각(에폭 ms). */
  badges: Record<string, number>;
};

/** 최고기록 하나하나의 키 앞에 붙는 말. 예전부터 이 이름으로 저장돼 있다. */
export const SCORE_PREFIX = "sq:hs:";
const BADGES_KEY = "sq:badges";

const store = () => window.localStorage;
const scoreKeys = () => Object.keys(store()).filter((key) => key.startsWith(SCORE_PREFIX));

export function readBadges(): Record<string, number> {
  try {
    return (JSON.parse(store().getItem(BADGES_KEY) ?? "{}") ?? {}) as Record<string, number>;
  } catch {
    return {};
  }
}

/** 새로 얻은 것만 저장하고 돌려준다. 이미 있던 배지는 처음 얻은 시각을 지킨다. */
export function addBadges(ids: string[]): string[] {
  const badges = readBadges();
  const fresh = ids.filter((id) => !(id in badges));
  if (fresh.length > 0) {
    for (const id of fresh) badges[id] = Date.now();
    store().setItem(BADGES_KEY, JSON.stringify(badges));
  }
  return fresh;
}

export function readProgress(): Progress {
  const scores: Progress["scores"] = {};
  for (const key of scoreKeys()) {
    const score = Number(store().getItem(key));
    if (Number.isInteger(score) && score > 0) scores[key.slice(SCORE_PREFIX.length)] = score;
  }
  return { scores, badges: readBadges() };
}

/** 받아 온 것을 합친다. 받아 오는 사이에 끝난 판이 있을 수 있어서 덮어쓰지 않는다. */
export function mergeProgress({ scores, badges }: Progress) {
  const mine = readProgress();
  for (const [key, score] of Object.entries(scores)) {
    if (score > (mine.scores[key] ?? 0)) store().setItem(SCORE_PREFIX + key, String(score));
  }
  const merged = { ...badges };
  for (const [id, at] of Object.entries(mine.badges)) merged[id] = Math.min(at, merged[id] ?? at);
  store().setItem(BADGES_KEY, JSON.stringify(merged));
}

export function clearProgress() {
  for (const key of scoreKeys()) store().removeItem(key);
  store().removeItem(BADGES_KEY);
}
