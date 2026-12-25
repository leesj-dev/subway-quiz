import { useState } from "react";

import { BadgeIcon } from "@/components/BadgeIcon";
import { BADGE_GROUPS } from "@/lib/badges";
import { cn } from "@/lib/utils";

/** 배지 전부. 아직 못 얻은 것은 흐리게 두고, 누르면 얻는 법을 알려 준다. */
export function BadgeList({ owned }: { owned: Record<string, number> }) {
  const [picked, setPicked] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-6">
      {BADGE_GROUPS.map(({ label, badges }) => {
        const shown = badges.find(({ id }) => id === picked);
        return (
          <section key={label}>
            <h3 className="flex items-baseline gap-2 text-[15px] leading-tight font-bold tracking-tight">
              {label}
              <span className="tnum text-sm text-muted-foreground">
                {badges.filter(({ id }) => id in owned).length}/{badges.length}
              </span>
            </h3>
            <ul className="mt-3 flex flex-wrap gap-2.5">
              {badges.map((badge) => {
                const has = badge.id in owned;
                return (
                  <li key={badge.id}>
                    <button
                      type="button"
                      aria-label={`${badge.label}, ${has ? "얻음" : "아직 없음"}`}
                      aria-pressed={badge.id === picked}
                      onClick={() => setPicked(badge.id === picked ? null : badge.id)}
                      className={cn(
                        "block size-11 touch-manipulation rounded-full outline-offset-2",
                        badge.id === picked && "outline-2 outline-foreground",
                      )}
                    >
                      <BadgeIcon
                        badge={badge}
                        className={cn("size-11", !has && "opacity-25 grayscale")}
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
            {shown ? (
              <p aria-live="polite" className="mt-3 animate-fade-in text-[15px] leading-normal">
                <span className="mr-2 font-bold">{shown.label}</span>
                <span className="text-muted-foreground">
                  {shown.id in owned
                    ? `${new Date(owned[shown.id]).toLocaleDateString("ko-KR")} 획득`
                    : shown.hint}
                </span>
              </p>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
