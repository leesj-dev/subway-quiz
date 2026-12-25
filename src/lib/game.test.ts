import { expect, test } from "vitest";

import { defaultSettings, stepMinutes, suggestMinutes, withLines, withSoloMode } from "@/lib/game";
import { countStations, REGION_IDS, REGIONS } from "@/lib/regions";

test("역이 적을수록 역마다 주는 시간이 넉넉하다", () => {
  const perStation = (lines: string[]) =>
    suggestMinutes("seoul", lines) / countStations(REGIONS.seoul, lines);
  const all = REGIONS.seoul.lines.map((l) => l.id);
  expect(perStation(["신림선"])).toBeGreaterThan(perStation(["2호선"]));
  expect(perStation(["2호선"])).toBeGreaterThan(perStation(all));
});

test("노선을 바꾸면 제한시간이 따라가고, 직접 고친 값은 남는다", () => {
  const start = defaultSettings("seoul");
  const none = withLines(start, []);
  const one = withLines(none, ["신림선"]);
  expect(one.minutes).toBe(suggestMinutes("seoul", ["신림선"]));
  expect(one.minutes).toBeLessThan(start.minutes);
  expect(withLines({ ...one, minutes: 12 }, ["2호선"]).minutes).toBe(12);
});

test("위치 맞히기는 노선을 바꿔도 5분을 넘기지 않고, 되돌리면 역 수에 맞춘다", () => {
  const start = defaultSettings("seoul");
  const all = withSoloMode(start, "locate");
  expect(all.minutes).toBe(5);
  const one = withLines(all, ["GTX-A"], "locate");
  expect(one.minutes).toBeLessThan(5);
  expect(withLines(one, start.lines, "locate").minutes).toBe(5);
  expect(withSoloMode(all, "recall").minutes).toBe(start.minutes);
});

test("+/-는 자주 쓰는 값 사이를 오가고 지역의 상한을 넘지 않는다", () => {
  expect(stepMinutes("seoul", 30, 1)).toBe(40);
  expect(stepMinutes("seoul", 33, -1)).toBe(30);
  expect(stepMinutes("seoul", 1, -1)).toBe(1);
  for (const id of REGION_IDS) {
    const { maxMinutes } = REGIONS[id];
    expect(stepMinutes(id, maxMinutes, 1)).toBe(maxMinutes);
  }
});
