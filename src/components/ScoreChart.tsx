import { useLayoutEffect, useRef, useState } from "react";

import { bestSoFar, type Play } from "@/lib/plays";
import { cn } from "@/lib/utils";

const HEIGHT = 220;
const PAD = { top: 12, right: 14, bottom: 26, left: 34 };

/** 눈금 간격. 1, 2, 5의 열 배수 가운데 눈금이 네댓 개 나오는 것. */
function tickStep(span: number) {
  const raw = Math.max(1, span / 4);
  const unit = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((n) => n * unit).find((step) => step >= raw) ?? raw;
}

const dayOf = (at: number) =>
  new Date(at).toLocaleDateString("ko-KR", { year: "2-digit", month: "numeric", day: "numeric" });

/**
 * 같은 구성으로 한 두 판 이상의 점수. 선은 그때까지의 최고기록, 점은 판 하나다.
 *
 * 가로는 날짜가 아니라 판의 순서다. 하루에 몰아서 하는 게임이라 날짜로 놓으면
 * 점이 한곳에 뭉친다.
 */
export function ScoreChart({ plays, best, total }: { plays: Play[]; best: number; total: number }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => setWidth(box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const bests = bestSoFar(plays);
  const last = plays.length - 1;
  const start = plays[0].before || plays[0].score;
  const top = bests[last].best;
  const bottom = Math.min(start, ...plays.map(({ score }) => score));
  const step = tickStep(top - bottom);
  const low = Math.max(0, Math.floor(bottom / step) * step - (bottom % step === 0 ? step : 0));
  const high = Math.max(low + step, Math.min(total, Math.ceil((top + step / 4) / step) * step));
  const ticks: number[] = [];
  for (let at = low; at <= high; at += step) ticks.push(at);

  const right = width - PAD.right;
  const floor = HEIGHT - PAD.bottom;
  const x = (i: number) => PAD.left + 8 + (i / last) * (right - PAD.left - 8);
  const y = (score: number) => floor - ((score - low) / (high - low)) * (floor - PAD.top);

  const line = `M${x(0)} ${y(start)}` + bests.map(({ best }, i) => `H${x(i)}V${y(best)}`).join("");
  const dense = plays.length > 80;

  const shown = picked === null ? last : Math.min(picked, last);
  const point = (e: React.PointerEvent) => {
    const at = e.clientX - (boxRef.current?.getBoundingClientRect().left ?? 0);
    const ratio = (at - x(0)) / (x(last) - x(0));
    setPicked(Math.max(0, Math.min(last, Math.round(ratio * last))));
  };

  return (
    <div>
      <div className="tnum flex items-end justify-between gap-3 font-bold">
        <p className="flex items-baseline">
          <span className="text-[52px] leading-[0.85] tracking-[-0.045em]">{best}</span>
          <span className="ml-1 text-lg leading-none tracking-tight text-muted-foreground">
            /{total}
          </span>
        </p>
        <p className="text-right text-[15px] leading-snug tracking-tight">
          <span className="block text-sm font-normal text-muted-foreground">
            {picked === null ? "마지막 판" : dayOf(plays[shown].at)}
          </span>
          {bests[shown].record ? "신기록 " : ""}
          {plays[shown].score}역
        </p>
      </div>
      <div
        ref={boxRef}
        className="mt-5 touch-pan-y select-none"
        style={{ height: HEIGHT }}
        onPointerDown={point}
        onPointerMove={point}
        onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(null)}
      >
        {width > 0 ? (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`${plays.length}판의 점수. 처음 ${plays[0].score}역, 최고 ${top}역, 마지막 ${plays[last].score}역`}
            className="block overflow-visible"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  x2={right}
                  y1={y(tick)}
                  y2={y(tick)}
                  className="stroke-border"
                />
                <text
                  x={PAD.left - 8}
                  y={y(tick)}
                  dy="0.35em"
                  textAnchor="end"
                  className="tnum fill-muted-foreground text-[12px]"
                >
                  {tick}
                </text>
              </g>
            ))}
            {picked !== null ? (
              <line
                x1={x(shown)}
                x2={x(shown)}
                y1={PAD.top}
                y2={floor}
                className="stroke-muted-foreground"
              />
            ) : null}
            <path
              d={line}
              fill="none"
              strokeWidth={2}
              strokeLinejoin="round"
              className="stroke-foreground"
            />
            {plays.map((play, i) => (
              <circle
                key={play.id}
                cx={x(i)}
                cy={y(play.score)}
                r={(dense ? 2.5 : 4) + (i === shown && picked !== null ? 1.5 : 0)}
                strokeWidth={dense ? 0 : 2}
                className={cn(
                  "stroke-card",
                  bests[i].record
                    ? "fill-foreground"
                    : "fill-[color-mix(in_oklab,var(--muted-foreground)_60%,var(--card))]",
                )}
              />
            ))}
            {[0, last].map((i) => (
              <text
                key={i}
                x={i === 0 ? PAD.left : right}
                y={HEIGHT - 6}
                textAnchor={i === 0 ? "start" : "end"}
                className="tnum fill-muted-foreground text-[12px]"
              >
                {dayOf(plays[i].at)}
              </text>
            ))}
          </svg>
        ) : null}
      </div>
    </div>
  );
}
