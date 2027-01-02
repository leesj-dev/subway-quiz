import { useEffect, useRef, useState } from "react";
import { ChartNoAxesColumn } from "lucide-react";

import { HomeScene } from "@/components/HomeScene";
import { TitleMark } from "@/components/TitleMark";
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
  onRecords,
  multiDisabled,
}: {
  region: RegionId;
  onRegionChange: (next: RegionId) => void;
  onSingle: () => void;
  onMulti: () => void;
  onRecords: () => void;
  multiDisabled?: boolean;
}) {
  const [year] = useState(() => new Date().getFullYear());
  const titleRef = useRef<HTMLHeadingElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);

  return (
    <div className="relative min-h-[100svh]">
      <HomeScene region={region} titleRef={titleRef} controlsRef={controlsRef} />

      <div
        className={cn(
          "relative flex min-h-[100svh] flex-col justify-between gap-8 px-5 pt-[max(0.875rem,env(safe-area-inset-top))]",
          "pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:gap-6 lg:px-14 lg:pt-10 lg:pb-10",
          // 눕힌 휴대폰은 높이가 모자라 제목과 조작부를 나란히 둔다.
          "max-lg:landscape:flex-row max-lg:landscape:gap-6 max-lg:landscape:pt-5 max-lg:landscape:pb-5",
        )}
      >
        <h1 ref={titleRef} className="w-fit shrink-0">
          {/* 휴대폰에서는 오른쪽 위 테마 버튼을 피하고, 데스크톱에서는 아래 버튼과 폭을 맞춘다. */}
          <TitleMark className="block w-[min(17.5rem,calc(100vw-6.25rem))] max-lg:landscape:w-52 lg:w-[440px]" />
        </h1>

        <div
          ref={controlsRef}
          className="flex flex-col gap-5 max-lg:landscape:min-w-0 max-lg:landscape:flex-1 max-lg:landscape:self-end max-lg:landscape:gap-4 lg:w-[440px]"
        >
          <RegionLine region={region} onChange={onRegionChange} />

          <div>
            <div className="grid grid-cols-[1.25fr_1fr] gap-2">
              <Button size="lg" onClick={onSingle}>
                싱글플레이
              </Button>
              <Button
                size="lg"
                variant="secondary"
                onClick={onMulti}
                disabled={multiDisabled}
                aria-describedby={multiDisabled ? "multi-disabled" : undefined}
              >
                멀티플레이
              </Button>
            </div>
            {multiDisabled ? (
              <p id="multi-disabled" className="mt-2.5 text-sm text-muted-foreground">
                서버 설정이 없어 멀티플레이는 쓸 수 없습니다.
              </p>
            ) : null}
            <div className="mt-1.5 -mb-3 flex items-center gap-4 text-sm text-muted-foreground [&>*]:flex [&>*]:h-10 [&>*]:touch-manipulation [&>*]:items-center [&>*]:underline-offset-4 [&>*:hover]:underline">
              <a href="https://github.com/leesj-dev/subway-quiz" target="_blank" rel="noreferrer">
                © 2023–{year} 이승준
              </a>
              <a href="/privacy.html">개인정보처리방침</a>
              <button
                type="button"
                onClick={onRecords}
                className="ml-auto gap-1 text-[15px] font-bold text-foreground"
              >
                <ChartNoAxesColumn className="size-[18px]" />
                내 기록
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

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

/** 지역 고르기. 지역이 한 노선의 역이고, 고른 역으로 열차가 옮겨 간다. */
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
        className="absolute inset-x-[10%] top-[1.125rem] h-2 rounded-full bg-foreground"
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
            className="group relative flex touch-manipulation flex-col items-center rounded-lg pb-1"
          >
            <span className="grid h-11 place-items-center">
              <span className="size-5 rounded-full border-4 border-foreground bg-background transition-transform duration-200 group-hover:scale-125" />
            </span>
            <span
              className={cn(
                "text-base leading-tight font-bold tracking-tight transition-colors",
                selected ? "text-foreground" : "text-muted-foreground group-hover:text-foreground",
              )}
            >
              {label}
            </span>
            <span className="tnum text-xs text-muted-foreground">
              {countStations(
                REGIONS[id],
                lines.map((l) => l.id),
              )}
              역
            </span>
          </button>
        );
      })}

      <span
        aria-hidden
        className="pointer-events-none absolute top-0 left-0 grid h-11 w-1/5 place-items-center transition-transform duration-500 ease-[cubic-bezier(0.65,0,0.2,1)]"
        style={{
          transform: `translateX(${index * 100}%)`,
          // 반대쪽으로 갈 때는 앞머리를 먼저 바꾸고 나서 출발한다.
          transitionDelay: heading.turned ? "260ms" : "0ms",
        }}
      >
        <svg
          viewBox="-16 -8 32 16"
          className="w-14 overflow-visible transition-colors duration-500"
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
