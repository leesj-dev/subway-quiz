import { expect, test } from "vitest";

import {
  askedNow,
  earnedBadges,
  judge,
  missedByLine,
  playRound,
  resultLines,
  shuffle,
  startRound,
  tally,
  toPlay,
  type Round,
  type RoundEvent,
} from "@/lib/round";
import { REGIONS } from "@/lib/regions";

const run = (round: Round, ...events: RoundEvent[]) => events.reduce(playRound, round);
const daejeon = { region: "daejeon", lines: ["1호선"] } as const;
const recall = () => startRound({ mode: "recall", ...daejeon });
const locate = (only?: string[]) => startRound({ mode: "locate", ...daejeon, only });
const solve = (round: Round): RoundEvent => ({ type: "solve", station: askedNow(round)! });
const all = [...REGIONS.daejeon.stations.keys()];

test("섞어도 빠지거나 겹치는 역이 없다", () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const mixed = shuffle(items);
  expect(mixed).not.toBe(items);
  expect([...mixed].sort((a, b) => a - b)).toEqual(items);
});

test("모두 맞히기: 같은 역을 두 번 맞혀도 한 번만 세고, 다 맞히면 끝낼 수 있다", () => {
  const twice = run(recall(), { type: "solve", station: "시청" }, { type: "solve", station: "시청" });
  expect(tally(twice)).toMatchObject({ score: 1, outOf: 22, cleared: false });
  const done = all.reduce((r, station) => playRound(r, { type: "solve", station }), recall());
  expect(tally(done)).toMatchObject({ score: 22, cleared: true, missed: [] });
});

test("위치 맞히기: 맞히거나 넘긴 뒤 답을 보여 주고 다음 역을 묻는다", () => {
  let round = locate();
  const [first, second] = round.questions;
  // 묻지 않은 역은 맞힐 수 없다.
  expect(playRound(round, { type: "solve", station: second })).toBe(round);

  round = run(round, solve(round));
  expect(round).toMatchObject({ solved: [first], between: true });
  // 답을 보여 주는 동안에는 넘길 수 없다.
  expect(playRound(round, { type: "skip" })).toBe(round);

  round = run(round, { type: "next" }, { type: "skip" });
  expect(round).toMatchObject({ skipped: [second], streak: 0, bestStreak: 1, between: true });
  expect(tally(round)).toMatchObject({ score: 1, outOf: 2, missed: [second] });
});

test("위치 맞히기: 묻는 도중에 끝나면 그 역도 못 맞힌 것이고, 답을 보여 주는 중이었으면 아니다", () => {
  const asking = run(locate(), { type: "end", by: "time" });
  expect(tally(asking).missed).toEqual([asking.questions[0]]);
  const start = locate();
  const between = run(start, solve(start), { type: "end", by: "time" });
  expect(tally(between).missed).toEqual([]);
});

test("위치 맞히기: 틀린 역만 다시 풀면 그 역만 묻고 배지를 주지 않는다", () => {
  const round = locate(["시청", "판암"]);
  expect([...round.questions].sort()).toEqual(["시청", "판암"]);
  const done = run({ ...round, bestStreak: 10 }, { type: "end", by: "stopped" });
  expect(earnedBadges(done, tally(done))).toEqual([]);
});

test("끝난 판에는 아무 일도 일어나지 않는다", () => {
  const done = run(recall(), { type: "end", by: "stopped" });
  expect(playRound(done, { type: "solve", station: "시청" })).toBe(done);
  expect(playRound(done, { type: "end", by: "time" }).ending).toBe("stopped");
});

test("채점: 고른 노선에 있는 역만 정답이고, 이미 나온 역은 따로 알린다", () => {
  const round = startRound({ mode: "recall", region: "seoul", lines: ["2호선", "4호선"] });
  const none = new Set<string>();
  expect(judge(round, "신촌", "2호선", none)).toMatchObject({
    kind: "right",
    station: { id: "신촌_2호선" },
  });
  expect(judge(round, "사당", "2호선", new Set(["사당"])).kind).toBe("known");
  expect(judge(round, "사당", null, none).kind).toBe("wrong");
  // 켜지 않은 노선
  expect(judge(round, "종각", "1호선", none).kind).toBe("wrong");
});

test("채점: 위치 맞히기는 묻는 역의 이름과 별칭만 받는다", () => {
  const round: Round = {
    ...startRound({ mode: "locate", region: "seoul", lines: ["4호선"] }),
    questions: ["이수"],
  };
  const none = new Set<string>();
  expect(judge(round, "총신대입구", null, none).kind).toBe("right");
  expect(judge(round, " 이수 ", null, none).kind).toBe("right");
  expect(judge(round, "사당", null, none).kind).toBe("wrong");
});

test("땅따먹기는 아무도 못 맞힌 역을, 대결은 내가 못 맞힌 역을 센다", () => {
  const claims = [
    { station: "시청", player: "me" },
    { station: "판암", player: "you" },
  ];
  const territory = startRound({ mode: "territory", ...daejeon });
  const shared = tally(territory, { all: claims, me: "me" });
  expect(shared).toMatchObject({ score: 1, outOf: 22, solvedByLine: { "1호선": 1 } });
  expect(shared.missed).toHaveLength(20);
  const versus = startRound({ mode: "versus", ...daejeon });
  expect(tally(versus, { all: claims.slice(0, 1), me: "me" }).missed).toHaveLength(21);
});

test("못 맞힌 역은 노선을 따라가는 순서로, 지나는 노선마다 나온다", () => {
  const setup = { mode: "recall", region: "seoul", lines: ["2호선", "신분당선"] } as const;
  expect(missedByLine(setup, ["역삼", "강남", "신도림", "도림천", "시청"])).toEqual({
    "2호선": ["시청", "역삼", "강남", "신도림", "도림천"],
    신분당선: ["강남"],
  });
});

test("위치 맞히기의 결과에는 물어본 노선만, 물어본 역 수로 나온다", () => {
  const round: Round = {
    ...startRound({ mode: "locate", region: "busan", lines: ["1호선", "2호선", "4호선"] }),
    solved: ["서면"],
    skipped: ["해운대"],
  };
  expect(resultLines(round).map((l) => [l.id, l.stationCount])).toEqual([
    ["1호선", 1],
    ["2호선", 2],
  ]);
});

test("배지는 노선을 다 맞힌 순간에, 승리 배지는 끝난 뒤에 준다", () => {
  const done = all.reduce((r, station) => playRound(r, { type: "solve", station }), recall());
  expect(earnedBadges(done, tally(done))).toHaveLength(1);

  const claims = { all: [{ station: "시청", player: "me" }], me: "me" };
  const players = [
    { score: 1, isMe: true },
    { score: 0, isMe: false },
  ];
  const versus = startRound({ mode: "versus", ...daejeon });
  expect(earnedBadges(versus, tally(versus, claims), players)).toEqual([]);
  const over = run(versus, { type: "end", by: "time" });
  expect(earnedBadges(over, tally(over, claims), players)).toEqual(["win:versus"]);
});

test("끝난 판을 기록으로 옮긴다. 등수는 여럿이 했을 때만 남는다", () => {
  const round = run(recall(), { type: "solve", station: "시청" }, { type: "end", by: "stopped" });
  const rest = { id: "a", at: 61_000, startedAt: 1_000, minutes: 3, before: 5 };
  const solo = toPlay(round, tally(round), rest);
  expect(solo).toMatchObject({ mode: "recall", score: 1, total: 22, seconds: 60, before: 5 });
  expect(solo.missed).toHaveLength(21);
  expect(solo).not.toHaveProperty("rank");
  const players = [
    { score: 1, isMe: true },
    { score: 1, isMe: false },
    { score: 4, isMe: false },
  ];
  expect(toPlay(round, tally(round), { ...rest, players })).toMatchObject({
    rank: 2,
    tied: true,
    players: 3,
  });
});
