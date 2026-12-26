import { easeCubicInOut, easeCubicOut } from "d3-ease";
import { interpolateZoom } from "d3-interpolate";
import { select } from "d3-selection";
import "d3-transition";
import { zoom, zoomIdentity, type D3ZoomEvent, type ZoomTransform } from "d3-zoom";

import type { Region } from "@/lib/regions";
import { shapeTrain, TRAIN } from "@/lib/train";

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
/** 커졌던 이름이 제자리로 줄어들기 시작하는 때(전체의 비율)와 그때의 움직임. */
const POP_RETURN = 0.72;
const POP_RETURN_EASE = "cubic-bezier(0.65, 0, 0.35, 1)";

/** 노선을 다 맞히면 열차가 지나간다. 마지막 역 이름이 제자리로 돌아갈 때쯤 출발한다. */
const RIDE_DELAY = 900;
const RIDE_MS = 1300;
const RIDE_FADE = 350;
/** 달리는 열차의 길이(화면 px). */
const RIDE_TRAIN = 44;

/** 고른 노선으로 옮겨 갈 때와, 방금 맞힌 역을 화면 안으로 데려올 때 걸리는 시간. */
const FRAME_MS = 480;
const LOCATE_MS = 420;

/** 위치 맞히기에서 다음 역으로 옮겨 가는 시간과, 그때 화면 짧은 쪽에 담을 폭(노선도 좌표). */
const ASK_MS = 560;
const ASK_SPAN = 400;
/** 휴대폰에서도 맞힌 역의 이름은 읽혀야 하고, 큰 화면에서도 주변 노선이 보여야 한다. */
const ASK_SCALE = { min: 1.15, max: 1.8 };
type Path = (
  from: [number, number, number],
  to: [number, number, number],
) => (t: number) => [number, number, number];

/** 옮겨 가는 길. 기본값은 멀리 갈 때 크게 물러났다 다가와서, 노선도에서는 어지럽다. */
const glideZoom = (interpolateZoom as unknown as { rho: (rho: number) => Path }).rho(0.6);
/** 배율을 바꾸지 않고 곧게 미끄러지는 길. */
const straight: Path = (from, to) => (t) => [
  from[0] + (to[0] - from[0]) * t,
  from[1] + (to[1] - from[1]) * t,
  from[2] + (to[2] - from[2]) * t,
];
/** 손을 뗀 뒤 미끄러지는 정도(ms). 뗄 때의 속도로 이만큼 더 간다. */
const GLIDE = 200;
/** 노선에 맞출 때 역 이름이 놓일 여유(노선도 좌표)와 최대 배율. */
const LINE_MARGIN = 34;
/** 종점의 노선 번호 동그라미에 두는 여유. 옆에 역 이름이 없어 조금이면 된다. */
const BADGE_MARGIN = 6;
const LINE_MAX_SCALE = 3;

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
  svg { touch-action: none; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; }
  svg.dark .mark { fill: var(--paper); }
  .pop { pointer-events: none; }
  .pop text { stroke: var(--paper); stroke-width: 3.2px; stroke-linejoin: round; paint-order: stroke; }
  .pop circle { fill: none; stroke: var(--ink); }
  .ask { pointer-events: none; }
  .ask circle { fill: none; stroke: var(--ink); stroke-width: 3px; }
  .ask .dot { fill: var(--ink); stroke: var(--paper); }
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

/** 노선도 전체를 맞출 때 가장자리에 남기는 틈(px). */
const FRAME_PADDING = 12;
/** 노선도에 적힌 역 이름의 글자 크기(노선도 좌표). */
const LABEL_SIZE = 9.5;
/** 역 이름을 읽을 수 있는 가장 작은 크기와, 일부만 보여 줄 때 키우는 한도(px). */
const READABLE = 8.5;
const COMFORTABLE = 11;

/** 노선도 위에 떠 있는 것(시계, 입력칸, 키보드)에 가려진 폭(px). */
export type Insets = { top: number; right: number; bottom: number; left: number };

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
    크기를 모르면 노선도를 어디에 맞출지도 정할 수 없으므로 잡힐 때까지 기다린다.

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

  const stations = Array.from(doc.getElementsByClassName("station")) as SVGElement[];
  const marks = Array.from(doc.getElementsByClassName("mark")) as SVGElement[];
  const transfers = Array.from(doc.getElementsByClassName("transfer")) as SVGElement[];

  // 눈금은 숨길 수 있고, 숨긴 뒤에는 자리를 잴 수 없다. 처음에 한 번 재 둔다.
  const markSpots = marks.map((m) => centerOf((m as SVGGraphicsElement).getBBox()));

  const linesOf = (el: Element) => Array.from(el.classList).filter((c) => c !== "station");

  /** 켠 호선이 하나도 안 지나는 역 = 이번 판에서 출제되지 않는 역. */
  const inPlay = new Map<string, boolean>();
  for (const el of stations) {
    inPlay.set(
      el.id,
      linesOf(el).some((l) => enabled.has(l)),
    );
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
    const all = (Array.from(doc.getElementsByClassName(id)) as SVGElement[]).filter(
      (el) => !el.classList.contains("station"),
    );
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

  const excludedLines = region.lines.map((l) => l.id).filter((id) => !enabled.has(id));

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
      const onSelected = selected !== null && station.getElementsByClassName(selected).length > 0;
      setOpacity(children, selected === null || onSelected ? FULL : String(dimOpacity));

      if (selected !== null && onSelected && !showTransferColors) {
        setOpacity(
          children.filter((c) => c.classList.contains("fill") && !c.classList.contains(selected!)),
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

  // ── 카메라 ──────────────────────────────────────────────────────────────
  /*
    끌기·휠·핀치·두 번 누르기는 d3-zoom이 맡고, 여기서는 어디를 볼지만 정한다.
    노선도는 화면 전체에 깔려 있고 그 위에 시계와 입력칸이 떠 있다. 가려진 폭(insets)을
    뺀 나머지가 '보이는 영역'이고, 맞추기와 옮기기는 모두 이 영역을 기준으로 한다.
    그래서 키보드가 올라와도 노선도의 크기는 그대로고 보는 자리만 옮겨 간다.
  */
  const viewBox = svg.viewBox.baseVal;
  const sheet: Box = {
    x: viewBox.x,
    y: viewBox.y,
    width: viewBox.width,
    height: viewBox.height,
  };
  // viewBox를 떼면 노선도 좌표가 화면 px과 같아져, 카메라 변환 하나만 남는다.
  svg.removeAttribute("viewBox");
  const stage = doc.createElementNS("http://www.w3.org/2000/svg", "g");
  stage.append(...svg.childNodes);
  svg.append(stage);

  const calm = view.matchMedia("(prefers-reduced-motion: reduce)");
  const root = select<SVGSVGElement, unknown>(svg);

  const sizeOf = () => {
    const { width, height } = svg.getBoundingClientRect();
    return { width, height };
  };
  let size = sizeOf();
  let insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** 키보드가 없을 때 가려지는 폭. */
  let restInsets = insets;
  let typing = false;

  /** 가려지지 않은 영역(화면 px). */
  const areaWithin = ({ top, right, bottom, left }: Insets): Box => ({
    x: left,
    y: top,
    width: Math.max(1, size.width - left - right),
    height: Math.max(1, size.height - top - bottom),
  });
  const visibleArea = () => areaWithin(insets);

  /** 지금 보이는 자리를 누가 정했나. auto: 고른 호선에 맞춤, home: 전체 보기, user: 직접 옮김. */
  let framing: "auto" | "home" | "user" = "auto";

  let camera: ZoomTransform = zoomIdentity;
  /** 옮겨 가는 중이면 도착할 자리, 아니면 지금 자리. */
  let goal: ZoomTransform = zoomIdentity;

  /** 상자가 보이는 영역 한가운데에 꽉 차는 자리. */
  const fitting = (box: Box, padding: number, maxScale = Infinity, area = visibleArea()) => {
    const k = Math.min(
      maxScale,
      Math.max(1, area.width - padding * 2) / box.width,
      Math.max(1, area.height - padding * 2) / box.height,
    );
    const [to, from] = [centerOf(area), centerOf(box)];
    return zoomIdentity.translate(to.x - from.x * k, to.y - from.y * k).scale(k);
  };

  /**
   * 키보드 위의 좁은 자리에서 노선도의 일부만 보고 있는지. 그동안 옮긴 자리는 키보드가 있을
   * 때만 쓰는 것이라 framing을 바꾸지 않는다. 키보드가 내려가면 다시 전체가 보인다.
   */
  let partial = false;

  /** 키보드 위에 한 노선을 통째로 넣으면 글자를 못 읽을 때, 대신 쓸 배율. 읽을 만하면 null. */
  const partialScale = (): number | null => {
    if (!typing || framing === "user" || !svg.hasAttribute("data-line")) return null;
    if (fitting(sheet, FRAME_PADDING).k * LABEL_SIZE >= READABLE) return null;
    const rest = fitting(sheet, FRAME_PADDING, Infinity, areaWithin(restInsets)).k;
    const wide = (visibleArea().width - FRAME_PADDING * 2) / sheet.width;
    return Math.max(rest, Math.min(wide, COMFORTABLE / LABEL_SIZE));
  };

  /** 노선도의 한 점을 되도록 가운데에 두되, 노선도 바깥의 빈 자리가 보이지 않게 한다. */
  const partAround = (point: Point, k: number) => {
    const area = visibleArea();
    const place = (at: number, from: number, length: number, start: number, room: number) => {
      const [first, last] = [
        start + FRAME_PADDING - from * k,
        start + room - FRAME_PADDING - (from + length) * k,
      ];
      if (last >= first) return (first + last) / 2;
      return Math.min(first, Math.max(last, start + room / 2 - at * k));
    };
    return zoomIdentity
      .translate(
        place(point.x, sheet.x, sheet.width, area.x, area.width),
        place(point.y, sheet.y, sheet.height, area.y, area.height),
      )
      .scale(k);
  };

  /** 노선도가 화면 밖으로 완전히 빠져나가지 않게 묶는다. */
  const constrain = (t: ZoomTransform) => {
    const area = visibleArea();
    const hold = (offset: number, from: number, length: number, start: number, room: number) => {
      const min = start + room / 4 - (from + length) * t.k;
      const max = start + (room * 3) / 4 - from * t.k;
      return Math.min(max, Math.max(min, offset));
    };
    const x = hold(t.x, sheet.x, sheet.width, area.x, area.width);
    const y = hold(t.y, sheet.y, sheet.height, area.y, area.height);
    return x === t.x && y === t.y ? t : zoomIdentity.translate(x, y).scale(t.k);
  };

  /** 위치 맞히기에서 지금 묻는 역의 표시. 배율이 바뀌어도 화면에서 늘 같은 크기다. */
  let asked: { spot: Point; marker: SVGGElement } | null = null;
  const placeAsked = () => {
    if (!asked) return;
    const { spot, marker } = asked;
    marker.setAttribute("transform", `translate(${spot.x} ${spot.y}) scale(${1 / camera.k})`);
  };

  /** 손을 떼기 직전의 움직임. 뗀 뒤 그 속도로 미끄러지게 한다. */
  let trail: { at: number; x: number; y: number; k: number }[] = [];

  const behavior = zoom<SVGSVGElement, unknown>()
    // 노선도는 <object> 안의 다른 문서라, d3가 SVG인지 알아보지 못한다. 크기를 직접 알려 준다.
    .extent(() => [
      [0, 0],
      [size.width, size.height],
    ])
    .constrain(constrain)
    .on("start", (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      trail = [];
      // 옮겨 가는 도중에 손을 대면 그 자리에서 멈춘다.
      if (event.sourceEvent) goal = camera;
    })
    .on("zoom", (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      const zoomed = event.transform.k !== camera.k;
      camera = event.transform;
      stage.setAttribute("transform", camera.toString());
      placeAsked();
      if (!event.sourceEvent) return;
      if (!partial || zoomed) {
        framing = "user";
        partial = false;
      }
      goal = camera;
      const at = performance.now();
      trail = [
        ...trail.filter((p) => at - p.at < 90),
        { at, x: camera.x, y: camera.y, k: camera.k },
      ];
    })
    .on("end", (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
      if (!event.sourceEvent) return;
      const [first, last] = [trail[0], trail[trail.length - 1]];
      trail = [];
      if (!first || calm.matches || first.k !== last.k) return;
      const time = last.at - first.at;
      // 멈췄다가 뗀 것은 던진 게 아니다.
      if (time < 16 || performance.now() - last.at > 50) return;
      const [vx, vy] = [(last.x - first.x) / time, (last.y - first.y) / time];
      if (Math.hypot(vx, vy) < 0.15) return;
      const to = zoomIdentity
        .translate(camera.x + vx * GLIDE, camera.y + vy * GLIDE)
        .scale(camera.k);
      // 속도가 지수로 줄어드는 곡선. 처음 속도가 손을 뗄 때의 속도와 같다.
      moveTo(constrain(to), GLIDE * 6, (t) => (1 - Math.exp(-6 * t)) / (1 - Math.exp(-6)));
    });

  const moveTo = (to: ZoomTransform, duration: number, ease = easeCubicInOut) => {
    goal = to;
    behavior.interpolate((to.k === camera.k ? straight : glideZoom) as typeof interpolateZoom);
    if (!duration || calm.matches) {
      root.interrupt();
      behavior.transform(root, to);
      return;
    }
    root.transition().duration(duration).ease(ease).call(behavior.transform, to);
  };

  root.call(behavior);

  const boxOfLine = (lineId: string): Box | null => {
    // 한 노선만 그린 노선도는 역 이름까지 담아 통째로 맞춘다.
    if (svg.hasAttribute("data-line")) return null;
    const node = doc.getElementsByClassName(`line ${lineId}`)[0] as SVGGraphicsElement | undefined;
    const box = node?.getBBox();
    if (!box?.width || !box.height) return null;
    let [left, top] = [box.x - LINE_MARGIN, box.y - LINE_MARGIN];
    let right = box.x + box.width + LINE_MARGIN;
    let bottom = box.y + box.height + LINE_MARGIN;
    // 번호 동그라미는 종점 바깥에 있어 선의 범위에 들지 않는다.
    for (const badge of doc.getElementsByClassName(`circle ${lineId}`)) {
      const b = (badge as SVGGraphicsElement).getBBox();
      left = Math.min(left, b.x - BADGE_MARGIN);
      top = Math.min(top, b.y - BADGE_MARGIN);
      right = Math.max(right, b.x + b.width + BADGE_MARGIN);
      bottom = Math.max(bottom, b.y + b.height + BADGE_MARGIN);
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  };

  /** 고른 호선(없으면 노선도 전체)이 보이는 영역에 꽉 차는 자리. */
  const framed = () => {
    const box = framing === "auto" && selected && zoomOnSelect ? boxOfLine(selected) : null;
    return box ? fitting(box, 8, LINE_MAX_SCALE) : fitting(sheet, FRAME_PADDING);
  };

  /** 화면 크기나 가려진 폭이 바뀐 뒤에 부른다. before는 바뀌기 전에 보이던 영역. */
  const settle = (before: Box, duration: number) => {
    const home = fitting(sheet, FRAME_PADDING).k;
    behavior.scaleExtent([home, Math.max(home * 8, 3.2)]);
    const k = partialScale();
    if (k !== null) {
      // 이미 일부를 보고 있었으면 그 자리를, 처음이면 노선도의 위쪽부터 보여 준다.
      const { x, y } = centerOf(before);
      const at = partial ? { x: (x - goal.x) / goal.k, y: (y - goal.y) / goal.k } : sheet;
      partial = true;
      return moveTo(partAround(at, k), duration, easeCubicOut);
    }
    partial = false;
    if (framing !== "user") return moveTo(framed(), duration, easeCubicOut);
    // 직접 옮겨 둔 자리는 되돌리지 않는다. 가운데에 보이던 곳만 계속 가운데에 둔다.
    const [from, to] = [centerOf(before), centerOf(visibleArea())];
    moveTo(
      zoomIdentity.translate(goal.x + to.x - from.x, goal.y + to.y - from.y).scale(goal.k),
      duration,
      easeCubicOut,
    );
  };

  const resize = () => {
    const next = sizeOf();
    if (!next.width || !next.height) return;
    if (next.width === size.width && next.height === size.height) return;
    const before = visibleArea();
    size = next;
    settle(before, 0);
  };

  const zoomBy = (factor: number) => {
    framing = "user";
    partial = false;
    const { x, y } = centerOf(visibleArea());
    root
      .transition()
      .duration(calm.matches ? 0 : 220)
      .call(behavior.scaleBy, factor, [x, y]);
    const k = Math.min(
      behavior.scaleExtent()[1],
      Math.max(behavior.scaleExtent()[0], goal.k * factor),
    );
    goal = zoomIdentity
      .translate(x - ((x - goal.x) * k) / goal.k, y - ((y - goal.y) * k) / goal.k)
      .scale(k);
  };

  settle(visibleArea(), 0);

  const sizeObserver = new view.ResizeObserver(resize);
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

  /** 환승역 심볼의 한가운데. 곁에 적힌 환승 노선 이름은 빼고 테두리만 잰다. */
  const centerOfTransfer = (el: SVGGraphicsElement) =>
    centerOf((el.querySelector<SVGGraphicsElement>(".transferBorder") ?? el).getBBox());

  /** 역명이 가리키는 자리. 환승역은 심볼, 나머지는 가장 가까운 눈금. */
  const spotOf = (el: SVGElement, box: Box): Point => {
    const transfer = transferOf(el);
    if (transfer) return centerOfTransfer(transfer);

    let best: Point = { x: box.x, y: box.y + box.height / 2 };
    let bestGap = 30; // 이보다 멀면 그 역의 눈금이 아니다
    for (const spot of markSpots) {
      const d = distanceTo(box, spot);
      if (d < bestGap) [best, bestGap] = [spot, d];
    }
    return best;
  };

  /**
   * 방금 맞힌 역이 가려졌거나 화면 밖이면, 배율은 그대로 두고 그 역을 가운데로 데려온다.
   * 옮겨 가는 데 걸리는 시간을 돌려준다.
   */
  const bringIntoView = (el: SVGElement) => {
    const label = labelBox(el);
    const spot = spotOf(el, label);
    const area = visibleArea();
    // 노선에 맞춰 두면 끝 역이 가장자리에 놓인다. 그 정도는 보이는 것으로 쳐야
    // 답을 칠 때마다 노선도가 흔들리지 않는다.
    const shows = (point: Point, margin: number) => {
      const [x, y] = goal.apply([point.x, point.y]);
      return (
        x >= area.x + margin &&
        x <= area.x + area.width - margin &&
        y >= area.y + margin &&
        y <= area.y + area.height - margin
      );
    };
    if (shows(spot, 12) && shows(centerOf(label), 0)) return 0;

    if (partial) {
      moveTo(partAround(spot, goal.k), LOCATE_MS);
      return LOCATE_MS;
    }

    // 노선 전체에 맞춰 둔 상태였다면 이제부터는 직접 옮긴 자리로 본다.
    framing = "user";
    const { x, y } = centerOf(area);
    moveTo(
      constrain(zoomIdentity.translate(x - spot.x * goal.k, y - spot.y * goal.k).scale(goal.k)),
      LOCATE_MS,
    );
    return LOCATE_MS;
  };

  /** 지금 떠 있는 역 이름들. 연달아 맞히면 앞의 이름이 줄어드는 동안 다음 이름이 떠오른다. */
  const pops = new Map<SVGElement, { finish: () => void; retire: () => void }>();

  /** 방금 맞힌 역 이름을 크게 띄웠다가 제자리로 돌려보낸다. */
  const popStation = (el: SVGElement) => {
    // 같은 역이면 처음부터 다시 띄우고, 다른 역의 이름은 바로 제자리로 돌려보낸다.
    pops.get(el)?.finish();
    for (const pop of pops.values()) pop.retire();
    // 화면을 옮기는 중이면 거의 다 왔을 때 띄운다. 자리는 도착한 뒤를 기준으로 잡는다.
    const delay = bringIntoView(el) * 0.6;
    if (calm.matches) return;
    const text = el as unknown as SVGTextElement;
    const layer = text.parentNode as SVGGElement | null;
    const { k: realZoom } = goal;
    const area = visibleArea();
    if (!layer || !realZoom) return;

    const box = text.getBBox();
    const placed = labelBox(el);
    const spot = spotOf(el, placed);
    const center = centerOf(placed);

    const ring = POP_RING / realZoom;
    const gap = POP_GAP / realZoom;
    const fontSize = parseFloat(view.getComputedStyle(text).fontSize) || 9.5;
    const font = size.width < 640 ? POP_FONT.narrow : POP_FONT.wide;
    const scale = Math.max(1.15, font / (fontSize * realZoom));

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
    const inside = (value: number, half: number, offset: number, start: number, room: number) => {
      const min = (start + 10 - offset) / realZoom + half;
      const max = (start + room - 10 - offset) / realZoom - half;
      return min > max ? value : Math.min(max, Math.max(min, value));
    };
    const halfHeight = (box.height / 2) * scale;
    const x = inside(away.x, (box.width / 2) * scale, goal.x, area.x, area.width);
    if (Math.abs(x - away.x) > ring * 0.5) {
      away.y = spot.y + (Math.sign(center.y - spot.y) || 1) * (halfHeight + gap * 1.6);
    }
    away.x = x;
    away.y = inside(away.y, halfHeight, goal.y, area.y, area.height);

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
      { duration: POP_MS * 0.8, delay, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "both" },
    );
    const flight = label.animate(
      [
        { transform: place(center, 0.8), easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
        { transform: place(away, scale), offset: 0.24 },
        {
          transform: place(away, scale),
          offset: POP_RETURN,
          easing: POP_RETURN_EASE,
        },
        { transform: place(center, 1) },
      ],
      { duration: POP_MS, delay, fill: "both" },
    );

    const finish = () => {
      pops.delete(el);
      group.remove();
      text.style.opacity = FULL;
    };
    let returning = false;
    /** 다 보여 주지 못했어도 지금 크기에서 제자리로 줄어들게 한다. */
    const retire = () => {
      const elapsed = Number(flight.currentTime ?? 0) - delay;
      if (returning || elapsed >= POP_MS * POP_RETURN) return;
      returning = true;
      const duration = POP_MS * (1 - POP_RETURN);
      const back = label.animate(
        [
          { transform: view.getComputedStyle(label).transform, easing: POP_RETURN_EASE },
          { transform: place(center, 1) },
        ],
        { duration, fill: "both" },
      );
      circle.animate([{ opacity: view.getComputedStyle(circle).opacity }, { opacity: 0 }], {
        duration,
        fill: "both",
      });
      flight.onfinish = null;
      back.onfinish = finish;
    };
    pops.set(el, { finish, retire });
    flight.onfinish = finish;
  };

  // ── 위치 맞히기 ──────────────────────────────────────────────────────────
  let askedBefore = false;

  /** 역 자리에 깜빡이는 표시를 두고 그 역을 가운데로 데려온다. */
  const ask = (el: SVGElement) => {
    clearAsked();
    const spot = spotOf(el, labelBox(el));
    const marker = doc.createElementNS("http://www.w3.org/2000/svg", "g");
    marker.setAttribute("class", "ask");
    const circle = (r: number, className = "") => {
      const node = doc.createElementNS("http://www.w3.org/2000/svg", "circle");
      node.setAttribute("r", String(r));
      if (className) node.setAttribute("class", className);
      marker.append(node);
      return node;
    };
    const ring = circle(calm.matches ? 17 : 24);
    circle(9, "dot");
    if (!calm.matches) {
      ring.animate(
        [
          { transform: "scale(0.35)", opacity: 1 },
          { transform: "scale(1)", opacity: 0 },
        ],
        { duration: 1200, iterations: Infinity, easing: "cubic-bezier(0.2, 0.6, 0.35, 1)" },
      );
    }
    asked = { spot, marker };
    placeAsked();
    // 이미 맞힌 역의 이름이 표시에 가리지 않게 그 아래에 둔다.
    stage.insertBefore(marker, stationLayer());

    // 처음에만 배율을 정한다. 그 뒤로는 손으로 맞춰 둔 배율을 그대로 쓴다.
    const area = visibleArea();
    const [min, max] = behavior.scaleExtent();
    const k = askedBefore
      ? goal.k
      : Math.min(
          max,
          Math.max(
            min,
            ASK_SCALE.min,
            Math.min(ASK_SCALE.max, Math.min(area.width, area.height) / ASK_SPAN),
          ),
        );
    askedBefore = true;
    framing = "user";
    const { x, y } = centerOf(area);
    moveTo(constrain(zoomIdentity.translate(x - spot.x * k, y - spot.y * k).scale(k)), ASK_MS);
  };

  const clearAsked = () => {
    asked?.marker.remove();
    asked = null;
  };

  /** 역 이름이 들어 있는, stage 바로 아래의 묶음. */
  const stationLayer = () => {
    let node: Element | null = stations[0] ?? null;
    while (node && node.parentElement !== (stage as Element)) node = node.parentElement;
    return node;
  };

  /** 화면에 보여 줄 역 이름. "신촌_2호선"처럼 구분이 붙은 역만 id에서, 나머지는 노선도에 적힌 대로. */
  const nameOf = (el: SVGElement) =>
    el.id.includes("_") ? el.id.split("_")[0] : (el.textContent ?? "").replace(/\s+/g, "");

  // ── 노선 완성 ────────────────────────────────────────────────────────────
  const rides = new Set<() => void>();

  /** 노선을 따라 열차를 한 번 달리게 하고, 지나간 자리를 굵게 밝혔다가 지운다. */
  const ride = (lineId: string) => {
    const color = region.lines.find((l) => l.id === lineId)?.color ?? "#000";
    const track = doc.getElementsByClassName(`line ${lineId}`)[0];
    const layer = stations[0]?.parentNode;
    if (!track?.parentNode || !layer) return;

    // 다른 곳을 보고 있었으면 노선 전체가 보이게 물러난다. 그새 다른 노선을 골랐으면 두고 본다.
    if (selected === lineId && zoomOnSelect && framing !== "auto") {
      framing = "auto";
      moveTo(framed(), FRAME_MS);
    }

    const make = (tag: string, attributes: Record<string, string | number>) => {
      const el = doc.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, String(value));
      return el;
    };
    const glow = make("g", { class: "pop", fill: "none", stroke: color, opacity: 0.45 });
    const trains = make("g", { class: "pop" });
    const scale = Math.max(1, RIDE_TRAIN / TRAIN.length / goal.k);
    const { body, band, glass } = shapeTrain(1);

    // 종점 표시 같은 짧은 선과 방향 화살표는 뺀다. 열차는 긴 구간마다 한 대씩 달리고,
    // 열차 몇 대 길이뿐인 짧은 지선은 빛만 지나간다.
    const runs = Array.from(track.querySelectorAll<SVGPathElement>("path:not(.arrow):not(.inner)"))
      .map((path) => ({ path, length: path.getTotalLength() }))
      .filter(({ length }) => length > 60)
      .sort((a, b) => b.length - a.length)
      .map(({ path, length }, i, [main]) => {
        // 지선은 갈림역에서 나와 종점으로 간다. 선이 거꾸로 그려져 있으면 끝에서부터 달린다.
        const end = path.getPointAtLength(length);
        let reversed = false;
        for (let at = 0; i > 0 && !reversed && at <= main.length; at += 3) {
          const p = main.path.getPointAtLength(at);
          reversed = Math.hypot(p.x - end.x, p.y - end.y) < 6;
        }
        const trail = make("path", {
          d: path.getAttribute("d") ?? "",
          "stroke-width": path.classList.contains("thin") ? 8 : 12,
          "stroke-dasharray": `0 ${length}`,
        });
        glow.append(trail);

        const train = make("g", {});
        train.append(
          make("path", { d: body, fill: color, transform: `translate(0 ${TRAIN.side})` }),
          make("path", {
            d: body,
            fill: "#fff",
            stroke: "#000",
            "stroke-opacity": 0.3,
            "stroke-width": 0.6,
          }),
          make("path", { d: band, fill: color }),
          ...glass.map((g) =>
            make("path", { d: g.path, fill: TRAIN.glassColor, opacity: g.opacity }),
          ),
        );
        if (i === 0 || length > TRAIN.length * scale * 4) trains.append(train);
        return { path, length, reversed, trail, train, flip: 1 };
      });
    // 노선 바로 위, 환승역 표시와 역 이름 아래.
    track.parentNode.parentNode?.insertBefore(glow, track.parentNode.nextSibling);
    layer.appendChild(trains);

    let frame = 0;
    const stop = () => {
      view.cancelAnimationFrame(frame);
      glow.remove();
      trains.remove();
      rides.delete(stop);
    };
    rides.add(stop);

    const start = view.performance.now();
    const step = (now: number) => {
      const elapsed = Math.max(0, now - start);
      if (elapsed >= RIDE_MS + RIDE_FADE) return stop();
      const t = easeCubicInOut(Math.min(1, elapsed / RIDE_MS));
      for (const run of runs) {
        const { path, length, reversed, trail, train } = run;
        const at = t * length;
        const pointAt = (d: number) => path.getPointAtLength(reversed ? length - d : d);
        const { x, y } = pointAt(at);
        // 차체 앞뒤 두 점을 이은 방향으로 눕힌다. 굽은 곳에서도 부드럽게 돈다.
        const reach = TRAIN.length * scale * 0.3;
        const back = pointAt(Math.max(0, at - reach));
        const front = pointAt(Math.min(length, at + reach));
        const [dx, dy] = [front.x - back.x, front.y - back.y];
        // 왼쪽으로 갈 때도 창문이 아래를 보게 뒤집는다. 곧게 오르내릴 때는 그대로 둔다.
        if (Math.abs(dx) > Math.abs(dy) * 0.2) run.flip = dx < 0 ? -1 : 1;
        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        train.setAttribute(
          "transform",
          `translate(${x} ${y}) rotate(${angle}) scale(${scale} ${scale * run.flip})`,
        );
        trail.setAttribute(
          "stroke-dasharray",
          reversed ? `0 ${length - at} ${at} ${length}` : `${at} ${length}`,
        );
      }
      const left = Math.min(1, (RIDE_MS + RIDE_FADE - elapsed) / RIDE_FADE);
      glow.setAttribute("opacity", String(0.45 * left));
      trains.setAttribute("opacity", String(Math.min(left, elapsed / 120)));
      frame = view.requestAnimationFrame(step);
    };
    step(start);
  };

  applyLines();

  return {
    destroy() {
      for (const stop of rides) stop();
      sizeObserver.disconnect();
      root.interrupt();
      root.on(".zoom", null);
    },

    resize,

    /**
     * 노선도 위에 떠 있는 것들이 가리는 폭. 바뀌면 보던 자리를 보이는 영역으로 옮긴다.
     * keyboard는 그중에 화면 키보드가 있는지.
     */
    setInsets(next: Insets, duration = 0, keyboard = false) {
      typing = keyboard;
      if (!keyboard) restInsets = next;
      if ((Object.keys(next) as (keyof Insets)[]).every((side) => next[side] === insets[side])) {
        return;
      }
      const before = visibleArea();
      insets = next;
      settle(before, duration);
    },

    /** 노선도를 눌렀을 때(끌거나 확대한 것은 빼고). 바깥 문서로는 클릭이 올라가지 않는다. */
    onTap(callback: () => void) {
      doc.addEventListener("click", callback);
      return () => doc.removeEventListener("click", callback);
    },

    setDark(dark: boolean) {
      svg.classList.toggle("dark", dark);
    },

    zoomIn: () => zoomBy(1.6),
    zoomOut: () => zoomBy(1 / 1.6),
    resetZoom: () => {
      framing = "home";
      partial = false;
      moveTo(framed(), FRAME_MS);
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
      moveTo(framed(), FRAME_MS);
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
     * pop은 내가 방금 맞힌 역에만 준다. missed는 못 맞히고 넘긴 역.
     */
    reveal(
      id: string,
      {
        missed,
        color = missed ? GIVE_UP_FILL : undefined,
        pop,
      }: {
        missed?: boolean;
        color?: string;
        pop?: boolean;
      } = {},
    ) {
      const el = doc.getElementById(id) as SVGElement | null;
      if (!el) return;
      el.setAttribute("visibility", "visible");
      el.style.opacity = FULL;
      if (color) el.setAttribute("fill", color);
      else el.removeAttribute("fill");
      if (pop) popStation(el);
    },

    /** 이번 판에 나오는 모든 역. */
    stationsInPlay() {
      return stations
        .filter((el) => inPlay.get(el.id))
        .map((el) => ({ id: el.id, name: nameOf(el), lines: linesOf(el) }));
    },

    /** 위치 맞히기에서 물을 역을 표시한다. null이면 표시를 지운다. */
    ask(id: string | null) {
      const el = id ? (doc.getElementById(id) as SVGElement | null) : null;
      if (el) ask(el);
      else clearAsked();
    },

    /** 이미 드러난 역이 어디 있는지 다시 보여 준다. */
    locate(id: string) {
      const el = doc.getElementById(id) as SVGElement | null;
      if (el && isRevealed(el)) popStation(el);
    },

    /** 노선을 다 맞힌 것을 알린다. 다 보여 주기까지 걸리는 시간(ms)을 돌려준다. */
    celebrate(lineId: string) {
      if (calm.matches) return 0;
      const timer = view.setTimeout(() => {
        rides.delete(cancel);
        ride(lineId);
      }, RIDE_DELAY);
      const cancel = () => {
        view.clearTimeout(timer);
        rides.delete(cancel);
      };
      rides.add(cancel);
      return RIDE_DELAY + RIDE_MS + RIDE_FADE;
    },

    /**
     * 호선마다 아직 드러나지 않은 역의 이름. 노선을 따라가는 순서로 늘어놓는다.
     * only를 주면 드러났는지와 상관없이 그 역들만 센다.
     */
    missedByLine(only?: ReadonlySet<string>): Record<string, string[]> {
      const missed: Record<string, string[]> = {};
      const boxes = new Map(stations.map((el) => [el, labelBox(el)]));

      for (const lineId of enabledLines) {
        const left = stations.filter(
          (el) => el.classList.contains(lineId) && (only ? only.has(el.id) : !isRevealed(el)),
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
          if (transfer) return nearest(centerOfTransfer(transfer)).order;
          let [order, gap] = [Infinity, 40];
          for (const tick of ticks) {
            const d = distanceTo(box, tick.spot);
            if (d < gap) [order, gap] = [tick.order, d];
          }
          return order === Infinity ? nearest(centerOf(box)).order : order;
        };

        missed[lineId] = left
          .map((el) => ({
            name: nameOf(el),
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
