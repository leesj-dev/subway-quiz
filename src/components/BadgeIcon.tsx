import { Crosshair, Flag, Trophy } from "lucide-react";

import { LineSymbol } from "@/components/LineSymbol";
import type { Badge } from "@/lib/badges";
import { cn } from "@/lib/utils";

const ICONS = { region: Flag, streak: Crosshair, win: Trophy };

/** 노선 배지는 노선 심볼 그대로, 나머지는 무채색 동그라미. */
export function BadgeIcon({ badge, className }: { badge: Badge; className?: string }) {
  if (badge.line) {
    return (
      <span className={cn("block", className)}>
        <LineSymbol line={badge.line} />
      </span>
    );
  }
  const Icon = ICONS[badge.kind as keyof typeof ICONS];
  return (
    <span
      className={cn(
        "grid place-items-center rounded-full bg-foreground text-background [&_svg]:size-1/2",
        className,
      )}
    >
      <Icon aria-hidden />
    </span>
  );
}
