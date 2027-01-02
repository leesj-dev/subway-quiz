import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

import {
  countStations,
  findStation,
  linesToMask,
  maskToLines,
  REGION_IDS,
  REGIONS,
  stationName,
  stationsOn,
} from "./regions";

describe.each(REGION_IDS)("%s", (id) => {
  const region = REGIONS[id];
  const svg = new DOMParser().parseFromString(
    readFileSync(`public${region.mapUrl}`, "utf8"),
    "image/svg+xml",
  );

  test("모든 역을 지나는 노선마다 이름 그대로 쳐서 맞힐 수 있다", () => {
    const failed: string[] = [];
    for (const station of region.stations.values()) {
      for (const line of station.lines) {
        if (findStation(region, station.name, line) !== station) {
          failed.push(`${station.id}(${line})`);
        }
      }
    }
    expect(failed).toEqual([]);
  });

  test("노선도에 모든 역의 이름과 자리가 하나씩 있다", () => {
    const sorted = (ids: (string | null)[]) => ids.map(String).sort((a, b) => (a < b ? -1 : 1));
    const ids = sorted([...region.stations.keys()]);
    const drawn = (selector: string, attribute: string) =>
      sorted([...svg.querySelectorAll(selector)].map((el) => el.getAttribute(attribute)));
    expect(drawn(".station", "id")).toEqual(ids);
    expect(drawn(".mark, .transfer", "data-station")).toEqual(ids);
  });

  test("노선 번호로 만든 마스크를 되돌리면 같은 노선이 나온다", () => {
    const all = region.lines.map((line) => line.id);
    expect(maskToLines(region, linesToMask(region, all))).toEqual(all);
    for (const line of all) expect(maskToLines(region, linesToMask(region, [line]))).toEqual([line]);
  });
});

/*
 * 최고기록의 키에 남아 있는 번호다. 여기가 실패하면 이미 저장된 기록이 다른 노선의 것으로 읽힌다.
 * 노선을 더할 때는 아래에 새 번호를 더하고, 있던 번호는 고치지 않는다.
 */
test("저장된 기록이 가리키는 노선 번호는 바뀌지 않는다", () => {
  for (const region of REGION_IDS) {
    const numbers = REGIONS[region].lines.map(({ bit }) => bit).sort((a, b) => a - b);
    expect(numbers).toEqual(numbers.map((_, index) => index));
  }
  const bits = (id: (typeof REGION_IDS)[number]) =>
    REGIONS[id].lines.toSorted((a, b) => a.bit - b.bit).map((line) => line.id);
  expect(bits("seoul").join(" ")).toBe(
    "1호선 2호선 3호선 4호선 5호선 6호선 7호선 8호선 9호선 경강선 경의·중앙선 경춘선 공항철도 " +
      "김포골드라인 서해선 수인·분당선 신림선 신분당선 에버라인 우이신설선 의정부경전철 인천1호선 " +
      "인천2호선 GTX-A",
  );
  expect(bits("busan").join(" ")).toBe("1호선 2호선 3호선 4호선 부산김해경전철 동해선 양산선");
  expect(bits("daegu").join(" ")).toBe("1호선 2호선 3호선 대경선");
  expect(bits("gwangju")).toEqual(["1호선"]);
  expect(bits("daejeon")).toEqual(["1호선"]);
  expect(linesToMask(REGIONS.seoul, ["1호선", "GTX-A"])).toBe(1 + 2 ** 23);
});

test("가운뎃점은 빼거나 온점으로 쳐도 된다", () => {
  for (const input of ["경성대·부경대", "경성대부경대", "경성대.부경대", " 경성대 부경대 "]) {
    expect(findStation(REGIONS.busan, input, "2호선")?.id).toBe("경성대·부경대");
  }
});

test("다르게 부르는 이름도 맞힌 것으로 친다", () => {
  for (const input of ["이수", "총신대입구"]) {
    expect(findStation(REGIONS.seoul, input, "4호선")?.id).toBe("이수");
  }
  expect(findStation(REGIONS.daejeon, "대전", "1호선")?.id).toBe("대전역");
  expect(findStation(REGIONS.gwangju, "증심사입구", "1호선")?.id).toBe("학동·증심사입구");
});

test("이름이 같은 역은 고른 노선의 역으로 찾는다", () => {
  expect(findStation(REGIONS.busan, "동래", "동해선")?.id).toBe("동래_동해선");
  expect(findStation(REGIONS.busan, "동래", "4호선")?.id).toBe("동래");
});

test("다른 노선의 역, 없는 역, 빈칸은 오답이다", () => {
  expect(findStation(REGIONS.seoul, "강남", "1호선")).toBeNull();
  expect(findStation(REGIONS.seoul, "없는역", "2호선")).toBeNull();
  expect(findStation(REGIONS.seoul, "   ", "2호선")).toBeNull();
});

test("환승역은 한 번만 세고, 켠 노선이 없으면 역도 없다", () => {
  const { lines } = REGIONS.daegu;
  const sum = lines.reduce((n, line) => n + line.stationCount, 0);
  const all = countStations(
    REGIONS.daegu,
    lines.map((line) => line.id),
  );
  expect(all).toBe(97);
  expect(sum).toBeGreaterThan(all);
  expect(linesToMask(REGIONS.seoul, [])).toBe(0);
  expect(stationsOn(REGIONS.seoul, [])).toEqual([]);
});

test("기록에 남은 역은 이름으로 보여 주고, 이름이 같은 역은 노선을 붙인다", () => {
  expect(stationName(REGIONS.seoul, "양평_5호선")).toBe("양평(5호선)");
  expect(stationName(REGIONS.seoul, "이수")).toBe("총신대입구(이수)");
  expect(stationName(REGIONS.busan, "동래")).toBe("동래");
  expect(stationName(REGIONS.busan, "좌천")).toBe("좌천(1호선)");
  // 지금은 없는 역
  expect(stationName(REGIONS.seoul, "옛역_1호선")).toBe("옛역(1호선)");
});
