import { ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

/** 지역 > 종목처럼 큰 것부터 적는다. 화살표는 이름보다 흐리게 해서 이름만 먼저 읽히게 한다. */
export function Crumbs({ path, className }: { path: string[]; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-[0.15em]", className)}>
      {path.map((name, i) => (
        <span key={name} className={i < path.length - 1 ? "contents" : "truncate"}>
          {name}
          {i < path.length - 1 ? (
            <ChevronRight
              role="img"
              aria-label=">"
              strokeWidth={2.5}
              className="size-[0.95em] shrink-0 text-muted-foreground/60"
            />
          ) : null}
        </span>
      ))}
    </span>
  );
}
