import { useState } from "react";

import { cn } from "@/lib/utils";

/** from에서 to로 바뀌는 숫자. 늘면 위로, 줄면 아래로 구르고, 바뀐 자리만 움직인다. */
export function RollingDigits({ from, to }: { from: number; to: number }) {
  const size = Math.max(String(from).length, String(to).length);
  const [before, after] = [from, to].map((n) => String(n).padStart(size));
  const up = to > from;

  return after.split("").map((digit, i) =>
    digit === before[i] ? (
      <span key={i}>{digit}</span>
    ) : (
      <span key={i} className="relative">
        <span className={up ? "animate-roll-in-up" : "animate-roll-in-down"}>{digit}</span>
        <span
          className={cn("absolute right-0", up ? "animate-roll-out-up" : "animate-roll-out-down")}
        >
          {before[i]}
        </span>
      </span>
    ),
  );
}

/**
 * 값이 바뀔 때마다 굴러가는 숫자. 처음 나타날 때는 움직이지 않는다.
 * ink를 주면 늘어난 숫자가 그 색으로 들어왔다가 제 색으로 돌아간다.
 * clip은 위아래로 다른 글자가 붙어 있을 때 켠다. 구르는 숫자가 제 칸 밖으로 나가지 않는다.
 */
export function RollingCount({
  value,
  ink,
  clip,
  className,
}: {
  value: number;
  ink?: string;
  clip?: boolean;
  className?: string;
}) {
  const [roll, setRoll] = useState({ from: value, to: value, id: 0 });
  if (roll.to !== value) setRoll({ from: roll.to, to: value, id: roll.id + 1 });

  return (
    <span className={cn("tnum", className)}>
      <span className="sr-only">{value}</span>
      <span
        key={roll.id}
        aria-hidden
        style={{ "--ink": ink } as React.CSSProperties}
        className={cn(
          "inline-flex whitespace-pre",
          clip && "overflow-hidden",
          ink && roll.to > roll.from && "animate-ink",
        )}
      >
        <RollingDigits from={roll.from} to={roll.to} />
      </span>
    </span>
  );
}
