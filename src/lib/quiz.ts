import type { LineMeta } from "@/lib/data/generated";
import { resolveStationIds, type Region } from "@/lib/regions";

/** 위치 맞히기에서 묻는 역 하나. */
export type Question = { id: string; name: string; lines: string[] };

/** 순서를 섞은 새 배열. */
export function shuffle<T>(items: readonly T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** 묻는 역의 이름이 맞는지. 별칭과 가운뎃점 생략은 다른 방식과 똑같이 받아 준다. */
export function isAnswer(region: Region, raw: string, question: Question) {
  return question.lines.some((line) => resolveStationIds(region, raw, line).includes(question.id));
}

/** 결과 화면에 쓸 노선 목록. 물어본 역만 세고, 한 번도 묻지 않은 노선은 뺀다. */
export function askedLines(lines: readonly LineMeta[], asked: readonly { lines: string[] }[]) {
  return lines
    .map((line) => ({
      ...line,
      stationCount: asked.filter((q) => q.lines.includes(line.id)).length,
    }))
    .filter((line) => line.stationCount > 0);
}
