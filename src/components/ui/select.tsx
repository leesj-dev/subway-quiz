import * as React from "react";
import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

export type SelectOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  /** 글자를 쳐서 찾을 때 쓰는 이름. */
  text: string;
};

/** 여럿 중 하나를 고르는 목록. 고른 것은 목록에 있는 모습 그대로 버튼에 보인다. */
export function Select<T extends string>({
  value,
  options,
  onChange,
  className,
  "aria-label": ariaLabel,
}: {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (next: T) => void;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <Base.Root
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <Base.Trigger
        aria-label={ariaLabel}
        className={cn(
          "flex h-11 w-full cursor-pointer touch-manipulation items-center gap-2 rounded-full bg-secondary pr-4 pl-4.5 text-left text-base tracking-tight select-none",
          "transition-colors duration-150 hover:bg-accent data-popup-open:bg-accent",
          className,
        )}
      >
        <Base.Value className="flex min-w-0 flex-1 items-center gap-2">
          {(current: T) => options.find((opt) => opt.value === current)?.label}
        </Base.Value>
        <Base.Icon className="shrink-0 text-muted-foreground transition-transform duration-200 ease-sheet data-popup-open:rotate-180">
          <ChevronDown className="size-5" />
        </Base.Icon>
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner
          className="z-50 outline-none"
          alignItemWithTrigger={false}
          sideOffset={8}
          collisionPadding={12}
        >
          <Base.Popup className="w-(--anchor-width) origin-(--transform-origin) rounded-3xl bg-popover p-1.5 text-popover-foreground ring-1 ring-foreground/13 outline-none transition-[opacity,scale] duration-150 ease-sheet data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <Base.List className="scrollbar-thin max-h-[min(20rem,calc(var(--available-height)-0.75rem))] overflow-y-auto overscroll-contain rounded-[18px] outline-none">
              {options.map((opt) => (
                <Base.Item
                  key={opt.value}
                  value={opt.value}
                  label={opt.text}
                  className="flex min-h-11 cursor-pointer touch-manipulation items-center gap-2 rounded-[18px] px-3 py-2 text-base tracking-tight outline-none select-none data-highlighted:bg-secondary"
                >
                  {/* 버튼에서는 넘치면 줄이지만, 고를 때는 다 보여야 해서 다음 줄로 넘긴다. */}
                  <Base.ItemText className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                    {opt.label}
                  </Base.ItemText>
                  <Base.ItemIndicator className="shrink-0">
                    <Check className="size-[18px]" strokeWidth={2.5} />
                  </Base.ItemIndicator>
                </Base.Item>
              ))}
            </Base.List>
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
