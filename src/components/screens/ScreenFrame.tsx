import { ArrowLeft } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * 게임 밖 화면(설정·멀티플레이·대기실)의 틀.
 *
 * 제목은 뒤로 가기와 한 줄에 둔다. 화면의 주인공은 제목이 아니라 고를 것들이다.
 * 좁은 화면은 한 단으로 쌓고 주된 버튼을 아래에 붙여 두며, 넓은 화면은 왼쪽에
 * 너비가 고정된 단을 두고 나머지를 aside에 준다.
 */
export function ScreenFrame({
  title,
  meta,
  backLabel,
  onBack,
  children,
  aside,
  asideFirst,
  footer,
}: {
  title: string;
  /** 제목 옆에 옅게 붙는 말. */
  meta?: React.ReactNode;
  backLabel: string;
  onBack: () => void;
  children: React.ReactNode;
  aside: React.ReactNode;
  /** 좁은 화면에서 aside를 본문보다 위에 둔다. 조작부가 엄지 가까이 내려온다. */
  asideFirst?: boolean;
  footer: React.ReactNode;
}) {
  return (
    <main
      className={cn(
        "mx-auto flex min-h-[100svh] w-full max-w-[480px] animate-fade-in flex-col px-4 pt-[max(0.5rem,env(safe-area-inset-top))]",
        "lg:grid lg:max-w-[1360px] lg:grid-cols-[380px_minmax(0,1fr)] lg:grid-rows-[1fr_auto_auto_auto_1fr] lg:gap-x-16 lg:px-12 lg:py-8",
      )}
    >
      {/* 오른쪽 위에는 테마 버튼이 떠 있다. */}
      <header className="flex h-12 shrink-0 items-center gap-2.5 pr-12 lg:row-start-2 lg:mb-6 lg:h-auto lg:pr-0">
        <button
          type="button"
          aria-label={backLabel}
          title={backLabel}
          onClick={onBack}
          className="grid size-10 shrink-0 touch-manipulation place-items-center rounded-full bg-secondary transition-colors hover:bg-accent active:bg-foreground/15"
        >
          <ArrowLeft className="size-[18px]" />
        </button>
        <h1 className="text-xl font-bold tracking-tight lg:text-[28px] lg:tracking-[-0.03em]">
          {title}
        </h1>
        {meta ? (
          <span className="tnum text-[15px] font-bold text-muted-foreground lg:mt-1.5 lg:text-[17px]">
            {meta}
          </span>
        ) : null}
      </header>

      <div
        className={cn(
          "flex flex-1 flex-col lg:col-start-2 lg:row-span-5 lg:row-start-1 lg:self-center",
          !asideFirst && "order-1 lg:order-none",
        )}
      >
        {aside}
      </div>

      <div className="lg:col-start-1 lg:row-start-3">{children}</div>

      <div className="sticky bottom-0 z-10 order-2 mt-auto bg-linear-to-t from-background from-75% to-transparent pt-6 pb-[max(1rem,env(safe-area-inset-bottom))] lg:static lg:order-none lg:col-start-1 lg:row-start-4 lg:mt-0 lg:bg-none lg:pt-8 lg:pb-0">
        {footer}
      </div>
    </main>
  );
}

/** 노선도 자리. 좁은 화면에서는 위아래로 남는 만큼만 쓰고, 너무 낮으면 비워 둔다. */
export function PreviewArea({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative my-4 flex-1 lg:my-0 lg:h-[82svh] lg:flex-none">
      {/* 높이가 정해진 상자라야 높이 조건이 먹는다. */}
      <div className="absolute inset-0 [container-type:size]">
        {/* Chromium에서 높이 조건을 다시 계산해도 노선도 애니메이션이 재시작되지 않게 한다. */}
        <div className="invisible size-full [@container_(min-height:110px)]:visible">{children}</div>
      </div>
    </div>
  );
}

/** 칸 위에 붙는 작은 제목. */
export function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="mb-1.5 block text-[15px] leading-tight font-bold tracking-tight">
      {children}
    </span>
  );
}
