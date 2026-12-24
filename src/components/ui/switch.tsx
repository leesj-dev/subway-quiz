"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

export function Switch({
  checked,
  onCheckedChange,
  disabled,
  size = "default",
  className,
  "aria-label": ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
  size?: "default" | "lg";
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "inline-flex shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed",
        size === "lg" ? "h-[38px] w-16 p-1 lg:h-[7cqw] lg:w-[11.8cqw] lg:p-[0.75cqw]" : "h-[26px] w-11 p-[3px]",
        checked ? "bg-foreground" : "bg-foreground/35",
        className,
      )}
    >
      <span
        className={cn(
          "pointer-events-none block aspect-square h-full rounded-full bg-background transition-transform duration-200",
          checked && (size === "lg" ? "translate-x-[87%]" : "translate-x-[90%]"),
        )}
      />
    </button>
  );
}
