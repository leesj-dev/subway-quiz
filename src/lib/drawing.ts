import { REGIONS, type RegionId } from "@/lib/regions";

const drawings = new Map<RegionId, Promise<Document>>();

/** 노선도 SVG를 한 번만 받아 문서로 읽는다. 처음 화면 배경과 설정 화면 미리보기가 함께 쓴다. */
export function loadDrawing(id: RegionId) {
  let drawing = drawings.get(id);
  if (!drawing) {
    drawing = fetch(REGIONS[id].mapUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`노선도를 불러오지 못했습니다 (${res.status})`);
        return res.text();
      })
      .then((text) => new DOMParser().parseFromString(text, "image/svg+xml"));
    drawing.catch(() => drawings.delete(id));
    drawings.set(id, drawing);
  }
  return drawing;
}

/** 요소에 붙은 호선 이름들. 첫 class는 종류(line, fill, station)라 뺀다. */
export const lineOf = (el: Element) =>
  (el.getAttribute("class") ?? "").split(" ").slice(1);
