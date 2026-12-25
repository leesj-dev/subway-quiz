import { memo, useEffect, useRef } from "react";
import { Check, ChevronDown, LayoutGrid } from "lucide-react";

import type { LineMeta } from "@/lib/data/generated";
import { LineSymbol } from "@/components/LineSymbol";
import { cn } from "@/lib/utils";

type PickerProps = {
  lines: LineMeta[];
  selected: string | null;
  solvedByLine: Record<string, number>;
  disabled?: boolean;
  onSelect: (line: string | null) => void;
  className?: string;
};

/** 한 줄에 다 들어가는 노선 수. 이보다 많으면 옆으로 밀거나 펼쳐서 고른다. */
export const RAIL_FITS = 7;

/** 노선 버튼이자 노선별 진행률. 고른 노선은 그 색을 옅게 깔고, 맞힌 만큼 아래 막대가 찬다. 다 맞히면 체크가 붙는다. */
function LineButton({
  line,
  active,
  solved,
  disabled,
  onSelect,
  className,
}: {
  line: LineMeta;
  active: boolean;
  solved: number;
  disabled?: boolean;
  onSelect: (line: string | null) => void;
  className?: string;
}) {
  const complete = solved >= line.stationCount;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      aria-label={`${line.id} ${solved}/${line.stationCount}${complete ? " 완성" : ""}`}
      title={`${line.id} ${solved}/${line.stationCount}`}
      // 입력칸에서 포커스를 뺏지 않는다. 휴대폰 키보드가 내려갔다 올라오면 안 된다.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onSelect(active ? null : line.id)}
      style={active ? { backgroundColor: `${line.color}2e` } : undefined}
      className={cn(
        // 누를 때 크기를 바꾸지 않는다. 버튼이 손가락/커서 밑에서 줄어들면
        // pointerup이 버튼 밖에서 일어나 클릭이 통째로 씹힌다. 밝기만 낮춘다.
        "flex h-[52px] shrink-0 touch-manipulation flex-col items-center justify-center gap-[5px] rounded-2xl select-none",
        "transition-[background-color,filter,opacity] duration-150 active:brightness-90",
        !active && "pointer-fine:hover:bg-accent",
        "disabled:cursor-not-allowed disabled:opacity-40",
        className,
      )}
    >
      <span className="relative size-[34px] lg:size-[clamp(30px,4.8vh,38px)]">
        <LineSymbol line={line} />
        {complete ? (
          <span className="absolute -right-1.5 -bottom-1 grid size-[18px] animate-pop-in place-items-center rounded-full bg-foreground text-background ring-2 ring-background">
            <Check className="size-3" strokeWidth={3.5} />
          </span>
        ) : null}
      </span>
      <span className="relative h-1 w-7 overflow-hidden rounded-full bg-foreground/13 lg:w-8">
        <span
          className="absolute inset-0 origin-left transition-transform duration-300"
          style={{
            transform: `scaleX(${solved / line.stationCount})`,
            backgroundColor: line.color,
          }}
        />
      </span>
    </button>
  );
}

/**
 * 컴퓨터에서 왼쪽에 늘 펼쳐 두는 노선 목록.
 *
 * memo로 감싼 이유: 부모는 타이머 때문에 매초 리렌더된다. 24개 심볼 SVG를
 * 그때마다 다시 diff하면 버튼이 눌리지 않은 것처럼 느껴진다.
 */
export const LineList = memo(function LineList({
  lines,
  selected,
  solvedByLine,
  disabled,
  onSelect,
  className,
}: PickerProps) {
  return (
    <div className={cn("grid grid-cols-4 gap-0.5", className)}>
      {lines.map((line) => (
        <LineButton
          key={line.id}
          line={line}
          active={selected === line.id}
          solved={solvedByLine[line.id] ?? 0}
          disabled={disabled}
          onSelect={onSelect}
          className="lg:h-[clamp(46px,7.6vh,60px)]"
        />
      ))}
    </div>
  );
});

/**
 * 휴대폰에서 입력칸 위에 놓는 한 줄짜리 노선 목록. 옆으로 밀어서 고르고,
 * 노선이 많은 지역에서는 오른쪽 버튼으로 전체를 펼친다.
 *
 * 펼친 판은 노선도 위로 겹쳐 뜬다. 자리를 밀어내지 않으므로 노선도가 움직이지 않고,
 * 별도의 창이 아니라서 키보드도 그대로 남는다.
 */
export const LineRail = memo(function LineRail({
  lines,
  selected,
  solvedByLine,
  disabled,
  onSelect,
  expanded,
  onExpandedChange,
  className,
}: PickerProps & {
  expanded: boolean;
  onExpandedChange: (next: boolean) => void;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const expandable = lines.length > RAIL_FITS;

  // 고른 노선을 줄 가운데로 데려온다. 옆 노선이 양쪽으로 보여야 다음 것을 고르기 쉽다.
  useEffect(() => {
    const row = rowRef.current;
    const button = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !button) return;
    row.scrollTo({
      left: button.offsetLeft - (row.clientWidth - button.offsetWidth) / 2,
      behavior: "smooth",
    });
  }, [selected]);

  const buttons = (className: string) =>
    lines.map((line) => (
      <LineButton
        key={line.id}
        line={line}
        active={selected === line.id}
        solved={solvedByLine[line.id] ?? 0}
        disabled={disabled}
        onSelect={onSelect}
        className={className}
      />
    ));

  return (
    <div className={cn("relative", className)}>
      <div
        ref={rowRef}
        inert={expanded}
        className={cn(
          "relative flex touch-pan-x overflow-x-auto overscroll-x-contain px-2 [justify-content:safe_center] [scrollbar-width:none]",
          expandable && "pr-14",
        )}
      >
        {buttons("w-12")}
      </div>

      {expandable ? (
        <>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-linear-to-r from-transparent to-background to-35% pr-2.5 pl-7">
            <button
              type="button"
              aria-label="노선 모두 보기"
              aria-expanded={expanded}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onExpandedChange(true)}
              className="pointer-events-auto grid size-10 touch-manipulation place-items-center rounded-full bg-secondary active:bg-accent disabled:opacity-40"
            >
              <LayoutGrid className="size-[18px]" />
            </button>
          </div>

          <div
            inert={!expanded}
            className={cn(
              "absolute inset-x-0 bottom-0 z-10 rounded-t-3xl bg-background px-2 pt-1 ring-1 ring-foreground/10",
              // 아래 입력칸과 이어져 보이도록 옆과 아래의 선은 감춘다.
              "[clip-path:inset(-1px_0_0_0)]",
              "transition-[translate,opacity] duration-300 ease-sheet",
              !expanded && "translate-y-6 opacity-0",
            )}
          >
            <div className="flex h-11 items-center justify-between pr-0.5 pl-2.5">
              <span className="text-[15px] font-bold tracking-tight">노선</span>
              <button
                type="button"
                aria-label="접기"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onExpandedChange(false)}
                className="grid size-10 touch-manipulation place-items-center rounded-full active:bg-accent"
              >
                <ChevronDown className="size-5" />
              </button>
            </div>
            <div className="grid grid-cols-8 sm:grid-cols-12">{buttons("w-full")}</div>
          </div>
        </>
      ) : null}
    </div>
  );
});
