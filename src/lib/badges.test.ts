import { beforeEach, expect, test } from "vitest";

import {
  BADGE_COUNT,
  BADGE_GROUPS,
  badgeOf,
  solvedBadges,
  streakBadges,
  winBadges,
} from "./badges";
import { addBadges, clearProgress, mergeProgress, readProgress } from "./progress";
import { REGIONS } from "./regions";

beforeEach(() => localStorage.clear());

test("배지 id는 서로 겹치지 않고, 서버가 받는 길이를 넘지 않는다", () => {
  const all = BADGE_GROUPS.flatMap(({ badges }) => badges);
  expect(all).toHaveLength(BADGE_COUNT);
  for (const { id } of all) expect(id.length).toBeLessThanOrEqual(80);
});

test("배지 이름은 서로 겹치지 않는다. 지방의 호선에는 지역을 붙인다", () => {
  const labels = BADGE_GROUPS.flatMap(({ badges }) => badges.map(({ label }) => label));
  expect(new Set(labels).size).toBe(labels.length);
  for (const label of ["1호선", "부산 1호선", "대구 1호선", "광주 1호선", "대전 1호선", "동해선"]) {
    expect(labels).toContain(label);
  }
});

test("노선은 그 노선의 역을 다 맞혔을 때, 지역은 모든 역을 맞혔을 때 얻는다", () => {
  const { lines, stationMasks } = REGIONS.busan;
  const [first] = lines;
  expect(solvedBadges("busan", { [first.id]: first.stationCount - 1 }, 40)).toEqual([]);
  const one = solvedBadges("busan", { [first.id]: first.stationCount }, 40);
  expect(one.map((id) => badgeOf(id)?.line)).toEqual([first]);
  const every = Object.fromEntries(lines.map((l) => [l.id, l.stationCount]));
  expect(solvedBadges("busan", every, stationMasks.length)).toHaveLength(lines.length + 1);

  // 노선이 하나뿐인 지역은 노선 배지만 준다.
  const { stationCount } = REGIONS.daejeon.lines[0];
  const only = solvedBadges("daejeon", { "1호선": stationCount }, stationCount);
  expect(only.map((id) => badgeOf(id)?.label)).toEqual(["대전 1호선"]);
});

test("연속으로 맞힌 만큼 아래 단계까지 함께 얻는다", () => {
  expect(streakBadges(9)).toEqual([]);
  expect(streakBadges(30).map((id) => badgeOf(id)?.label)).toEqual(["10연속", "30연속"]);
});

test("승리 배지는 상대가 있고 혼자 1등일 때만 얻는다", () => {
  const me = (score: number) => ({ score, isMe: true });
  const you = (score: number) => ({ score, isMe: false });
  expect(winBadges("versus", [me(5), you(3), you(4)])).toHaveLength(1);
  expect(winBadges("versus", [me(5), you(5)])).toEqual([]);
  expect(winBadges("versus", [me(0), you(0)])).toEqual([]);
  expect(winBadges("versus", [me(5)])).toEqual([]);
});

test("새로 얻은 배지만 돌려주고, 처음 얻은 시각을 지킨다", () => {
  expect(addBadges(["a", "b"])).toEqual(["a", "b"]);
  const { badges } = readProgress();
  expect(addBadges(["b", "c"])).toEqual(["c"]);
  expect(readProgress().badges.b).toBe(badges.b);
});

test("서버의 기록과 합칠 때 높은 점수와 먼저 얻은 배지를 남긴다", () => {
  localStorage.setItem("sq:hs:busan:1:5", "10");
  localStorage.setItem("sq:hs:busan:2:5", "3");
  localStorage.setItem("sq:badges", JSON.stringify({ a: 200, mine: 5 }));
  mergeProgress({
    scores: { "busan:1:5": 7, "busan:2:5": 9, "x:1:1": 4 },
    badges: { a: 100, b: 1 },
  });
  expect(readProgress()).toEqual({
    scores: { "busan:1:5": 10, "busan:2:5": 9, "x:1:1": 4 },
    badges: { a: 100, b: 1, mine: 5 },
  });
});

test("기록을 지워도 다른 저장값은 남는다", () => {
  localStorage.setItem("sq:hs:busan:1:5", "10");
  localStorage.setItem("sq:playerName", "나");
  addBadges(["a"]);
  clearProgress();
  expect(readProgress()).toEqual({ scores: {}, badges: {} });
  expect(localStorage.getItem("sq:playerName")).toBe("나");
});
