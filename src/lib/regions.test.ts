import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import { countStations, linesToMask, REGION_IDS, REGIONS, resolveStationIds } from "./regions";

/** 노선도에 있는 역 id → 그 역이 속한 노선들. 게임이 정답을 찾는 것과 같은 자료다. */
function stationsOf(mapUrl: string) {
  const svg = new DOMParser().parseFromString(
    readFileSync(`public${mapUrl}`, "utf8"),
    "image/svg+xml",
  );
  return new Map(
    [...svg.querySelectorAll(".station")].map((el) => [
      el.id,
      [...el.classList].filter((name) => name !== "station"),
    ]),
  );
}

const maps = new Map(REGION_IDS.map((id) => [id, stationsOf(REGIONS[id].mapUrl)]));

/** 게임과 같은 순서로 찾는다. 못 찾으면 오답. */
function find(region: (typeof REGION_IDS)[number], input: string, line: string) {
  return (
    resolveStationIds(REGIONS[region], input, line).find((id) =>
      maps.get(region)!.get(id)?.includes(line),
    ) ?? null
  );
}

describe.each(REGION_IDS)("%s", (id) => {
  const region = REGIONS[id];

  test("모든 역을 이름 그대로 쳐서 맞힐 수 있다", () => {
    const failed: string[] = [];
    for (const [station, lines] of maps.get(id)!) {
      for (const line of lines) {
        // 이름이 같은 다른 역은 id가 `역명_호선`이다. 치는 것은 역명뿐이다.
        if (find(id, station.split("_")[0], line) !== station) failed.push(`${station}(${line})`);
      }
    }
    expect(failed).toEqual([]);
  });

  test("노선별 역 수와 전체 역 수가 노선도와 같다", () => {
    const stations = [...maps.get(id)!.values()];
    for (const line of region.lines) {
      expect([line.id, line.stationCount]).toEqual([
        line.id,
        stations.filter((lines) => lines.includes(line.id)).length,
      ]);
      expect(countStations(region, [line.id])).toBe(line.stationCount);
    }
    expect(
      countStations(
        region,
        region.lines.map((l) => l.id),
      ),
    ).toBe(stations.length);
  });
});

test("가운뎃점은 빼거나 온점으로 쳐도 된다", () => {
  for (const input of ["경성대·부경대", "경성대부경대", "경성대.부경대", " 경성대 부경대 "]) {
    expect(find("busan", input, "2호선")).toBe("경성대·부경대");
  }
});

test("다르게 부르는 이름도 맞힌 것으로 친다", () => {
  expect(find("seoul", "총신대입구", "4호선")).toBe(find("seoul", "이수", "4호선"));
  expect(find("daejeon", "대전", "1호선")).toBe("대전역");
});

test("다른 노선의 역, 없는 역, 빈칸은 오답이다", () => {
  expect(find("seoul", "강남", "1호선")).toBeNull();
  expect(find("seoul", "없는역", "2호선")).toBeNull();
  expect(resolveStationIds(REGIONS.seoul, "   ", "2호선")).toEqual([]);
});

test("켠 노선이 없으면 역도 없다", () => {
  expect(linesToMask(REGIONS.seoul, [])).toBe(0);
  expect(countStations(REGIONS.seoul, [])).toBe(0);
});
