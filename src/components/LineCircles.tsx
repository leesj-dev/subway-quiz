"use client";

import { memo, useEffect, useRef } from "react";

import type { LineMeta } from "@/lib/data/generated";
import { LineSymbol } from "@/components/LineSymbol";
import { cn } from "@/lib/utils";

/** 휴대폰에서 한 줄에 놓을 개수. 적은 노선이 한쪽에 몰리거나 한 개만 떨어지지 않게 한다. */
function columnsFor(count: number) {
  if (count <= 6) return count;
  if (count <= 8) return 4;
  if (count <= 10) return 5;
  return 6;
}

/**
 * 노선 선택 버튼이자 노선별 진행률. 눌러서 켜고, 다시 눌러 끈다.
 * 고른 노선은 그 노선 색을 옅게 깔고, 맞힌 만큼 아래 막대가 찬다.
 *
 * memo로 감싼 이유: 부모는 타이머 때문에 매초 리렌더된다. 24개 심볼 SVG를
 * 그때마다 다시 diff하면 버튼이 눌리지 않은 것처럼 느껴진다.
 */
export const LineCircles = memo(function LineCircles({
  lines,
  selected,
  solvedByLine,
  disabled,
  compact,
  onSelect,
  className,
}: {
  lines: LineMeta[];
  selected: string | null;
  solvedByLine: Record<string, number>;
  disabled?: boolean;
  /** 휴대폰에서 키보드가 올라와 자리가 없을 때. 한 줄로 늘어놓고 옆으로 민다. */
  compact?: boolean;
  onSelect: (line: string | null) => void;
  className?: string;
}) {
  const rowRef = useRef<HTMLDivElement>(null);

  // 한 줄로 줄었을 때 고른 노선이 화면 밖에 있으면 앞으로 데려온다.
  useEffect(() => {
    const row = rowRef.current;
    const button = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!compact || !row || !button) return;
    const left = button.getBoundingClientRect().left - row.getBoundingClientRect().left;
    row.scrollTo({ left: row.scrollLeft + left - 12 });
  }, [compact, selected]);

  return (
    <div
      ref={rowRef}
      style={{ "--cols": columnsFor(lines.length) } as React.CSSProperties}
      className={cn(
        "lg:flex lg:flex-wrap lg:gap-x-1 lg:gap-y-0.5",
        compact
          ? "flex gap-0.5 overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
          : "grid grid-cols-[repeat(var(--cols),58px)] justify-around gap-y-px sm:flex sm:flex-wrap sm:justify-center sm:gap-1 lg:justify-start",
        className,
      )}
    >
      {lines.map((line) => {
        const active = selected === line.id;
        const solved = solvedByLine[line.id] ?? 0;
        return (
          <button
            key={line.id}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            aria-label={`${line.id} ${solved}/${line.stationCount}`}
            title={`${line.id} ${solved}/${line.stationCount}`}
            // 입력칸에서 포커스를 뺏지 않는다. 휴대폰 키보드가 내려갔다 올라오면 안 된다.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onSelect(active ? null : line.id)}
            style={active ? { backgroundColor: `${line.color}2e` } : undefined}
            className={cn(
              // 누를 때 크기를 바꾸지 않는다. 버튼이 손가락/커서 밑에서 줄어들면
              // pointerup이 버튼 밖에서 일어나 클릭이 통째로 씹힌다. 밝기만 낮춘다.
              "flex h-16 w-[58px] shrink-0 touch-manipulation flex-col items-center justify-center gap-1.5 rounded-[18px]",
              "transition-[background-color,filter,opacity] duration-150 active:brightness-90",
              "lg:h-[clamp(46px,8.6vh,73px)] lg:w-16",
              !active && "hover:bg-accent",
              "disabled:cursor-not-allowed disabled:opacity-40",
            )}
          >
            <span className="size-[43px] lg:size-[clamp(32px,5.75vh,46px)]">
              <LineSymbol line={line} />
            </span>
            <span className="relative h-[5px] w-[39px] overflow-hidden rounded-full bg-foreground/13 lg:w-[42px]">
              <span
                className="absolute inset-y-0 left-0 transition-[width] duration-300"
                style={{
                  width: `${(solved / line.stationCount) * 100}%`,
                  backgroundColor: line.color,
                }}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
});
