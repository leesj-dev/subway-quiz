import type { Region } from "@/lib/regions";

const FULL = "1";
/** 게임에서 빠진 호선. 지도에 남겨두되 확실히 뒤로 물린다. */
const EXCLUDED_OPACITY = "0.07";
const GIVE_UP_FILL = "#dc2626";

/** 맞힌 역 이름이 떠오를 때의 글자 크기와, 역 자리에 번지는 고리의 반지름(화면 px). */
const POP_FONT = { wide: 28, narrow: 23 };
const POP_RING = 22;
/** 커진 이름을 원래 자리보다 역에서 얼마나 더 띄울지. */
const POP_GAP = 9;
const POP_MS = 1250;

/**
 * 노선도 문서 안에 넣는 스타일. 페이지의 CSS는 <object> 안까지 닿지 않는다.
 * 흰 바탕을 걷어 내 화면 바탕색이 그대로 비치게 하고, 글자와 눈금만 테마에 맞춘다.
 * 색을 직접 칠한 역명(땅따먹기, 못 맞힌 역)은 fill 속성이 있으므로 건드리지 않는다.
 */
const THEME_CSS = `
  svg { --paper: oklch(0.983 0.002 255); --ink: oklch(0.205 0.012 262); }
  svg.dark { --paper: oklch(0.161 0.009 265); --ink: oklch(0.961 0.003 258); }
  rect.white { fill: none; }
  .station:not([fill]) { fill: var(--ink); }
  svg.dark .mark { fill: var(--paper); }
  .pop { pointer-events: none; }
  .pop text { stroke: var(--paper); stroke-width: 3.2px; stroke-linejoin: round; paint-order: stroke; }
  .pop circle { fill: none; stroke: var(--ink); }
`;

export type MapEngineHandle = Awaited<ReturnType<typeof createMapEngine>>;

export type StationHit = {
  /** SVG 안의 실제 element id. `역명_호선` 형태일 수 있다. */
  id: string;
  /** 그 역이 지나는 모든 호선. 환승역이면 여러 개. */
  lines: string[];
};

/**
 * 슬라이더 값(0~100)을 비선택 호선의 투명도로. 낮은 쪽 해상도를 넓게 쓰려고 비선형.
 * 기존 버전과 같은 곡선을 유지했다.
 */
export function sliderToOpacity(sliderValue: number) {
  return Math.min(1, sliderValue ** 1.5 / 1000);
}

type Point = { x: number; y: number };

type Box = Point & { width: number; height: number };

const centerOf = (b: Box): Point => ({
  x: b.x + b.width / 2,
  y: b.y + b.height / 2,
});

/** 상자 가장자리에서 점까지의 거리. 점이 상자 안이면 0. */
const distanceTo = (b: Box, p: Point) =>
  Math.hypot(
    Math.max(b.x - p.x, 0, p.x - (b.x + b.width)),
    Math.max(b.y - p.y, 0, p.y - (b.y + b.height)),
  );

function isRevealed(el: Element) {
  return el.getAttribute("visibility") === "visible";
}

/**
 * 노선도 SVG를 조작하는 얇은 레이어. React를 모르고, DOM만 안다.
 *
 * 모든 지역의 노선도가 같은 class 규약을 쓴다:
 * `.line <호선>` / `.mark` / `.transfer` / `.fill <호선>` / `.station <호선...>`
 */
export async function createMapEngine(
  svg: SVGSVGElement,
  region: Region,
  enabledLines: readonly string[],
) {
  // svg-pan-zoom은 불러오는 순간 window를 만진다. 서버 렌더에 걸리지 않게 여기서 가져온다.
  const { default: svgPanZoom } = await import("svg-pan-zoom");

  const doc = svg.ownerDocument;
  const view = doc.defaultView ?? window;

  svg.setAttribute("width", "100%");
  svg.setAttribute("height", "100%");
  svg.style.maxWidth = "100%";

  const themeStyle = doc.createElementNS("http://www.w3.org/2000/svg", "style");
  themeStyle.textContent = THEME_CSS;
  svg.appendChild(themeStyle);

  /*
    <object> 안쪽 문서는 바깥 레이아웃보다 한 박자 늦게 자리를 잡는다.
    크기가 0인 상태로 svg-pan-zoom을 만들면 변환 행렬이 통째로 0이 되는데,
    fit()·reset()은 전부 '현재 행렬에 곱하는' 방식이라 0에서는 무엇을 곱해도 0이다.
    나중에 되돌릴 방법이 없으므로, 적당히 타협하지 않고 크기가 잡힐 때까지 기다린다.

    탭이 백그라운드에 있으면 레이아웃 자체가 일어나지 않아 영영 안 잡힐 수 있다.
    그래도 문제되지 않는다 — 보이지 않는 노선도로는 어차피 게임을 할 수 없고,
    돌아오는 순간 크기가 잡히면서 시작된다.
  */
  await new Promise<void>((resolve) => {
    const sized = () => svg.getBoundingClientRect().width > 0;
    if (sized()) return resolve();

    const finish = () => {
      observer.disconnect();
      view.clearInterval(poll);
      doc.removeEventListener("visibilitychange", check);
      resolve();
    };
    const check = () => {
      if (sized()) finish();
    };

    const observer = new view.ResizeObserver(check);
    observer.observe(svg);
    // ResizeObserver가 놓치는 경우(문서 간 경계 등)를 위한 보조 확인.
    const poll = view.setInterval(check, 250);
    doc.addEventListener("visibilitychange", check);
  });

  const enabled = new Set(enabledLines);

  const stations = Array.from(
    doc.getElementsByClassName("station"),
  ) as SVGElement[];
  const marks = Array.from(doc.getElementsByClassName("mark")) as SVGElement[];
  const transfers = Array.from(
    doc.getElementsByClassName("transfer"),
  ) as SVGElement[];

  // 눈금은 숨길 수 있고, 숨긴 뒤에는 자리를 잴 수 없다. 처음에 한 번 재 둔다.
  const markSpots = marks.map((m) => centerOf((m as SVGGraphicsElement).getBBox()));

  const linesOf = (el: Element) =>
    Array.from(el.classList).filter((c) => c !== "station");

  /** 켠 호선이 하나도 안 지나는 역 = 이번 판에서 출제되지 않는 역. */
  const inPlay = new Map<string, boolean>();
  for (const el of stations) {
    inPlay.set(el.id, linesOf(el).some((l) => enabled.has(l)));
  }

  /**
   * 호선별 "투명도를 건드릴 최상위 요소"들.
   *
   * 같은 class가 조상과 자손에 동시에 붙어 있으면(노선 동그라미는 그룹과 색 조각에 다 붙어 있다)
   * 양쪽에 opacity를 주는 순간 값이 곱해져 슬라이더 값과 실제 농도가 어긋난다.
   * 그래서 조상이 이미 목록에 있는 요소는 뺀다.
   *
   * 역명 텍스트는 여기서 제외한다 — 한 번 맞힌 답은 어느 호선을 보고 있든 또렷해야 한다.
   */
  const lineRoots = new Map<string, SVGElement[]>();
  for (const { id } of region.lines) {
    const all = (Array.from(doc.getElementsByClassName(id)) as SVGElement[])
      .filter((el) => !el.classList.contains("station"));
    const set = new Set<Element>(all);
    lineRoots.set(
      id,
      all.filter((el) => {
        for (let p = el.parentElement; p; p = p.parentElement) {
          if (set.has(p)) return false;
        }
        return true;
      }),
    );
  }

  const excludedLines = region.lines
    .map((l) => l.id)
    .filter((id) => !enabled.has(id));

  let selected: string | null = null;
  let dimOpacity = sliderToOpacity(30);
  let showTransferColors = true;
  let zoomOnSelect = true;

  const setOpacity = (els: readonly SVGElement[], value: string) => {
    for (const el of els) el.style.opacity = value;
  };

  const opacityFor = (lineId: string) =>
    !enabled.has(lineId)
      ? EXCLUDED_OPACITY
      : selected === null || selected === lineId
        ? FULL
        : String(dimOpacity);

  /**
   * 환승역 심볼은 조각마다 호선이 달라서 따로 계산한다.
   * - 선택한 호선이 지나는 환승역이면 심볼 전체를 살린다.
   * - '환승역에 다른 노선 색 표시'가 꺼져 있으면 그 안의 다른 호선 조각만 다시 죽인다.
   */
  const applyTransfers = () => {
    for (const station of transfers) {
      const children = Array.from(station.children) as SVGElement[];
      const onSelected =
        selected !== null && station.getElementsByClassName(selected).length > 0;
      setOpacity(
        children,
        selected === null || onSelected ? FULL : String(dimOpacity),
      );

      if (selected !== null && onSelected && !showTransferColors) {
        setOpacity(
          children.filter(
            (c) => c.classList.contains("fill") && !c.classList.contains(selected!),
          ),
          String(dimOpacity),
        );
      }

      // 빠진 호선 조각은 선택과 무관하게 계속 뒤에 있어야 한다.
      for (const line of excludedLines) {
        setOpacity(
          children.filter((c) => c.classList.contains(line)),
          EXCLUDED_OPACITY,
        );
      }
    }
  };

  const applyLines = () => {
    for (const { id } of region.lines) {
      setOpacity(lineRoots.get(id) ?? [], opacityFor(id));
    }
    applyTransfers();
  };

  // ── pan & zoom ──────────────────────────────────────────────────────────
  let pz: SvgPanZoom.Instance | null = null;

  /** 노선도가 화면 밖으로 완전히 빠져나가지 않게 패닝 범위를 묶는다. */
  const clampPan = (_old: SvgPanZoom.Point, next: SvgPanZoom.Point) => {
    if (!pz) return next;
    const sizes = pz.getSizes();
    const gutterX = sizes.width / 4;
    const gutterY = sizes.height / 4;
    const left = gutterX - (sizes.viewBox.x + sizes.viewBox.width) * sizes.realZoom;
    const right = sizes.width - gutterX - sizes.viewBox.x * sizes.realZoom;
    const top = gutterY - (sizes.viewBox.y + sizes.viewBox.height) * sizes.realZoom;
    const bottom = sizes.height - gutterY - sizes.viewBox.y * sizes.realZoom;
    return {
      x:
        left < 0
          ? Math.max(left, Math.min(right, next.x))
          : Math.min(left, Math.max(right, next.x)),
      y:
        top < 0
          ? Math.max(top, Math.min(bottom, next.y))
          : Math.min(top, Math.max(bottom, next.y)),
    };
  };

  // svg-pan-zoom은 초기화하면서 viewBox 속성을 떼어내 변환 행렬로 옮긴다.
  // 다시 만들 때 같은 기준을 쓰려면 원본을 들고 있어야 한다.
  const authoredViewBox = svg.getAttribute("viewBox");

  const startPanZoom = () => {
    if (authoredViewBox) svg.setAttribute("viewBox", authoredViewBox);
    return svgPanZoom(svg, {
      panEnabled: true,
      zoomEnabled: true,
      dblClickZoomEnabled: false,
      mouseWheelZoomEnabled: true,
      controlIconsEnabled: false,
      fit: true,
      center: true,
      minZoom: 1,
      maxZoom: 8,
      zoomScaleSensitivity: 0.25,
      beforePan: clampPan,
    });
  };

  /** 지금 보이는 자리를 누가 정했나. auto: 고른 호선에 맞춤, home: 전체 보기, user: 직접 옮김. */
  let framing: "auto" | "home" | "user" = "auto";

  let panZoom = startPanZoom();
  pz = panZoom;

  const refit = () => {
    /*
      크기가 0인 상태로 초기화되면(백그라운드 탭에서 시작하면 그렇게 된다)
      변환 행렬이 통째로 0이 된다. fit()·reset()은 전부 '현재 행렬에 곱하는' 방식이라
      0에서는 무엇을 곱해도 0이다 — 되살릴 길이 없으니 인스턴스를 새로 만든다.
      새로 만들 때는 행렬을 절대값으로 세팅하므로 정상 복구된다.
    */
    if (!Number.isFinite(panZoom.getSizes().realZoom) || !panZoom.getSizes().realZoom) {
      try {
        panZoom.destroy();
      } catch {
        /* 이미 망가진 인스턴스라 정리 중 실패해도 무시한다 */
      }
      panZoom = startPanZoom();
      pz = panZoom;
      if (selected && zoomOnSelect) focusLine(selected);
      return;
    }

    // 사용자가 직접 옮기거나 확대해 둔 상태라면 건드리지 않는다. 모바일에서 주소창이
    // 접혔다 펴질 때마다 보던 자리를 되돌려 놓으면 게임을 할 수가 없다.
    // 손대지 않았다면 다시 맞춘다 — 키보드가 올라와 지도가 낮아져도 고른 호선이 다 보여야 한다.
    panZoom.resize();
    if (framing === "user") return;
    panZoom.fit();
    panZoom.center();
    if (framing === "auto" && selected && zoomOnSelect) focusLine(selected);
  };

  const onUserMove = (e: Event) => {
    // 버튼을 누르지 않은 채 커서만 지나간 것은 옮긴 게 아니다.
    if (e instanceof view.MouseEvent && e.type === "mousemove" && !e.buttons) return;
    framing = "user";
  };
  for (const type of ["mousemove", "wheel", "touchmove"]) {
    doc.addEventListener(type, onUserMove, { passive: true });
  }

  // svg-pan-zoom은 한 손가락 패닝과 더블탭까지만 처리한다. 두 손가락 확대는 직접 붙인다.
  svg.style.touchAction = "none";

  const spread = (touches: TouchList) =>
    Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY,
    );

  /** 화면 좌표 → svg 뷰포트 좌표. 확대 중심을 손가락 사이에 두려면 필요하다. */
  const toSvgPoint = (clientX: number, clientY: number) => {
    const ctm = svg.getScreenCTM();
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    return ctm ? point.matrixTransform(ctm.inverse()) : point;
  };

  let pinchStart = 0;
  let pinchZoom = 1;

  const onTouchStart = (e: TouchEvent) => {
    if (e.touches.length !== 2) return;
    pinchStart = spread(e.touches);
    pinchZoom = panZoom.getZoom();
    panZoom.disablePan(); // 두 손가락 중 하나로 패닝하려 들어 화면이 튄다
  };

  const onTouchMove = (e: TouchEvent) => {
    if (e.touches.length !== 2 || !pinchStart) return;
    e.preventDefault();
    const center = toSvgPoint(
      (e.touches[0].clientX + e.touches[1].clientX) / 2,
      (e.touches[0].clientY + e.touches[1].clientY) / 2,
    );
    panZoom.zoomAtPoint(pinchZoom * (spread(e.touches) / pinchStart), center);
  };

  const onTouchEnd = (e: TouchEvent) => {
    if (e.touches.length >= 2 || !pinchStart) return;
    pinchStart = 0;
    panZoom.enablePan();
  };

  doc.addEventListener("touchstart", onTouchStart, { passive: true });
  doc.addEventListener("touchmove", onTouchMove, { passive: false });
  doc.addEventListener("touchend", onTouchEnd);
  doc.addEventListener("touchcancel", onTouchEnd);

  /** 선택한 호선이 화면을 꽉 채우도록 이동 + 확대. */
  const focusLine = (lineId: string) => {
    const node = doc.getElementsByClassName(`line ${lineId}`)[0] as
      | SVGGraphicsElement
      | undefined;
    if (!node) return;

    let bbox: DOMRect;
    try {
      bbox = node.getBBox();
    } catch {
      return;
    }
    if (!bbox.width || !bbox.height) return;

    // 노선도가 아직 화면에 자리를 잡기 전이면 배율이 0이라 계산이 전부 Infinity가 된다.
    // 크기가 잡히는 순간 refit()이 다시 불러 주므로 여기서는 그냥 물러난다.
    const { width, height, realZoom } = panZoom.getSizes();
    if (!realZoom || !Number.isFinite(realZoom) || !width || !height) return;

    // clampPan이 중간 상태를 막아버리므로 잠시 풀어둔다.
    // (라이브러리는 null을 받아 해제하지만 타입 선언에 빠져 있다.)
    panZoom.setBeforePan(null as unknown as typeof clampPan);
    panZoom.pan({
      x: -realZoom * (bbox.x - width / (realZoom * 2) + bbox.width / 2),
      y: -realZoom * (bbox.y - height / (realZoom * 2) + bbox.height / 2),
    });
    const padding = 200; // 노선 양옆 여유
    panZoom.zoom(
      panZoom.getZoom() *
        Math.min(
          width / ((bbox.width + padding) * realZoom),
          height / ((bbox.height + padding) * realZoom),
        ),
    );
    panZoom.setBeforePan(clampPan);
  };

  // 창 크기나 패널이 바뀌면 노선도를 다시 맞춘다.
  // (refit이 focusLine을 부르므로 반드시 그 뒤에 등록한다.)
  const sizeObserver = new view.ResizeObserver(refit);
  sizeObserver.observe(svg);

  // ── 정답 효과 ────────────────────────────────────────────────────────────
  /** 역명이 차지하는 자리(노선도 좌표). */
  const labelBox = (el: SVGElement): Box => {
    const text = el as unknown as SVGTextElement;
    const { x, y, width, height } = text.getBBox();
    const matrix = text.transform.baseVal.consolidate()?.matrix;
    return { x: x + (matrix?.e ?? 0), y: y + (matrix?.f ?? 0), width, height };
  };

  const transferOf = (el: SVGElement) => {
    const name = el.id.split("_")[0];
    return (doc.getElementById(`${name}_환승`) ??
      doc.getElementById(`환승역_${name}`)) as SVGGraphicsElement | null;
  };

  /** 역명이 가리키는 자리. 환승역은 심볼, 나머지는 가장 가까운 눈금. */
  const spotOf = (el: SVGElement, box: Box): Point => {
    const transfer = transferOf(el);
    if (transfer) return centerOf(transfer.getBBox());

    let best: Point = { x: box.x, y: box.y + box.height / 2 };
    let bestGap = 30; // 이보다 멀면 그 역의 눈금이 아니다
    for (const spot of markSpots) {
      const d = distanceTo(box, spot);
      if (d < bestGap) [best, bestGap] = [spot, d];
    }
    return best;
  };

  let finishPop: (() => void) | null = null;

  /** 방금 맞힌 역 이름을 크게 띄웠다가 제자리로 돌려보낸다. */
  const popStation = (el: SVGElement) => {
    finishPop?.();
    if (view.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const text = el as unknown as SVGTextElement;
    const layer = text.parentNode as SVGGElement | null;
    const { width, height, realZoom } = panZoom.getSizes();
    if (!layer || !realZoom) return;

    const box = text.getBBox();
    const placed = labelBox(el);
    const spot = spotOf(el, placed);
    const center = centerOf(placed);

    const ring = POP_RING / realZoom;
    const gap = POP_GAP / realZoom;
    const size = parseFloat(view.getComputedStyle(text).fontSize) || 9.5;
    const font = width < 640 ? POP_FONT.narrow : POP_FONT.wide;
    const scale = Math.max(1.15, font / (size * realZoom));

    // 이름은 역 반대쪽으로 자란다. 가운데서 자라면 역과 노선을 덮는다.
    const beside = Math.abs(center.x - spot.x) > box.width / 2;
    const side = beside
      ? { x: Math.sign(center.x - spot.x), y: 0 }
      : { x: 0, y: Math.sign(center.y - spot.y) || 1 };
    const away = {
      x: center.x + side.x * ((box.width / 2) * (scale - 1) + gap),
      y: center.y + side.y * ((box.height / 2) * (scale - 1) + gap),
    };

    // 화면 가장자리의 역은 이름이 잘리지 않게 안으로 당긴다. 많이 당겨야 하면
    // 역 위로 겹치므로 위나 아래로 비켜 놓는다.
    const pan = panZoom.getPan();
    const inside = (value: number, half: number, offset: number, length: number) => {
      const min = (10 - offset) / realZoom + half;
      const max = (length - 10 - offset) / realZoom - half;
      return min > max ? value : Math.min(max, Math.max(min, value));
    };
    const halfHeight = (box.height / 2) * scale;
    const x = inside(away.x, (box.width / 2) * scale, pan.x, width);
    if (Math.abs(x - away.x) > ring * 0.5) {
      away.y = spot.y + (Math.sign(center.y - spot.y) || 1) * (halfHeight + gap * 1.6);
    }
    away.x = x;
    away.y = inside(away.y, halfHeight, pan.y, height);

    const make = (tag: string) => doc.createElementNS("http://www.w3.org/2000/svg", tag);
    const group = make("g") as SVGGElement;
    group.setAttribute("class", "pop");

    const circle = make("circle") as SVGCircleElement;
    circle.setAttribute("r", String(ring));
    circle.setAttribute("stroke-width", String(3.5 / realZoom));

    const label = make("g") as SVGGElement;
    const copy = text.cloneNode(true) as SVGTextElement;
    copy.removeAttribute("id");
    copy.setAttribute(
      "transform",
      `translate(${-(box.x + box.width / 2)} ${-(box.y + box.height / 2)})`,
    );
    label.append(copy);
    group.append(circle, label);
    layer.append(group);
    text.style.opacity = "0";

    const place = (p: Point, k: number) => `translate(${p.x}px, ${p.y}px) scale(${k})`;
    circle.animate(
      [
        { transform: place(spot, 0.3), opacity: 0.6 },
        { transform: place(spot, 1), opacity: 0.45, offset: 0.35 },
        { transform: place(spot, 1.25), opacity: 0 },
      ],
      { duration: POP_MS * 0.8, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" },
    );
    const flight = label.animate(
      [
        { transform: place(center, 0.8), easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        { transform: place(away, scale), offset: 0.24 },
        {
          transform: place(away, scale),
          offset: 0.72,
          easing: "cubic-bezier(0.65, 0, 0.35, 1)",
        },
        { transform: place(center, 1) },
      ],
      { duration: POP_MS, fill: "both" },
    );

    const done = () => {
      if (finishPop === done) finishPop = null;
      group.remove();
      text.style.opacity = FULL;
    };
    finishPop = done;
    flight.onfinish = done;
  };

  applyLines();

  return {
    destroy() {
      sizeObserver.disconnect();
      for (const type of ["mousemove", "wheel", "touchmove"]) {
        doc.removeEventListener(type, onUserMove);
      }
      doc.removeEventListener("touchstart", onTouchStart);
      doc.removeEventListener("touchmove", onTouchMove);
      doc.removeEventListener("touchend", onTouchEnd);
      doc.removeEventListener("touchcancel", onTouchEnd);
      try {
        panZoom.destroy();
      } catch {
        /* 문서가 이미 사라진 경우 */
      }
    },

    // updateBBox()는 부르지 않는다 — 캐시된 viewBox를 '그려진 내용의 bbox'로 덮어써서
    // 원본 viewBox 밖에 삐져나온 요소가 있으면 배율이 어긋난다.
    resize: refit,

    setDark(dark: boolean) {
      svg.classList.toggle("dark", dark);
    },

    zoomIn: () => {
      framing = "user";
      panZoom.zoomIn();
    },
    zoomOut: () => {
      framing = "user";
      panZoom.zoomOut();
    },
    resetZoom: () => {
      framing = "home";
      panZoom.reset();
      panZoom.fit();
      panZoom.center();
    },

    setMarksVisible(visible: boolean) {
      for (const m of marks) m.style.display = visible ? "" : "none";
    },

    setDimOpacity(slider: number) {
      dimOpacity = sliderToOpacity(slider);
      applyLines();
    },

    setTransferColors(on: boolean) {
      showTransferColors = on;
      applyTransfers();
    },

    setZoomOnSelect(on: boolean) {
      zoomOnSelect = on;
    },

    selectLine(lineId: string | null) {
      selected = lineId && enabled.has(lineId) ? lineId : null;
      applyLines();
      if (!selected || !zoomOnSelect) return;
      framing = "auto";
      focusLine(selected);
    },

    /** 입력 후보들 중 해당 호선에 실제로 존재하고 아직 안 맞힌 역을 찾는다. */
    findStation(candidateIds: readonly string[], line: string) {
      for (const id of candidateIds) {
        const el = doc.getElementById(id);
        if (!el || !el.classList.contains(line)) continue;
        if (!inPlay.get(id)) continue;
        return { id, lines: linesOf(el), revealed: isRevealed(el) };
      }
      return null;
    },

    /**
     * 정답 처리. color를 주면 그 색으로 칠한다(땅따먹기에서 차지한 사람 색).
     * pop은 내가 방금 맞힌 역에만 준다.
     */
    reveal(id: string, { color, pop }: { color?: string; pop?: boolean } = {}) {
      const el = doc.getElementById(id) as SVGElement | null;
      if (!el) return;
      el.setAttribute("visibility", "visible");
      el.style.opacity = FULL;
      if (color) el.setAttribute("fill", color);
      else el.removeAttribute("fill");
      if (pop) popStation(el);
    },

    /** 호선마다 아직 드러나지 않은 역의 이름. 노선을 따라가는 순서로 늘어놓는다. */
    missedByLine(): Record<string, string[]> {
      const missed: Record<string, string[]> = {};
      const boxes = new Map(stations.map((el) => [el, labelBox(el)]));

      for (const lineId of enabledLines) {
        const left = stations.filter(
          (el) => el.classList.contains(lineId) && !isRevealed(el),
        );
        missed[lineId] = [];
        if (left.length === 0) continue;

        // 긴 선이 본선이다. 지선의 역은 본선 뒤에 붙는다.
        const samples: (Point & { order: number })[] = [];
        const paths = Array.from(
          doc.getElementsByClassName(`line ${lineId}`)[0]?.querySelectorAll("path") ?? [],
        )
          .map((path) => ({ path, length: path.getTotalLength() }))
          .filter(({ length }) => length > 20)
          .sort((a, b) => b.length - a.length);
        paths.forEach(({ path, length }, i) => {
          for (let at = 0; at <= length; at += 3) {
            const { x, y } = path.getPointAtLength(at);
            samples.push({ x, y, order: i * 1e6 + at });
          }
        });
        const nearest = (p: Point) => {
          let [order, gap] = [Infinity, Infinity];
          for (const sample of samples) {
            const d = Math.hypot(sample.x - p.x, sample.y - p.y);
            // 갈림역은 두 선에 다 걸친다. 앞선 본선의 차례를 따른다.
            const sameLine = Math.floor(sample.order / 1e6) === Math.floor(order / 1e6);
            if (d < (sameLine ? gap : gap - 6)) [order, gap] = [sample.order, d];
          }
          return { order, gap };
        };
        // 다른 호선의 눈금을 잘못 집지 않도록 이 호선 위에 있는 것만 남긴다.
        const ticks = markSpots
          .map((spot) => ({ spot, ...nearest(spot) }))
          .filter(({ gap }) => gap < 5);

        const orderOf = (el: SVGElement) => {
          const box = boxes.get(el)!;
          const transfer = transferOf(el);
          if (transfer) return nearest(centerOf(transfer.getBBox())).order;
          let [order, gap] = [Infinity, 40];
          for (const tick of ticks) {
            const d = distanceTo(box, tick.spot);
            if (d < gap) [order, gap] = [tick.order, d];
          }
          return order === Infinity ? nearest(centerOf(box)).order : order;
        };

        missed[lineId] = left
          .map((el) => ({
            // "신촌_2호선"처럼 구분이 붙은 역만 id에서, 나머지는 노선도에 적힌 대로.
            name: el.id.includes("_")
              ? el.id.split("_")[0]
              : (el.textContent ?? "").replace(/\s+/g, ""),
            order: orderOf(el),
          }))
          .sort((a, b) => a.order - b.order)
          .map(({ name }) => name);
      }
      return missed;
    },

    /** 게임 종료 — 못 맞힌 역을 빨갛게 드러낸다. 빠진 호선의 역은 건드리지 않는다. */
    revealMissed() {
      for (const el of stations) {
        if (isRevealed(el) || !inPlay.get(el.id)) continue;
        el.setAttribute("fill", GIVE_UP_FILL);
        el.setAttribute("visibility", "visible");
        el.style.opacity = FULL;
      }
    },

    resetAnswers() {
      for (const el of stations) {
        el.setAttribute("visibility", "hidden");
        el.removeAttribute("fill");
        el.style.opacity = "";
      }
    },
  };
}
