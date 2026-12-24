"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  label: React.ReactNode;
};

/** 알약 모양 선택 줄. 고른 것이 없으면(null) 아무것도 눌리지 않은 상태로 둔다. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  className,
  "aria-label": ariaLabel,
}: {
  value: T | null;
  options: readonly SegmentedOption<T>[];
  onChange: (next: T) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("flex w-full justify-between gap-0.5 rounded-full bg-secondary p-1", className)}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            className={cn(
              "h-11 grow rounded-full px-[3cqw] text-[clamp(14px,4.7cqw,19px)] font-bold tracking-tight whitespace-nowrap transition-colors",
              "lg:h-[8.5cqw] lg:px-[4cqw] lg:text-[3.5cqw]",
              active
                ? "bg-card text-foreground dark:bg-foreground/20"
                : "text-muted-foreground enabled:hover:text-foreground",
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
