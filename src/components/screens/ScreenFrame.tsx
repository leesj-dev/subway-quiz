import { ArrowLeft } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * 게임 밖 화면(설정·멀티플레이·대기실)의 틀.
 *
 * 왼쪽 단의 너비를 창의 너비와 높이 중 모자란 쪽에 맞추고, 안의 글자와 버튼은
 * 전부 단 너비에 대한 비율(cqw)로 잡는다. 창이 크든 낮든 한 화면에 같은 비율로 들어온다.
 * 좁은 화면에서는 children → aside → footer 순서로 쌓고 footer를 아래에 붙여 둔다.
 */
export function ScreenFrame({
  backLabel,
  onBack,
  children,
  aside,
  footer,
}: {
  backLabel: string;
  onBack: () => void;
  children: React.ReactNode;
  aside: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <main
      className={cn(
        "mx-auto flex min-h-[100svh] w-full max-w-[512px] flex-col px-4 pt-[max(0.625rem,env(safe-area-inset-top))]",
        "lg:grid lg:max-w-none lg:grid-cols-[min(42vw,67svh)_minmax(0,1fr)] lg:grid-rows-[1fr_auto_auto_1fr] lg:gap-x-[4vw] lg:px-14 lg:py-[3svh]",
      )}
    >
      <div className="@container animate-rise-in lg:row-start-2">
        <button
          type="button"
          aria-label={backLabel}
          title={backLabel}
          onClick={onBack}
          className="grid size-12 place-items-center rounded-full bg-secondary transition-colors hover:bg-accent lg:size-[9.6cqw]"
        >
          <ArrowLeft className="size-[22px] lg:size-[4.2cqw]" />
        </button>
        {children}
      </div>

      <div className="@container flex flex-1 flex-col lg:col-start-2 lg:row-span-4 lg:row-start-1 lg:self-center">
        {aside}
      </div>

      <div className="@container sticky bottom-0 z-10 mt-auto bg-linear-to-t from-background from-75% to-transparent pt-7 pb-[max(1.125rem,env(safe-area-inset-bottom))] lg:static lg:row-start-3 lg:mt-0 lg:bg-none lg:pb-0">
        {footer}
      </div>
    </main>
  );
}

/** 노선도 자리. 좁은 화면에서는 위아래로 남는 만큼만 쓰고, 너무 낮으면 비워 둔다. */
export function PreviewArea({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mt-6 flex-1 lg:mt-0 lg:h-[86svh] lg:flex-none">
      {/* 높이가 정해진 상자라야 높이 조건이 먹는다. */}
      <div className="absolute inset-0 [container-type:size]">
        <div className="hidden size-full [@container_(min-height:110px)]:block">
          {children}
        </div>
      </div>
    </div>
  );
}

/** 화면 이름. 처음 화면 제목처럼 단을 가득 채운다. */
export function ScreenTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h1
      className={cn(
        "-ml-[0.03em] text-[33cqw] leading-none font-bold tracking-[-0.06em] whitespace-nowrap lg:text-[27.4cqw]",
        className,
      )}
    >
      {children}
    </h1>
  );
}

/** 칸 위에 붙는 작은 제목. */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-2 block text-lg leading-tight font-bold tracking-tight lg:mb-[1.8cqw] lg:text-[4.1cqw]">
      {children}
    </span>
  );
}
