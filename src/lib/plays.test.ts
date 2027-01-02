import { beforeEach, expect, test, vi } from "vitest";

import { defaultSettings } from "@/lib/game";
import { readHighScore, writeHighScore } from "@/lib/storage";

import {
  addPlay,
  bestSoFar,
  mergePlays,
  oftenMissed,
  outcome,
  PLAYS_KEPT,
  readPlays,
  removePlay,
  setupKey,
  summarize,
  tracksOf,
  unsentPlays,
  type Play,
} from "./plays";
import { REGIONS } from "./regions";

const play = (id: string, over: Partial<Play> = {}): Play => ({
  id,
  at: Number(id) || 1,
  mode: "recall",
  region: "daejeon",
  lines: ["1호선"],
  minutes: 3,
  seconds: 90,
  score: 5,
  total: 22,
  before: 0,
  missed: [],
  ...over,
});

beforeEach(() => localStorage.clear());

test("같은 판은 한 번만 남기고, 시각 순서로 돌려준다", () => {
  addPlay(play("2"));
  addPlay(play("1"));
  addPlay(play("2", { score: 9 }));
  expect(readPlays().map(({ id, score }) => [id, score])).toEqual([
    ["1", 5],
    ["2", 5],
  ]);
});

test("올린 판은 그 계정에 다시 올리지 않고, 올리는 사이에 끝난 판은 남는다", () => {
  addPlay(play("1"));
  const sent = unsentPlays("me", 10);
  addPlay(play("3"));
  mergePlays("me", sent, [play("2")]);
  expect(readPlays().map(({ id }) => id)).toEqual(["1", "2", "3"]);
  expect(unsentPlays("me", 10).map(({ id }) => id)).toEqual(["3"]);
  expect(unsentPlays("you", 10)).toHaveLength(3);
  expect(unsentPlays("you", 10)[0]).not.toHaveProperty("owner");
});

test("지운 판은 다시 끝나거나 서버에서 받아도 돌아오지 않고, 지웠다는 것을 올린다", () => {
  addPlay(play("1"));
  addPlay(play("2"));
  mergePlays("me", unsentPlays("me", 10), []);
  removePlay("1");
  addPlay(play("1"));
  expect(readPlays().map(({ id }) => id)).toEqual(["2"]);
  const sent = unsentPlays("me", 10);
  expect(sent).toEqual([{ id: "1", at: 1, deleted: true }]);
  mergePlays("me", sent, [play("1")]);
  expect(readPlays().map(({ id }) => id)).toEqual(["2"]);
  expect(unsentPlays("me", 10)).toEqual([]);
});

test("올리는 사이에 지운 판은 다음에 지웠다고 올리고, 다른 기기에서 지운 판은 여기서도 지운다", () => {
  addPlay(play("1"));
  addPlay(play("2"));
  const sent = unsentPlays("me", 10);
  removePlay("1");
  mergePlays("me", sent, [{ id: "2", at: 2, deleted: true }]);
  expect(readPlays()).toEqual([]);
  expect(unsentPlays("me", 10)).toEqual([{ id: "1", at: 1, deleted: true }]);
});

test("최근 것만 정해진 수만큼 둔다", () => {
  const many = Array.from({ length: PLAYS_KEPT + 5 }, (_, i) => play(String(i + 1)));
  mergePlays("me", [], many);
  expect(readPlays()).toHaveLength(PLAYS_KEPT);
  expect(readPlays()[0].id).toBe("6");
});

test("저장 공간이 모자라면 오래된 판의 못 맞힌 역부터 비운다", () => {
  for (const id of ["1", "2", "3", "4"]) addPlay(play(id, { missed: ["판암"] }));
  const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new Error("full");
  });
  addPlay(play("5", { missed: ["판암"] }));
  spy.mockRestore();
  expect(readPlays().map(({ missed }) => missed.length)).toEqual([0, 0, 1, 1, 1]);
});

test("구성이 같은 판끼리 묶고, 판 기록이 없는 예전 최고기록도 보여 준다", () => {
  const lines = REGIONS.busan.lines.map(({ id }) => id);
  const old = setupKey({ region: "busan", lines, minutes: 20 }, "locate");
  const tracks = tracksOf([play("1"), play("2", { mode: "versus" }), play("3", { score: 8 })], {
    [old]: 40,
    "daejeon:1:3": 12,
    "nowhere:1:3": 4,
  });
  expect(tracks.map(({ mode, region, best, plays }) => [mode, region, best, plays.length])).toEqual(
    [
      ["recall", "daejeon", 12, 2],
      ["versus", "daejeon", 5, 1],
      ["locate", "busan", 40, 0],
    ],
  );
  expect(tracks[2].lines).toEqual(lines);
});

test("기록을 깬 판을 알아본다. 처음 남긴 판이라도 예전 기록보다 낮으면 신기록이 아니다", () => {
  const scores = [play("1", { before: 7 }), play("2", { score: 9 }), play("3", { score: 9 })];
  expect(bestSoFar(scores)).toEqual([
    { best: 7, record: false },
    { best: 9, record: true },
    { best: 9, record: false },
  ]);
});

test("요약과 승패를 센다", () => {
  const plays = [
    play("1"),
    play("2", { rank: 1, tied: false, players: 2 }),
    play("3", { rank: 1, tied: true, players: 2 }),
    play("4", { rank: 2, tied: false, players: 3 }),
  ];
  expect(plays.map(outcome)).toEqual([null, "win", "draw", "loss"]);
  expect(summarize(plays)).toEqual({
    games: 4,
    solved: 20,
    seconds: 360,
    win: 1,
    draw: 1,
    loss: 1,
  });
});

test("두 번 이상 못 맞힌 역을 지역별로 많은 것부터 센다", () => {
  const plays = [
    play("1", { missed: ["판암", "대동"] }),
    play("2", { missed: ["대동", "신흥"] }),
    play("3", { missed: ["대동", "신흥"] }),
    play("4", { region: "busan", missed: ["대동", "판암"] }),
  ];
  expect(oftenMissed(plays, "daejeon").map(({ station, count }) => [station, count])).toEqual([
    ["대동", 3],
    ["신흥", 2],
  ]);
});

test("방식이 다르면 최고기록도 따로 남는다", () => {
  localStorage.clear();
  const settings = defaultSettings("daejeon");
  writeHighScore(settings, 20);
  writeHighScore(settings, 7, "locate");
  expect(readHighScore(settings)).toBe(20);
  expect(readHighScore(settings, "locate")).toBe(7);
});
