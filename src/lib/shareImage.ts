import type { LineMeta } from "@/lib/data/generated";
import { shapeTrain, TRAIN } from "@/lib/train";

/** 공유 이미지에 담을 내용. 역 이름은 넣지 않는다. 받아 본 사람이 할 문제를 미리 알게 된다. */
export type ShareCard = {
  /** 지역과 방식. */
  name: string;
  /** 제한시간 같은 조건. 이름과 이어 쓰지 않고 오른쪽 끝에 둔다. */
  condition: string;
  title: string;
  solved: number;
  total: number;
  record: boolean;
  lines: LineMeta[];
  solvedByLine: Record<string, number>;
  players: { name: string; color: string; score: number; isMe: boolean }[] | null;
  shares?: Record<string, { color: string; count: number }[]>;
};

const WIDTH = 1080;
const MIN_HEIGHT = 1080;
const PAD = 72;
/** 노선 막대가 시작하기까지의 높이와, 막대 아래에 주소를 적는 자리. */
const HEAD = 500;
const FOOT = 130;
const FAMILY = 'Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

/** 노선이 많으면 두 줄로 나눈다. */
export function layoutLines(count: number) {
  const columns = count > 12 ? 2 : 1;
  const rows = Math.ceil(count / columns);
  const rowHeight = Math.min(84, Math.max(62, 760 / rows));
  const height = Math.max(MIN_HEIGHT, Math.round(HEAD + rows * rowHeight + FOOT));
  return { columns, rows, rowHeight, height, top: height - FOOT - rows * rowHeight };
}

async function loadSymbol(line: LineMeta) {
  // 원이 그림 영역에 꽉 차 있어 가장자리가 잘리지 않게 조금 넓힌다.
  const [x, y, w, h] = line.viewBox.split(/\s+/).map(Number);
  const m = w * 0.02;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" ` +
    `viewBox="${x - m} ${y - m} ${w + m * 2} ${h + m * 2}">${line.symbol}</svg>`;
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  return image;
}

/** 결과를 한 장의 PNG로 그린다. 색은 지금 테마를 따른다. */
export async function drawShareImage(card: ShareCard): Promise<Blob> {
  const [symbols] = await Promise.all([
    Promise.all(card.lines.map(loadSymbol)),
    document.fonts.load(`700 40px Pretendard`, "가1"),
  ]);

  const { columns, rows, rowHeight, height, top } = layoutLines(card.lines.length);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas를 쓸 수 없습니다.");

  const css = getComputedStyle(document.documentElement);
  const paper = css.getPropertyValue("--background").trim();
  const ink = css.getPropertyValue("--foreground").trim();
  const muted = css.getPropertyValue("--muted-foreground").trim();

  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    { color = ink, align = "left" }: { color?: string; align?: CanvasTextAlign } = {},
  ) => {
    ctx.font = `700 ${size}px ${FAMILY}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(value, x, y);
    return ctx.measureText(value).width;
  };
  const pill = (x: number, y: number, w: number, h: number, color: string) => {
    if (w <= 0) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, h / 2);
    ctx.fill();
  };
  /** 폭을 넘는 이름은 줄인다. */
  const fit = (value: string, size: number, max: number) => {
    ctx.font = `700 ${size}px ${FAMILY}`;
    if (ctx.measureText(value).width <= max) return value;
    const chars = Array.from(value);
    while (chars.length > 1 && ctx.measureText(`${chars.join("")}…`).width > max) chars.pop();
    return `${chars.join("")}…`;
  };

  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, WIDTH, height);

  // ── 제목과 점수 ──────────────────────────────────────────────────────────
  text(card.name, PAD, PAD + 34, 36);
  text(card.condition, WIDTH - PAD, PAD + 34, 36, { color: muted, align: "right" });
  const scoreY = Math.round((top - 60 + 190) / 2 + 110);
  const titleWidth = text(card.title, PAD, scoreY - 210, 56);
  if (card.record) {
    pill(PAD + titleWidth + 22, scoreY - 257, 132, 56, ink);
    text("신기록", PAD + titleWidth + 88, scoreY - 218, 32, { color: paper, align: "center" });
  }
  const scoreWidth = text(String(card.solved), PAD - 8, scoreY, card.players ? 180 : 220);
  text(`/${card.total}`, PAD + scoreWidth, scoreY, 64, { color: muted });

  // ── 등수 ─────────────────────────────────────────────────────────────────
  const [listX, listW] = [620, WIDTH - PAD - 620];
  card.players?.forEach((player, i) => {
    const y = PAD + 100 + i * 54;
    if (player.isMe) pill(listX - 22, y - 38, listW + 44, 52, `${player.color}2e`);
    pill(listX, y - 23, 22, 22, player.color);
    text(fit(player.name, 32, listW - 120), listX + 38, y, 32);
    text(String(player.score), listX + listW, y, 32, { align: "right" });
  });

  // ── 노선별 막대 ──────────────────────────────────────────────────────────
  const gap = 48;
  const columnWidth = (WIDTH - PAD * 2 - gap * (columns - 1)) / columns;
  const symbol = Math.min(52, rowHeight * 0.74);
  const counts = columns === 2 ? 104 : 140;
  const { body, band, glass } = shapeTrain(1);
  card.lines.forEach((line, i) => {
    const x = PAD + Math.floor(i / rows) * (columnWidth + gap);
    const y = top + (i % rows) * rowHeight + rowHeight / 2;
    const count = card.solvedByLine[line.id] ?? 0;
    ctx.drawImage(symbols[i], x, y - symbol / 2, symbol, symbol);

    const barX = x + symbol + 18;
    const barW = columnWidth - symbol - 18 - counts;
    pill(barX, y - 7, barW, 14, `${line.color}3d`);
    const shares = card.shares?.[line.id];
    if (card.shares) {
      let at = barX;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(barX, y - 12, barW, 24, 12);
      ctx.clip();
      for (const share of shares ?? []) {
        const w = (share.count / line.stationCount) * barW;
        ctx.fillStyle = share.color;
        ctx.fillRect(at, y - 12, w, 24);
        at += w;
      }
      ctx.restore();
    } else {
      const w = (count / line.stationCount) * barW;
      pill(barX, y - 7, w, 14, line.color);
      ctx.save();
      const scale = 2.1;
      // 열차의 앞머리가 막대 끝에 온다.
      ctx.translate(Math.max(barX + 14 * scale, barX + w - 12 * scale), y);
      ctx.scale(scale, scale);
      ctx.save();
      ctx.translate(0, TRAIN.side);
      ctx.fillStyle = line.color;
      ctx.fill(new Path2D(body));
      ctx.restore();
      ctx.fillStyle = "#fff";
      ctx.fill(new Path2D(body));
      ctx.strokeStyle = "rgb(0 0 0 / 0.3)";
      ctx.lineWidth = 0.6;
      ctx.stroke(new Path2D(body));
      ctx.fillStyle = line.color;
      ctx.fill(new Path2D(band));
      ctx.fillStyle = TRAIN.glassColor;
      for (const { path, opacity } of glass) {
        ctx.globalAlpha = opacity;
        ctx.fill(new Path2D(path));
      }
      ctx.restore();
    }

    const right = x + columnWidth;
    const size = columns === 2 ? 28 : 32;
    const outOf = `/${line.stationCount}`;
    const outWidth = text(outOf, right, y + size * 0.36, size, { color: muted, align: "right" });
    text(String(count), right - outWidth, y + size * 0.36, size, { align: "right" });
  });

  // ── 주소 ─────────────────────────────────────────────────────────────────
  text("지하철 게임", PAD, height - PAD + 8, 34);
  text("subway.leesj.me", WIDTH - PAD, height - PAD + 8, 34, { color: muted, align: "right" });

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("이미지를 만들지 못했습니다."))),
      "image/png",
    ),
  );
}
