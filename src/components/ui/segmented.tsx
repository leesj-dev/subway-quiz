"use client";

import * as React from "react";
import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
};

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
  return (
    <ToggleGroup
      aria-label={ariaLabel}
      value={value === null ? [] : [value]}
      onValueChange={([next]) => (next === undefined ? onClear?.() : onChange(next as T))}
      className={cn("flex w-full gap-0.5 rounded-full bg-secondary p-[3px]", className)}
    >
      {options.map((opt) => (
        <Toggle
          key={opt.value}
          value={opt.value}
          className={cn(
            "h-[38px] grow touch-manipulation rounded-full px-3 text-[15px] font-bold tracking-tight whitespace-nowrap select-none",
            "text-muted-foreground transition-colors duration-150 hover:text-foreground",
            "data-pressed:bg-card data-pressed:text-foreground dark:data-pressed:bg-foreground/20",
          )}
        >
          {opt.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
