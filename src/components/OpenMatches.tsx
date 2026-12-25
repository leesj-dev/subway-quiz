import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

import { Crumbs } from "@/components/Crumbs";
import { MULTI_MODE_INFO } from "@/lib/game";
import { listMatches, type OpenMatch } from "@/lib/match";
import { countStations, REGIONS } from "@/lib/regions";

const REFRESH_MS = 5_000;

/** 공개방 목록. 화면이 보이는 동안 몇 초마다 새로 받는다. 아직 못 받았으면 null. */
export function useOpenMatches() {
  const [matches, setMatches] = useState<OpenMatch[] | null>(null);
  useEffect(() => {
    let gone = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await listMatches();
        if (!gone) setMatches(next);
      } catch {
        /* 다음 차례에 다시 받는다. 코드로 참가하는 데는 지장이 없다. */
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    const wake = () => void load();
    document.addEventListener("visibilitychange", wake);
    return () => {
      gone = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);
  return matches;
}

export function OpenMatches({
  matches,
  joining,
  disabled,
  onJoin,
}: {
  matches: OpenMatch[];
  /** 들어가는 중인 방의 코드. */
  joining: string | null;
  disabled: boolean;
  onJoin: (code: string) => void;
}) {
  return (
    <ul className="flex flex-col gap-2">
      {matches.map((match) => {
        const region = REGIONS[match.region];
        return (
          <li key={match.code}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onJoin(match.code)}
              className="flex w-full touch-manipulation items-center gap-4 rounded-3xl bg-secondary px-5 py-3.5 text-left tracking-tight transition-colors hover:bg-accent active:bg-foreground/15 disabled:pointer-events-none"
            >
              <span className="min-w-0 flex-1">
                <Crumbs
                  path={[region.label, MULTI_MODE_INFO[match.mode].label]}
                  className="text-[17px] leading-snug font-bold"
                />
                <span className="block truncate text-sm leading-snug text-muted-foreground">
                  {match.host}
                </span>
              </span>
              <span className="tnum shrink-0 text-right text-sm leading-snug text-muted-foreground">
                <span className="block text-[17px] font-bold text-foreground">
                  {joining === match.code ? (
                    <Loader2 className="ml-auto size-5 animate-spin" />
                  ) : (
                    `${match.players}/6명`
                  )}
                </span>
                {countStations(region, match.lines)}역 {match.minutes}분
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
