"use client";

import { Switch as Base } from "@base-ui/react/switch";

import { cn } from "@/lib/utils";

export function Switch({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Base.Root>, "className"> & { className?: string }) {
  return (
    <Base.Root
      className={cn(
        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer touch-manipulation items-center rounded-full bg-foreground/25 p-[3px] transition-colors duration-200",
        // 보이는 것보다 넓게 눌린다.
        "after:absolute after:-inset-2 after:content-['']",
        "data-checked:bg-foreground data-disabled:cursor-default data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <Base.Thumb className="block size-[22px] rounded-full bg-background transition-transform duration-200 ease-sheet data-checked:translate-x-5" />
    </Base.Root>
  );
}
