/**
 * 처음 화면 배경. 실제 노선도 SVG의 선과 환승역을 크게 확대해 비스듬히 눕히고,
 * 그 위로 열차를 굴린다. 역 위치·노선 색·역명은 전부 게임에서 쓰는 노선도에서 읽는다.
 */
import type { LineMeta } from "@/lib/data/generated";
import { REGIONS, type RegionId } from "@/lib/regions";
import { shapeTrain, TRAIN } from "@/lib/train";

type Point = { x: number; y: number };

type Track = {
  line: string;
  color: string;
  width: number;
  /** 세로로 COS만큼 눌러 둔 선. 그릴 때 되늘려서 붓을 세로로 길게 만든다. (strokeEven 참고) */
  path: Path2D;
  /** 표본마다, 눌러 둔 선을 따라 잰 거리. */
  pressed: number[];
  length: number;
  /** 화면 초점에서 가장 가까운 지점까지의 거리. 선은 여기서부터 양쪽으로 자란다. */
  origin: number;
  samples: Point[];
  loop: boolean;
  stops: { at: number; station: Station }[];
};

type Station = Point & {
  name: string;
  label: (Point & { align: CanvasTextAlign }) | null;
  capsule: Path2D | null;
  dots: { path: Path2D; color: string }[];
  /** 마지막으로 열차가 선 시각. 역명이 이때부터 타자 치듯 나타난다. */
  arrivedAt: number;
};

type Train = {
  track: Track;
  at: number;
  direction: 1 | -1;
  /** 앞머리 방향. 종점에서 돌아설 때 -1과 1 사이를 부드럽게 오간다. */
  facing: number;
  /** 창문이 보이는 쪽(1 또는 -1). 바뀔 때는 사이를 부드럽게 오가고, null이면 아직 정하지 않았다. */
  side: number | null;
  speed: number;
  waitUntil: number;
  /** 화면 밖으로 나간 시각. 보이는 동안은 null. */
  hiddenFrom: number | null;
  bornAt: number;
};

/** 종점에 붙는 노선 기호. */
type Badge = Point & { color: string; path: Path2D; glyphs: Path2D[]; rows: string[] };

type Scene = {
  tracks: Track[];
  badges: Badge[];
  marks: (Point & { path: Path2D })[];
  stations: Station[];
  focus: Point;
};

const SAMPLE = 3;
/** 노선도를 눕힌 각도(라디안). */
const TILT = (40 * Math.PI) / 180;
const SIN = Math.sin(TILT);
const COS = Math.cos(TILT);
/** 같은 방향 열차끼리 두는 거리. */
const HEADWAY = 60;
const TOP_SPEED = 54;
const ACCELERATION = 60;
const REVEAL_SECONDS = 1.7;
const HIDE_SECONDS = 0.35;
const NAME_SECONDS = 4.2;

/** 화면 가운데에 놓을, 노선이 많이 얽힌 역. */
const FOCUS: Record<RegionId, string> = {
  seoul: "동대문역사문화공원",
  busan: "연산",
  daegu: "반월당",
  gwangju: "공항",
  daejeon: "월평",
};

const drawings = new Map<RegionId, Promise<Document>>();

function loadDrawing(id: RegionId) {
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

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeOutBack = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
const num = (el: Element, name: string) => Number(el.getAttribute(name));
const lineOf = (el: Element) => (el.getAttribute("class") ?? "").split(" ").slice(1);

function measure(d: string) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "path");
  el.setAttribute("d", d);
  return el;
}

/** 원·둥근 사각형·path를 가리지 않고 도형의 중심과 Path2D를 얻는다. */
function readShape(el: Element): Point & { path: Path2D } {
  const path = new Path2D();
  if (el.tagName === "circle") {
    const [x, y, r] = [num(el, "cx"), num(el, "cy"), num(el, "r")];
    path.arc(x, y, r, 0, Math.PI * 2);
    return { x, y, path };
  }
  if (el.tagName === "rect") {
    const [x, y, w, h] = [num(el, "x"), num(el, "y"), num(el, "width"), num(el, "height")];
    path.roundRect(x, y, w, h, num(el, "rx"));
    return { x: x + w / 2, y: y + h / 2, path };
  }
  const d = el.getAttribute("d") ?? "";
  const probe = measure(d);
  const length = probe.getTotalLength();
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < 12; i++) {
    const p = probe.getPointAtLength((length * i) / 12);
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  path.addPath(new Path2D(d));
  return { x: (left + right) / 2, y: (top + bottom) / 2, path };
}

/** 도형을 y0을 기준으로 세로로만 늘이거나 줄인다. */
function stretch(path: Path2D, by: number, y0 = 0) {
  const result = new Path2D();
  result.addPath(path, new DOMMatrix([1, 0, 0, by, 0, y0 * (1 - by)]));
  return result;
}

function buildScene(id: RegionId, doc: Document): Scene {
  const colors = new Map(REGIONS[id].lines.map((l: LineMeta) => [l.id, l.color]));

  const labels = new Map<string, Point & { align: CanvasTextAlign }>();
  const labelLines = new Map<string, string[]>();
  for (const el of doc.querySelectorAll("text.station")) {
    const [x, y] = (el.getAttribute("transform")?.match(/-?[\d.]+/g) ?? []).map(Number);
    const anchor = el.getAttribute("text-anchor");
    labels.set(el.id, {
      x,
      y,
      align: anchor === "middle" ? "center" : anchor === "end" ? "right" : "left",
    });
    labelLines.set(el.id, lineOf(el));
  }

  const stations: Station[] = [];
  const dotsByLine = new Map<string, (Point & { station: Station })[]>();
  for (const el of doc.querySelectorAll("g.transfer")) {
    const body = el.querySelector(".transferFill");
    if (!body) continue;
    const name = el.id.replace("환승역_", "").replace("_환승", "");
    const capsule = readShape(body);
    const station: Station = {
      x: capsule.x,
      y: capsule.y,
      name: name.split("_")[0],
      label: labels.get(name) ?? null,
      capsule: capsule.path,
      dots: [],
      arrivedAt: -Infinity,
    };
    for (const dot of el.querySelectorAll(".fill")) {
      const [line] = lineOf(dot);
      const shape = readShape(dot);
      station.dots.push({ path: shape.path, color: colors.get(line) ?? "#888" });
      dotsByLine.set(line, [...(dotsByLine.get(line) ?? []), { x: shape.x, y: shape.y, station }]);
    }
    stations.push(station);
  }

  const marks = [...doc.querySelectorAll("#marks .mark")].map(readShape);

  // 환승역이 없는 노선(광주·대전)은 모든 역에 선다.
  if (stations.length === 0) {
    const [line] = [...colors.keys()];
    const stops = marks.map((mark) => {
      let nearest = "";
      let best = Infinity;
      for (const [name, label] of labels) {
        const gap = Math.hypot(
          label.x - mark.x,
          (label.y - mark.y) * (label.align === "center" ? 1 : 1.6),
        );
        if (gap < best) [nearest, best] = [name, gap];
      }
      const station: Station = {
        x: mark.x,
        y: mark.y,
        name: nearest.split("_")[0],
        label: labels.get(nearest) ?? null,
        capsule: null,
        dots: [],
        arrivedAt: -Infinity,
      };
      stations.push(station);
      return { x: mark.x, y: mark.y, station };
    });
    dotsByLine.set(line, stops);
  }

  const { x, y } = stations.find((station) => station.name === FOCUS[id]) ?? marks[0];
  const focus = { x, y };

  const badges: Badge[] = [];
  for (const group of doc.querySelectorAll("#circles > .circle")) {
    const [body, ...glyphs] = group.querySelectorAll("path, circle");
    if (!body) continue;
    const texts = [...group.querySelectorAll("text")].flatMap((text) => {
      const spans = [...text.querySelectorAll("tspan")];
      return spans.length > 0 ? spans : [text];
    });
    const rows = texts.map((text) => text.textContent?.trim() ?? "").filter((row) => /[^·]/.test(row));
    badges.push({
      ...readShape(body),
      color: colors.get(lineOf(group)[0]) ?? "#888",
      glyphs: glyphs.map((glyph) => readShape(glyph).path),
      rows,
    });
  }

  const tracks: Track[] = [];
  for (const group of doc.querySelectorAll("#lines > .line")) {
    const [line] = lineOf(group);
    for (const el of group.querySelectorAll("path")) {
      const d = el.getAttribute("d") ?? "";
      const probe = measure(d);
      const length = probe.getTotalLength();
      const samples: Point[] = [];
      for (let at = 0; at <= length; at += SAMPLE) {
        const p = probe.getPointAtLength(at);
        samples.push({ x: p.x, y: p.y });
      }
      const nearest = (to: Point) => {
        let [index, gap] = [0, Infinity];
        samples.forEach((p, i) => {
          const g = distance(p, to);
          if (g < gap) [index, gap] = [i, g];
        });
        return { at: index * SAMPLE, gap };
      };
      const pressed = [0];
      for (let i = 1; i < samples.length; i++) {
        const [a, b] = [samples[i - 1], samples[i]];
        pressed.push(pressed[i - 1] + Math.hypot(b.x - a.x, (b.y - a.y) * COS));
      }
      const thin = el.getAttribute("class")?.includes("thin");
      tracks.push({
        line,
        color: colors.get(line) ?? "#888",
        width: thin ? 2.4 : 4.8,
        path: stretch(new Path2D(d), COS),
        pressed,
        length,
        samples,
        origin: nearest(focus).at,
        loop: length > 100 && distance(samples[0], samples[samples.length - 1]) < SAMPLE * 2,
        stops: (dotsByLine.get(line) ?? [])
          .map((dot) => ({ ...nearest(dot), station: dot.station }))
          .filter((stop) => stop.gap < 4)
          .sort((a, b) => a.at - b.at),
      });
    }
  }

  // 역 표시도 선의 굵기에 맞춰, 선의 가운데를 기준으로 늘인다.
  const ticks = marks.map((mark) => {
    let [middle, best] = [mark.y, Infinity];
    for (const p of tracks.flatMap((track) => track.samples)) {
      const gap = distance(p, mark);
      if (gap < best) [middle, best] = [p.y, gap];
    }
    return { ...mark, path: stretch(mark.path, 1 / COS, middle) };
  });

  return { tracks, badges, marks: ticks, stations, focus };
}

/** 글자가 놓인 자리. 화면 초점과 배경을 옅게 할 범위를 여기에 맞춘다. */
export type Foreground = { title: HTMLElement; controls: HTMLElement };

type Lens = {
  /** 지도에서 화면 초점에 놓이는 점과, 그 점이 놓일 화면 위치. */
  focus: Point;
  x: number;
  y: number;
  zoom: number;
  /** 눈에서 초점까지의 거리(px). */
  depth: number;
};

type Projected = Point & {
  /** 원근에 따른 배율. 초점에서 1이다. */
  scale: number;
  /** 눈앞을 지나쳐 뒤로 넘어간 점은 그릴 수 없다. */
  ahead: boolean;
};

/**
 * 두 겹으로 그린다. ground는 노선도를 그려 CSS로 눕힌 바닥이라 펼쳐질 때만 다시 그리고,
 * air는 화면에 똑바로 선 겹이라 열차와 역명을 같은 원근으로 계산해 매 프레임 그린다.
 */
export function createHomeScene(
  stage: HTMLElement,
  groundCanvas: HTMLCanvasElement,
  airCanvas: HTMLCanvasElement,
  { title, controls }: Foreground,
) {
  const floor = groundCanvas.getContext("2d")!;
  const air = airCanvas.getContext("2d")!;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let ink = "#000";
  let paper = "#fff";
  let font = "sans-serif";
  let width = 0;
  let height = 0;
  let airRatio = 1;
  let floorRatio = 1;
  /** 바닥 캔버스가 덮는 범위. 초점에서 잰 px. */
  let sheet = { left: 0, top: 0, width: 0, height: 0 };
  let lens: Lens = { focus: { x: 0, y: 0 }, x: 0, y: 0, zoom: 1, depth: 1 };
  /** 제목 오른쪽 끝·아래 끝과 조작부 위쪽 끝. */
  let text = { right: 0, bottom: 0, controls: 0 };
  let layout: "wide" | "tall" | "flat" = "tall";
  let scene: Scene | null = null;
  let trains: Train[] = [];
  let wanted: RegionId | null = null;
  let revealFrom = 0;
  let hideFrom: number | null = null;
  let settled = false;
  let frame = 0;
  let last = 0;
  let disposed = false;

  const seconds = () => performance.now() / 1000;

  function readTheme() {
    const style = getComputedStyle(stage);
    ink = style.color;
    paper = style.backgroundColor;
    font = style.fontFamily;
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    airRatio = dpr;
    airCanvas.width = Math.round(width * dpr);
    airCanvas.height = Math.round(height * dpr);

    const top = title.getBoundingClientRect();
    const bottom = controls.getBoundingClientRect();
    text = { right: top.right, bottom: top.bottom, controls: bottom.top };
    // 넓은 화면은 글자가 왼쪽에, 세로 화면은 위아래에, 눕힌 휴대폰은 왼쪽과 오른쪽 아래에 놓인다.
    layout = width >= 1024 ? "wide" : bottom.left >= top.right ? "flat" : "tall";

    lens = {
      focus: scene?.focus ?? lens.focus,
      x: layout === "tall" ? width / 2 : width * 0.7,
      y:
        layout === "wide"
          ? height * 0.46
          : layout === "tall"
            ? (text.bottom + text.controls) / 2
            : text.controls / 2,
      zoom: 1.35 + Math.min(width, 1700) / 700,
      depth: Math.max(1100, height * 1.6),
    };

    // 화면 네 귀퉁이를 바닥으로 되짚어, 화면을 빈틈없이 덮는 크기를 구한다. 위쪽(먼 쪽)이 가장 넓다.
    const { depth } = lens;
    const reach = (y: number) => (y * depth) / (depth * COS + y * SIN);
    const [far, near] = [reach(-lens.y), reach(height - lens.y)];
    const shrink = depth / (depth - far * SIN);
    sheet = { left: -lens.x / shrink, top: far, width: width / shrink, height: near - far };
    // 가까운 쪽은 확대되어 보이므로 조금 촘촘히 그리되, 캔버스가 지나치게 커지지 않게 한다.
    floorRatio = Math.min(dpr * 1.25, Math.sqrt(9e6 / (sheet.width * sheet.height)));
    groundCanvas.width = Math.round(sheet.width * floorRatio);
    groundCanvas.height = Math.round(sheet.height * floorRatio);
    Object.assign(groundCanvas.style, {
      left: `${lens.x + sheet.left}px`,
      top: `${lens.y + sheet.top}px`,
      width: `${sheet.width}px`,
      height: `${sheet.height}px`,
      transformOrigin: `${-sheet.left}px ${-sheet.top}px`,
      transform: `perspective(${depth}px) rotateX(${TILT}rad)`,
    });
    maskStage();
  }

  /** 글자가 놓이는 쪽과 먼 쪽을 옅게 해서, 노선이 글자와 다투지 않게 한다. */
  function maskStage() {
    const faint = "rgb(0 0 0 / 0.1)";
    const haze = "linear-gradient(to bottom, rgb(0 0 0 / 0.2), #000 30%)";
    let mask: string;
    if (layout === "wide") {
      const end = width * 0.62;
      const from = clamp(text.right, end * 0.5, end * 0.8);
      mask = `linear-gradient(to right, ${faint} ${from}px, #000 ${end}px), ${haze}`;
    } else {
      const { right, bottom, controls: line } = text;
      const below = `#000 ${line - 40}px, ${faint} ${line + 20}px`;
      mask =
        layout === "tall"
          ? `linear-gradient(to bottom, ${faint} ${bottom - 40}px, #000 ${bottom + 50}px, ${below})`
          : `linear-gradient(to right, ${faint} ${right - 20}px, #000 ${right + 80}px), linear-gradient(to bottom, ${below})`;
    }
    stage.style.maskImage = mask;
    stage.style.maskComposite = "intersect";
  }

  /** 지도 위의 점이 화면 어디에 보이는지. 바닥 캔버스의 CSS 변환과 같은 계산이다. */
  function project(p: Point): Projected {
    const { focus, zoom, depth } = lens;
    const y = (p.y - focus.y) * zoom;
    const away = depth - y * SIN;
    const scale = depth / away;
    return {
      x: lens.x + (p.x - focus.x) * zoom * scale,
      y: lens.y + y * COS * scale,
      scale,
      ahead: away > depth * 0.2,
    };
  }

  /** 작은 화면에서도 열차로 보이도록 최소 크기를 둔다. */
  const trainSize = () => Math.max(1, 18 / (9 * lens.zoom));

  /** 이 점에 열차를 두면 조금이라도 화면에 보이는지. */
  function inView(p: Point) {
    const q = project(p);
    const margin = TRAIN.length * trainSize() * lens.zoom * q.scale * 0.7;
    return (
      q.ahead &&
      q.x > -margin &&
      q.x < width + margin &&
      q.y > -margin &&
      q.y < height + margin
    );
  }

  /** 선로가 화면 안으로 들어오는 자리들. room은 그 바깥에 숨어 있는 선로 길이다. */
  function findEntries(track: Track) {
    const { samples, loop } = track;
    const visible = samples.map(inView);
    const count = samples.length;
    const entries: { at: number; direction: 1 | -1; room: number }[] = [];
    const add = (from: number, direction: 1 | -1) => {
      let hidden = 0;
      for (let i = from; hidden < count; i -= direction) {
        const index = loop ? (i + count) % count : i;
        if (index < 0 || index >= count || visible[index]) break;
        hidden++;
      }
      entries.push({ at: from * SAMPLE, direction, room: (hidden - 1) * SAMPLE });
    };
    for (let i = 0; i < (loop ? count : count - 1); i++) {
      const next = (i + 1) % count;
      if (!visible[i] && visible[next]) add(i, 1);
      if (visible[i] && !visible[next]) add(next, -1);
    }
    return { entries, visible: visible.filter(Boolean).length * SAMPLE };
  }

  /** 열차를 화면 밖 선로에 놓는다. 놓을 자리가 없으면 false. */
  function sendIn(train: Train, now: number) {
    const { track } = train;
    const { entries } = findEntries(track);
    const start = Math.floor(Math.random() * entries.length);
    for (let i = 0; i < entries.length; i++) {
      const { at, direction, room } = entries[(start + i) % entries.length];
      const back = Math.min(room, Math.random() * 60);
      const place = (at - direction * back + track.length) % track.length;
      const taken = trains.some(
        (other) =>
          other !== train && other.track === track && Math.abs(other.at - place) < HEADWAY,
      );
      if (taken) continue;
      Object.assign(train, {
        at: place,
        direction,
        facing: direction,
        side: null,
        speed: TOP_SPEED,
        waitUntil: now + Math.random() * 1.5,
        hiddenFrom: now,
      });
      return true;
    }
    return false;
  }

  /** 노선이 다 펼쳐지면 열차를 들여보낸다. 통째로 보이는 짧은 노선은 숨을 곳이 없어 비워 둔다. */
  function launch(now: number) {
    trains = [];
    for (const track of scene!.tracks) {
      if (track.length < 150) continue;
      const { visible } = findEntries(track);
      if (visible === 0) continue;
      const count = clamp(Math.round(visible / 230), 1, 3);
      for (let i = 0; i < count; i++) {
        const direction = i % 2 ? -1 : 1;
        const train: Train = {
          track,
          at: ((i + 0.3 + Math.random() * 0.4) / count) * track.length,
          direction,
          facing: direction,
          side: null,
          speed: 0,
          waitUntil: 0,
          hiddenFrom: null,
          bornAt: -Infinity,
        };
        // 멈춘 화면에서는 들어오는 모습이 없으므로 처음부터 선로 위에 둔다.
        if (still.matches) trains.push(train);
        else if (sendIn(train, now)) trains.push(train);
      }
    }
    if (trains.length > 0) return;
    // 아주 큰 화면이라 모든 선로가 통째로 보이면, 가장 긴 노선의 종점에서 서서히 나타난다.
    const track = scene!.tracks.reduce((a, b) => (b.length > a.length ? b : a));
    trains.push({
      track,
      at: 0,
      direction: 1,
      facing: 1,
      side: null,
      speed: 0,
      waitUntil: now + 1,
      hiddenFrom: null,
      bornAt: now,
    });
  }

  /** 같은 선로를 같은 방향으로 가는 바로 앞 열차까지의 거리. */
  function distanceToNext(train: Train) {
    const { track, direction } = train;
    let nearest = Infinity;
    for (const other of trains) {
      if (other === train || other.track !== track || other.direction !== direction) continue;
      let gap = (other.at - train.at) * direction;
      if (track.loop && gap < 0) gap += track.length;
      if (gap > 0) nearest = Math.min(nearest, gap);
    }
    return nearest;
  }

  function move(train: Train, dt: number, now: number) {
    const { track, direction } = train;

    // 화면을 벗어난 열차는 잠시 뒤 다른 쪽 화면 밖에서 다시 들어온다.
    if (inView(pointAt(track, train.at))) train.hiddenFrom = null;
    else {
      train.hiddenFrom ??= now;
      if (now - train.hiddenFrom > 6 && sendIn(train, now)) return;
    }

    train.facing += clamp(direction - train.facing, -dt * 3, dt * 3);
    if (now < train.waitUntil) return;
    const ahead = track.stops
      .map((stop) => {
        let gap = (stop.at - train.at) * direction;
        if (track.loop && gap <= 0.5) gap += track.length;
        return { stop, gap };
      })
      .filter(({ gap }) => gap > 0.5)
      .sort((a, b) => a.gap - b.gap)[0];
    const end = track.loop ? Infinity : direction > 0 ? track.length - train.at : train.at;
    const gap = Math.min(ahead?.gap ?? Infinity, end);

    train.speed = Math.min(
      TOP_SPEED,
      train.speed + ACCELERATION * dt,
      Math.sqrt(2 * ACCELERATION * Math.max(gap, 0)) + 2,
      Math.sqrt(2 * ACCELERATION * Math.max(distanceToNext(train) - HEADWAY, 0)),
    );
    const step = train.speed * dt;
    if (step < gap - 0.4) {
      train.at += step * direction;
      if (track.loop) train.at = (train.at + track.length) % track.length;
      return;
    }
    train.speed = 0;
    train.waitUntil = now + 0.9 + Math.random() * 0.5;
    if (ahead && ahead.gap <= end) {
      train.at = ahead.stop.at;
      const { station } = ahead.stop;
      if (now - station.arrivedAt > NAME_SECONDS) station.arrivedAt = now;
    }
    if (end <= (ahead?.gap ?? Infinity) + 1) train.direction = direction > 0 ? -1 : 1;
  }

  function pointAt(track: Track, at: number) {
    const i = clamp(at / SAMPLE, 0, track.samples.length - 1);
    const a = track.samples[Math.floor(i)];
    const b = track.samples[Math.min(Math.floor(i) + 1, track.samples.length - 1)];
    const f = i - Math.floor(i);
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  }

  function tracePolygon(points: Point[]) {
    air.beginPath();
    points.forEach((p, i) => (i ? air.lineTo(p.x, p.y) : air.moveTo(p.x, p.y)));
    air.closePath();
  }

  /** 열차 모양은 눕히지 않는다. 선로가 화면에서 뻗는 방향과 원근 배율만 따른다. */
  function drawTrain(train: Train, now: number, dt: number, alpha: number) {
    const { track, at, facing, bornAt } = train;
    const size = trainSize();
    const half = (TRAIN.length / 2) * size;
    const middle = track.loop ? at : clamp(at, half, track.length - half);
    const on = (d: number) =>
      project(pointAt(track, track.loop ? (d + track.length) % track.length : d));
    const [p, a, b] = [on(middle), on(middle - half * 0.6), on(middle + half * 0.6)];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    // 창문이 있는 옆면은 화면 아래쪽을 향한다. 세로에 가까운 선로에서는 보이던 쪽을 유지한다.
    const lean = Math.cos(angle);
    const wanted = Math.sign(Math.abs(lean) < 0.12 && train.side ? train.side : lean) || 1;
    const side = train.side ?? wanted;
    train.side = side + clamp(wanted - side, -dt * 5, dt * 5);
    const shape = shapeTrain(facing, side);
    const body = new Path2D(shape.body);
    const unit = size * lens.zoom * p.scale;

    air.save();
    const opacity = alpha * clamp((now - bornAt) / 0.8, 0, 1);
    air.globalAlpha = opacity;
    air.translate(p.x, p.y);
    air.rotate(angle);
    // 진행 방향 오른쪽으로 조금 비켜 달려서, 마주 오는 열차와 비껴간다.
    air.translate(0, 3 * unit * facing);
    air.scale(unit, unit);
    air.fillStyle = "rgb(0 0 0 / 0.1)";
    air.translate(0, (TRAIN.side + 1.2) * side);
    air.fill(body);
    air.fillStyle = track.color;
    air.translate(0, -1.2 * side);
    air.fill(body);
    air.translate(0, -TRAIN.side * side);
    // 밝은 바탕에서도 흰 차체의 윤곽이 보이게 한다.
    air.lineWidth = 0.5;
    air.strokeStyle = "rgb(0 0 0 / 0.16)";
    air.stroke(body);
    air.fillStyle = "#fff";
    air.fill(body);
    air.fillStyle = track.color;
    air.fill(new Path2D(shape.band));
    air.fillStyle = TRAIN.glassColor;
    for (const glass of shape.glass) {
      air.globalAlpha = opacity * glass.opacity;
      air.fill(new Path2D(glass.path));
    }
    air.restore();
  }

  function drawBadge(badge: Badge, pop: number) {
    floor.save();
    floor.translate(badge.x, badge.y);
    floor.scale(pop, pop);
    floor.translate(-badge.x, -badge.y);
    floor.fillStyle = badge.color;
    floor.fill(badge.path);
    floor.fillStyle = "#fff";
    for (const glyph of badge.glyphs) floor.fill(glyph);
    const longest = Math.max(0, ...badge.rows.map((row) => row.length));
    const size = badge.rows.length > 1 ? 8 : longest > 2 ? 7.5 : longest > 1 ? 10 : 13;
    floor.font = `700 ${size}px ${font}`;
    floor.textAlign = "center";
    badge.rows.forEach((row, i) => {
      const offset = (i - (badge.rows.length - 1) / 2) * 8.6;
      floor.fillText(row, badge.x, badge.y + size * 0.36 + offset);
    });
    floor.restore();
  }

  /**
   * 바닥을 눕히면 가로로 뻗은 획만 얇아진다. 눌러 둔 도형(pressed)을 되늘려 그으면
   * 붓이 그만큼 세로로 길어져서, 눕힌 뒤에는 어느 방향이든 굵기가 같다.
   */
  function strokeEven(pressed: Path2D, squash: number) {
    floor.save();
    floor.scale(1, 1 / squash);
    floor.stroke(pressed);
    floor.restore();
  }

  function drawStation(station: Station, capsule: Path2D, pop: number) {
    floor.save();
    floor.translate(station.x, station.y);
    floor.scale(pop, pop);
    floor.translate(-station.x, -station.y);
    floor.lineWidth = 2.4;
    floor.strokeStyle = ink;
    const squash = COS * project(station).scale;
    strokeEven(stretch(capsule, squash), squash);
    floor.fillStyle = paper;
    floor.fill(capsule);
    for (const dot of station.dots) {
      floor.fillStyle = dot.color;
      floor.fill(dot.path);
    }
    floor.restore();
  }

  /** 초점에서 radius 안쪽까지 펼쳐진 노선도를 바닥에 그린다. */
  function drawFloor(radius: number) {
    floor.setTransform(1, 0, 0, 1, 0, 0);
    floor.clearRect(0, 0, groundCanvas.width, groundCanvas.height);
    if (!scene || radius <= 0) return;
    const { focus, zoom } = lens;
    floor.scale(floorRatio, floorRatio);
    floor.translate(-sheet.left, -sheet.top);
    floor.scale(zoom, zoom);
    floor.translate(-focus.x, -focus.y);

    for (const track of scene.tracks) {
      if (radius !== Infinity) {
        const along = (at: number) =>
          track.pressed[clamp(Math.round(at / SAMPLE), 0, track.pressed.length - 1)];
        const from = along(track.origin - radius);
        floor.setLineDash([along(track.origin + radius) - from, track.length + 1]);
        floor.lineDashOffset = -from;
      }
      floor.lineWidth = track.width;
      floor.strokeStyle = track.color;
      strokeEven(track.path, COS);
      floor.setLineDash([]);
    }

    floor.fillStyle = paper;
    for (const mark of scene.marks) {
      if (distance(mark, focus) < radius) floor.fill(mark.path);
    }
    const popOf = (p: Point) =>
      radius === Infinity ? 1 : easeOutBack(clamp((radius - distance(p, focus)) / 45, 0, 1));
    for (const badge of scene.badges) {
      const pop = popOf(badge);
      if (pop > 0) drawBadge(badge, pop);
    }
    for (const station of scene.stations) {
      const pop = popOf(station);
      if (pop > 0 && station.capsule) drawStation(station, station.capsule, pop);
    }
  }

  /** 제목이나 조작부와 겹치지 않는 자리인지. 역명은 이런 곳에만 적는다. */
  function isClear({ x, y }: Point) {
    if (layout === "wide") return x > width * 0.5;
    if (layout === "flat") return x > text.right && y < text.controls - 20;
    return y > text.bottom && y < text.controls - 20;
  }

  /** 열차가 서면 역에서 동그라미가 퍼지고, 역명이 타자 치듯 나타난다. */
  function drawArrival(station: Station, now: number) {
    const since = now - station.arrivedAt;
    if (since > NAME_SECONDS || !project(station).ahead) return;

    if (since < 0.9) {
      const t = since / 0.9;
      const ring = Array.from({ length: 32 }, (_, i) => {
        const angle = (i / 32) * Math.PI * 2;
        const r = 8 + 14 * (1 - (1 - t) ** 3);
        return project({ x: station.x + Math.cos(angle) * r, y: station.y + Math.sin(angle) * r });
      });
      air.globalAlpha = 0.5 * (1 - t);
      air.lineWidth = 3;
      air.strokeStyle = ink;
      tracePolygon(ring);
      air.stroke();
    }

    if (!station.label) return;
    const { x, y, align } = station.label;
    const middle = project({ x, y: y - 3.7 });
    if (!isClear(middle)) return;
    const size = 10.5 * lens.zoom * middle.scale;
    const typed = station.name.slice(0, Math.ceil(since / 0.11));
    air.globalAlpha = clamp((NAME_SECONDS - since) / 0.4, 0, 1);
    air.font = `700 ${size}px ${font}`;
    air.textAlign = align;
    air.lineJoin = "round";
    air.lineWidth = size * 0.32;
    air.strokeStyle = paper;
    air.strokeText(typed, middle.x, middle.y + size * 0.35);
    air.fillStyle = ink;
    air.fillText(typed, middle.x, middle.y + size * 0.35);
  }

  function drawAir(now: number, dt: number, alpha: number) {
    air.setTransform(airRatio, 0, 0, airRatio, 0, 0);
    air.clearRect(0, 0, width, height);
    if (!scene || !settled || alpha <= 0) return;
    if (alpha === 1) for (const station of scene.stations) drawArrival(station, now);
    trains
      .map((train) => ({ train, spot: pointAt(train.track, train.at) }))
      .filter(({ spot }) => inView(spot))
      .sort((a, b) => a.spot.y - b.spot.y)
      .forEach(({ train }) => drawTrain(train, now, dt, alpha));
    air.globalAlpha = 1;
  }

  function draw(now: number, dt: number, force = false) {
    if (!scene) {
      if (force) drawFloor(0);
      return;
    }
    const grown = still.matches ? 1 : easeInOut(clamp((now - revealFrom) / REVEAL_SECONDS, 0, 1));
    const kept = hideFrom === null ? 1 : 1 - clamp((now - hideFrom) / HIDE_SECONDS, 0, 1);
    const reach = Math.hypot(sheet.width, sheet.height) / lens.zoom;
    const done = grown === 1 && kept === 1;

    if (done && !settled) {
      settled = true;
      launch(now);
      force = true;
    }
    if (!done || force) drawFloor(done ? Infinity : reach * grown * kept ** 2);
    if (dt > 0 && settled && kept === 1) for (const train of trains) move(train, dt, now);
    drawAir(now, dt, kept);
  }

  function tick() {
    frame = requestAnimationFrame(tick);
    const now = seconds();
    // 다른 탭에 다녀오면 간격이 크게 벌어진다. 열차가 순간이동하지 않게 자른다.
    const dt = Math.min(now - last, 0.05);
    last = now;
    draw(now, dt);
  }

  function refresh() {
    readTheme();
    resize();
    draw(seconds(), 0, true);
  }

  function play() {
    cancelAnimationFrame(frame);
    refresh();
    if (still.matches) return;
    last = seconds();
    tick();
  }

  const resized = new ResizeObserver(refresh);
  resized.observe(stage);
  const themed = new MutationObserver(refresh);
  themed.observe(document.documentElement, { attributeFilter: ["class"] });
  still.addEventListener("change", play);
  play();

  return {
    async show(id: RegionId) {
      wanted = id;
      const leaving = scene !== null && !still.matches;
      if (leaving) hideFrom = seconds();
      const gone = new Promise((done) => setTimeout(done, leaving ? HIDE_SECONDS * 1000 : 0));
      try {
        const [doc] = await Promise.all([loadDrawing(id), gone]);
        if (disposed || wanted !== id) return;
        scene = buildScene(id, doc);
      } catch {
        // 배경은 장식이라, 못 불러와도 화면은 그대로 쓸 수 있다.
        return;
      }
      settled = false;
      trains = [];
      hideFrom = null;
      revealFrom = seconds();
      refresh();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      resized.disconnect();
      themed.disconnect();
      still.removeEventListener("change", play);
    },
  };
}
