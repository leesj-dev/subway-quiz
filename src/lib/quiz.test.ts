import { expect, test } from "vitest";

import { defaultSettings } from "@/lib/game";
import { askedLines, isAnswer, shuffle } from "@/lib/quiz";
import { REGIONS } from "@/lib/regions";
import { readHighScore, writeHighScore } from "@/lib/storage";

test("섞어도 빠지거나 겹치는 역이 없다", () => {
  const items = Array.from({ length: 50 }, (_, i) => i);
  const mixed = shuffle(items);
  expect(mixed).not.toBe(items);
  expect([...mixed].sort((a, b) => a - b)).toEqual(items);
});

test("같은 이름의 역이 둘이어도 묻는 역의 이름이면 정답이다", () => {
  const sinchon = { id: "신촌_2호선", name: "신촌", lines: ["2호선"] };
  expect(isAnswer(REGIONS.seoul, "신촌", sinchon)).toBe(true);
  expect(isAnswer(REGIONS.seoul, "이대", sinchon)).toBe(false);
});

test("별칭도 정답으로 받는다", () => {
  const isu = { id: "이수", name: "총신대입구(이수)", lines: ["4호선", "7호선"] };
  expect(isAnswer(REGIONS.seoul, "총신대입구", isu)).toBe(true);
  expect(isAnswer(REGIONS.seoul, " 이수 ", isu)).toBe(true);
});

test("결과에는 물어본 노선만, 물어본 역 수로 나온다", () => {
  const asked = [{ lines: ["1호선", "2호선"] }, { lines: ["2호선"] }];
  expect(
    askedLines(REGIONS.busan.lines, asked).map((l) => [l.id, l.stationCount]),
  ).toEqual([
    ["1호선", 1],
    ["2호선", 2],
  ]);
});

test("방식이 다르면 최고 기록도 따로 남는다", () => {
  localStorage.clear();
  const settings = defaultSettings("daejeon");
  writeHighScore(settings, 20);
  writeHighScore(settings, 7, "locate");
  expect(readHighScore(settings)).toBe(20);
  expect(readHighScore(settings, "locate")).toBe(7);
});
