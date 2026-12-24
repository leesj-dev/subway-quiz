"use client";

import { useEffect, useMemo, useState } from "react";

import { lineOf, loadDrawing } from "@/lib/drawing";
import { REGIONS, type RegionId } from "@/lib/regions";
import { cn } from "@/lib/utils";

type Drawing = {
  region: RegionId;
  viewBox: string;
  size: number;
  paths: { line: string; d: string; thin: boolean }[];
};

/** 켠 노선만 진하게 보이는 노선도. 역은 그리지 않는다. */
export function MapPreview({
  region,
  lines,
  className,
}: {
  region: RegionId;
  lines: readonly string[];
  className?: string;
}) {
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
        setDrawing({ region, viewBox, size: Math.max(width, height), paths });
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
    </svg>
  );
}
