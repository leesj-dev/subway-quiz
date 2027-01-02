import { useEffect, useId, useMemo, useState } from "react";

import { lineOf, loadDrawing } from "@/lib/drawing";
import { REGIONS, type RegionId } from "@/lib/regions";
import { cn } from "@/lib/utils";

type Drawing = {
  region: RegionId;
  viewBox: string;
  size: number;
  paths: { line: string; d: string; thin: boolean }[];
  transfers: { lines: string[]; shapes: Shape[] }[];
  marks: string;
};

/** 환승역 표시의 한 조각. line이 있으면 그 호선의 색 점이다. */
type Shape = {
  tag: "path" | "rect" | "circle";
  geometry: Record<string, string>;
  line?: string;
  border: boolean;
};

const GEOMETRY = ["d", "x", "y", "width", "height", "rx", "cx", "cy", "r"];
/** 노선도 파일의 .transferBorder와 같은 색. 게임 화면처럼 테마와 상관없이 쓴다. */
const BORDER = "#2c2522";

function readShape(el: Element): Shape {
  const [kind, line] = (el.getAttribute("class") ?? "").split(" ");
  return {
    tag: el.localName as Shape["tag"],
    geometry: Object.fromEntries(
      GEOMETRY.flatMap((name) => {
        const value = el.getAttribute(name);
        return value === null ? [] : [[name, value]];
      }),
    ),
    line: kind === "fill" ? line : undefined,
    border: kind === "transferBorder",
  };
}

/**
 * 켠 노선만 진하게 보이는 노선도. 역 눈금은 설정에 따라 표시한다.
 * 노선은 환승역 표시 밑에서 서로 떨어져 끝나므로, 표시가 없으면 끊겨 보인다.
 */
export function MapPreview({
  region,
  lines,
  showMarks = false,
  className,
}: {
  region: RegionId;
  lines: readonly string[];
  showMarks?: boolean;
  className?: string;
}) {
  const marksId = useId();
  const [drawing, setDrawing] = useState<Drawing | null>(null);

  useEffect(() => {
    let stale = false;
    loadDrawing(region)
      .then((doc) => {
        if (stale) return;
        const viewBox = doc.documentElement.getAttribute("viewBox") ?? "0 0 100 100";
        const [, , width, height] = viewBox.split(" ").map(Number);
        const paths = [...doc.querySelectorAll("#lines > .line")].flatMap((group) =>
          [...group.querySelectorAll("path:not(.inner):not(.arrow)")].map((path) => ({
            line: lineOf(group)[0],
            d: path.getAttribute("d") ?? "",
            thin: path.classList.contains("thin"),
          })),
        );
        const transfers = [...doc.querySelectorAll("#transfers > .transfer")].map((group) => {
          const shapes = [...group.children].map(readShape);
          return { shapes, lines: shapes.flatMap(({ line }) => line ?? []) };
        });
        // 각 눈금은 절대 좌표 M으로 시작하므로 하나의 경로로 합칠 수 있다.
        const marks = [...doc.querySelectorAll("#marks .mark")]
          .map((mark) => mark.getAttribute("d"))
          .join(" ");
        setDrawing({ region, viewBox, size: Math.max(width, height), paths, transfers, marks });
      })
      // 꾸밈일 뿐이라 받지 못해도 설정은 그대로 할 수 있다.
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [region]);

  const colors = useMemo(
    () => new Map(REGIONS[region].lines.map((l) => [l.id, l.color])),
    [region],
  );

  if (drawing?.region !== region) return <div aria-hidden className={className} />;

  return (
    <svg
      key={region}
      viewBox={drawing.viewBox}
      aria-hidden
      fill="none"
      className={cn("overflow-visible", className)}
    >
      {drawing.paths.map(({ line, d, thin }, i) => (
        <path
          key={i}
          d={d}
          pathLength={1}
          stroke={colors.get(line)}
          strokeWidth={drawing.size * (thin ? 0.0027 : 0.0053)}
          className={cn(
            "animate-draw transition-opacity duration-300",
            !lines.includes(line) && "opacity-10",
          )}
        />
      ))}
      <g className="animate-appear">
        {/* 눈금은 선 밖으로 조금 나와 있다. 선택한 선로와 겹치는 부분만 칠한다. */}
        {showMarks && lines.length > 0 && (
          <>
            <clipPath id={marksId}>
              <path d={drawing.marks} />
            </clipPath>
            <g clipPath={`url(#${marksId})`} stroke="#fff">
              {drawing.paths.map(({ line, d, thin }, i) =>
                lines.includes(line) ? (
                  <path key={i} d={d} strokeWidth={thin ? 2.4 : 4.8} />
                ) : null,
              )}
            </g>
          </>
        )}
        {drawing.transfers.map((transfer, i) => (
          <g
            key={i}
            className={cn(
              "transition-opacity duration-300",
              !transfer.lines.some((line) => lines.includes(line)) && "opacity-10",
            )}
          >
            {transfer.shapes.map(({ tag: Tag, geometry, line, border }, j) => (
              <Tag
                key={j}
                {...geometry}
                // 테두리가 수도권은 면(path), 나머지 지역은 선(rect)으로 그려져 있다.
                {...(border && Tag !== "path"
                  ? { stroke: BORDER, strokeWidth: 1.8 }
                  : { fill: border ? BORDER : line ? colors.get(line) : "#fff" })}
                className={cn(
                  "transition-opacity duration-300",
                  line && !lines.includes(line) && "opacity-10",
                )}
              />
            ))}
          </g>
        ))}
      </g>
    </svg>
  );
}
