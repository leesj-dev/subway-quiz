"use client";

import { Slider as Base } from "@base-ui/react/slider";

import { cn } from "@/lib/utils";

export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onValueChange,
  className,
  "aria-label": ariaLabel,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onValueChange: (next: number) => void;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <Base.Root
      value={value}
      min={min}
      max={max}
      step={step}
      onValueChange={(next) => onValueChange(next as number)}
      // 서랍 안에서 옆으로 밀 때 서랍이 따라 움직이지 않게 한다.
      data-base-ui-swipe-ignore=""
      className={cn("w-full", className)}
    >
      {/* 줄은 가늘어도 손가락으로 잡을 수 있게 위아래 44px을 다 받는다. */}
      <Base.Control className="flex h-11 w-full cursor-pointer touch-none items-center select-none">
        <Base.Track className="h-1.5 w-full rounded-full bg-foreground/15">
          <Base.Indicator className="rounded-full bg-foreground" />
          <Base.Thumb
            aria-label={ariaLabel}
            className="size-5 rounded-full border-[5px] border-foreground bg-background has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
          />
        </Base.Track>
      </Base.Control>
    </Base.Root>
  );
}
