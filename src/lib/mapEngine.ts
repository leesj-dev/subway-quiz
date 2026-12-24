import type { Region } from "@/lib/regions";

const FULL = "1";
/** 게임에서 빠진 호선. 지도에 남겨두되 확실히 뒤로 물린다. */
const EXCLUDED_OPACITY = "0.07";
const GIVE_UP_FILL = "#dc2626";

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
   * - '환승역 타 노선 색 표시'가 꺼져 있으면 그 안의 다른 호선 조각만 다시 죽인다.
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

    // 사용자가 확대해 둔 상태라면 건드리지 않는다. 모바일에서 주소창이 접혔다 펴질 때마다
    // 보고 있던 자리로 되돌려 놓으면 게임을 할 수가 없다.
    //
    // 반드시 resize() 전에 읽어야 한다 — resize()가 기준 배율을 새로 잡아서
    // 그 뒤에 읽으면 손대지 않은 지도도 '확대해 둔 상태'로 보인다.
    const untouched = Math.abs(panZoom.getZoom() - 1) < 0.01;
    panZoom.resize();
    if (untouched) {
      panZoom.fit();
      panZoom.center();
      // 크기가 이제야 잡힌 경우라면, 미리 골라 둔 호선 확대도 여기서 처음 적용된다.
      if (selected && zoomOnSelect) focusLine(selected);
    }
  };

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

  applyLines();

  return {
    destroy() {
      sizeObserver.disconnect();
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

    zoomIn: () => panZoom.zoomIn(),
    zoomOut: () => panZoom.zoomOut(),
    resetZoom: () => {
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
      if (selected && zoomOnSelect) focusLine(selected);
    },

    focusSelected() {
      if (selected && zoomOnSelect) focusLine(selected);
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

    /** 정답 처리. color를 주면 그 색으로 칠한다(땅따먹기에서 차지한 사람 색). */
    reveal(id: string, color?: string) {
      const el = doc.getElementById(id) as SVGElement | null;
      if (!el) return;
      el.setAttribute("visibility", "visible");
      el.style.opacity = FULL;
      if (color) el.setAttribute("fill", color);
      else el.removeAttribute("fill");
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
