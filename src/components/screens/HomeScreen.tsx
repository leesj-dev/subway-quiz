"use client";

import { useEffect, useRef, useState } from "react";

import { HomeScene } from "@/components/HomeScene";
import { Button } from "@/components/ui/button";
import { countStations, REGION_IDS, REGIONS, type RegionId } from "@/lib/regions";
import { shapeTrain, TRAIN } from "@/lib/train";
import { cn } from "@/lib/utils";

/**
 * 처음 화면. 고른 지역의 노선도가 화면 전체에 깔리고 열차가 다닌다.
 * 고른 지역은 싱글 설정과 새로 만드는 방의 기본값으로 이어진다.
 */
export function HomeScreen({
  region,
  onRegionChange,
  onSingle,
  onMulti,
  multiDisabled,
}: {
  region: RegionId;
  onRegionChange: (next: RegionId) => void;
  onSingle: () => void;
  onMulti: () => void;
  multiDisabled?: boolean;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);

  return (
    <div className="relative min-h-[100svh]">
      <HomeScene region={region} titleRef={titleRef} controlsRef={controlsRef} />
      {/* 테마 버튼 자리. 뒤로 노선이 지나가도 아이콘이 보이게 한다. */}
      <span aria-hidden className="fixed top-2.5 right-2.5 size-8 rounded-full bg-background" />

      <div
        className={cn(
          "relative flex min-h-[100svh] flex-col justify-between gap-10 px-5 pt-7",
          "pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:gap-6 lg:px-14 lg:pt-10 lg:pb-10",
          // 눕힌 휴대폰은 높이가 모자라 제목과 조작부를 나란히 둔다.
          "max-lg:landscape:flex-row max-lg:landscape:gap-6 max-lg:landscape:pt-5 max-lg:landscape:pb-5",
        )}
      >
        <h1
          ref={titleRef}
          className="w-fit shrink-0 text-[min(29vw,20svh)] leading-[0.98] font-bold tracking-[-0.04em] max-lg:landscape:text-[min(15vw,38svh)] lg:text-[min(15vw,22svh)]"
        >
          {["지하철", "게임"].map((word, i) => (
            <span key={word} className="block overflow-hidden pb-[0.06em]">
              <span
                className="animate-title-up block"
                style={{ animationDelay: `${i * 90}ms` }}
              >
                {word}{" "}
              </span>
            </span>
          ))}
        </h1>

        <div
          ref={controlsRef}
          className="flex flex-col gap-6 max-lg:landscape:min-w-0 max-lg:landscape:flex-1 max-lg:landscape:self-end max-lg:landscape:gap-4 lg:w-[min(42rem,46vw)]"
        >
          <RegionLine region={region} onChange={onRegionChange} />

          <div>
            <div className="grid grid-cols-[1.25fr_1fr] gap-2.5 lg:flex lg:gap-4">
              <button
                type="button"
                onClick={onSingle}
                className={cn(
                  "h-16 rounded-full bg-foreground text-[1.375rem] font-bold tracking-tight text-background",
                  "transition-transform duration-200 hover:scale-[1.03] active:scale-[0.97]",
                  "md:portrait:h-20 md:portrait:text-3xl lg:h-[min(6rem,12svh)] lg:px-12 lg:text-3xl xl:text-4xl",
                )}
              >
                싱글플레이
              </button>
              <button
                type="button"
                onClick={onMulti}
                disabled={multiDisabled}
                aria-describedby={multiDisabled ? "multi-disabled" : undefined}
                className={cn(
                  "h-16 rounded-full border-[3px] border-foreground bg-background text-[1.375rem] font-bold tracking-tight",
                  "transition-transform duration-200 hover:scale-[1.03] active:scale-[0.97]",
                  "disabled:pointer-events-none disabled:border-border disabled:text-muted-foreground",
                  "md:portrait:h-20 md:portrait:text-3xl lg:h-[min(6rem,12svh)] lg:border-[5px] lg:px-10 lg:text-3xl xl:text-4xl",
                )}
              >
                멀티플레이
              </button>
            </div>
            {multiDisabled ? (
              <p id="multi-disabled" className="mt-3 text-sm text-muted-foreground">
                서버 설정이 없어 멀티플레이는 쓸 수 없습니다.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 지역 고르기. 지역이 한 노선의 역이고, 고른 역으로 열차가 옮겨 간다. */
/** target이 바뀌면 duration(ms) 동안 부드럽게 따라가는 값. */
function useGlide(target: number, duration: number) {
  const [value, setValue] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    const from = current.current;
    if (from === target) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const t = calm ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
      current.current = from + (target - from) * t * t * (3 - 2 * t);
      setValue(current.current);
      if (t < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}

function RegionLine({
  region,
  onChange,
}: {
  region: RegionId;
  onChange: (next: RegionId) => void;
}) {
  const index = REGION_IDS.indexOf(region);
  const color = REGIONS[region].lines[0].color;
  const [heading, setHeading] = useState<{ facing: 1 | -1; turned: boolean }>({
    facing: 1,
    turned: false,
  });
  const train = shapeTrain(useGlide(heading.facing, 260));

  return (
    <div role="group" aria-label="지역" className="relative grid grid-cols-5">
      <span
        aria-hidden
        className="absolute inset-x-[10%] top-[1.0625rem] h-2.5 rounded-full bg-foreground lg:top-[1.4375rem] lg:h-3.5"
      />

      {REGION_IDS.map((id) => {
        const { label, lines } = REGIONS[id];
        const selected = id === region;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={selected}
            onClick={() => {
              const next = REGION_IDS.indexOf(id);
              const facing = next > index ? 1 : -1;
              if (next !== index) setHeading({ facing, turned: facing !== heading.facing });
              onChange(id);
            }}
            className="group relative flex flex-col items-center rounded-lg pb-1"
          >
            <span className="grid h-11 place-items-center lg:h-15">
              <span className="size-6 rounded-full border-4 border-foreground bg-background transition-transform duration-200 group-hover:scale-125 lg:size-9 lg:border-[6px]" />
            </span>
            <span
              className={cn(
                "text-xl leading-tight font-bold tracking-tight transition-colors lg:text-3xl",
                selected ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
              )}
            >
              {label}
            </span>
            <span className="tnum text-[13px] text-muted-foreground lg:mt-0.5 lg:text-base">
              {countStations(REGIONS[id], lines.map((l) => l.id))}역
            </span>
          </button>
        );
      })}

      <span
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 grid h-11 w-1/5 place-items-center transition-transform duration-500 ease-[cubic-bezier(0.65,0,0.2,1)] lg:h-15"
        style={{
          transform: `translateX(${index * 100}%)`,
          // 반대쪽으로 갈 때는 앞머리를 먼저 바꾸고 나서 출발한다.
          transitionDelay: heading.turned ? "260ms" : "0ms",
        }}
      >
        <svg
          viewBox="-16 -8 32 16"
          className="w-17 overflow-visible transition-colors duration-500 lg:w-24"
          style={{ color }}
        >
          <path d={train.body} className="fill-background stroke-background" strokeWidth="5" />
          <path d={train.body} fill="currentColor" transform={`translate(0 ${TRAIN.side})`} />
          <path d={train.body} fill="#fff" stroke="#000" strokeOpacity="0.16" strokeWidth="0.5" />
          <path d={train.band} fill="currentColor" />
          {train.glass.map(({ path, opacity }, i) => (
            <path key={i} d={path} fill={TRAIN.glassColor} opacity={opacity} />
          ))}
        </svg>
      </span>
    </div>
  );
}

export function ScreenShell({
  title,
  onBack,
  children,
  footer,
}: {
  title: React.ReactNode;
  onBack?: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[100svh] w-full max-w-lg flex-col px-5 py-6">
      <header className="mb-5 flex items-center gap-3">
        {onBack ? (
          <Button variant="ghost" size="sm" onClick={onBack} className="-ml-2">
            ← 뒤로
          </Button>
        ) : null}
        <h1 className="text-lg font-bold tracking-tight">{title}</h1>
      </header>

      <div className="flex-1 animate-rise-in">{children}</div>

      {footer ? (
        <div className="sticky bottom-0 mt-6 -mx-5 border-t bg-background/85 px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
