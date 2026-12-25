import * as React from "react";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
};

/** 고른 칸 밑에 깔리는 바탕을 그 칸으로 미끄러뜨린다. 칸마다 폭이 달라 직접 잰다. */
function useThumb(value: string | null) {
  const thumbRef = React.useRef<HTMLSpanElement>(null);

  React.useLayoutEffect(() => {
    const thumb = thumbRef.current;
    const group = thumb?.parentElement;
    if (!thumb || !group) return;

    const place = (slide: boolean) => {
      const target = group.querySelector<HTMLElement>("[data-pressed]");
      if (!target) {
        thumb.style.opacity = "0";
        return;
      }
      // 숨어 있었거나 화면 크기만 바뀐 때는 미끄러지지 않고 바로 그 자리에 놓는다.
      const jump = !slide || thumb.style.opacity !== "1";
      if (jump) thumb.style.transition = "none";
      thumb.style.transform = `translateX(${target.offsetLeft}px)`;
      thumb.style.width = `${target.offsetWidth}px`;
      thumb.style.opacity = "1";
      if (jump) {
        thumb.getBoundingClientRect(); // 바뀐 자리를 여기서 확정한다
        thumb.style.transition = "";
      }
    };

    place(true);
    let first = true;
    const resized = new ResizeObserver(() => {
      // 관찰을 시작하자마자 한 번 불리는데, 이때 다시 놓으면 막 시작한 움직임이 끊긴다.
      if (first) first = false;
      else place(false);
    });
    resized.observe(group);
    return () => resized.disconnect();
  }, [value]);

  return thumbRef;
}

/**
 * 알약 모양 선택 줄. 고른 것이 없으면(null) 아무것도 눌리지 않은 상태로 둔다.
 * onClear를 주면 고른 것을 다시 눌러 끌 수 있다.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  onClear,
  className,
  "aria-label": ariaLabel,
}: {
  value: T | null;
  options: readonly SegmentedOption<T>[];
  onChange: (next: T) => void;
  onClear?: () => void;
  className?: string;
  "aria-label"?: string;
}) {
  const thumbRef = useThumb(value);

  return (
    <ToggleGroup
      aria-label={ariaLabel}
      value={value === null ? [] : [value]}
      onValueChange={([next]) => (next === undefined ? onClear?.() : onChange(next))}
      className={cn("relative flex w-full gap-0.5 rounded-full bg-secondary p-[3px]", className)}
    >
      <span
        ref={thumbRef}
        aria-hidden
        className="absolute top-[3px] left-0 h-[38px] rounded-full bg-card opacity-0 transition-[transform,width] duration-250 ease-[cubic-bezier(0.3,0.9,0.3,1)] dark:bg-foreground/20"
      />
      {options.map((opt) => (
        <Toggle
          key={opt.value}
          value={opt.value}
          className={cn(
            "relative h-[38px] grow touch-manipulation rounded-full px-3 text-[15px] font-bold tracking-tight whitespace-nowrap select-none",
            "text-muted-foreground transition-colors duration-150 hover:text-foreground",
            "data-pressed:text-foreground",
          )}
        >
          {opt.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
