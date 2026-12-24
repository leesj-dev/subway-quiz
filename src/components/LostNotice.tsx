import { Loader2 } from "lucide-react";

/** 서버와 끊겼을 때 위쪽에 뜨는 알림. 휴대폰에서는 시계를 가리지 않게 그 아래에 둔다. */
export function LostNotice() {
  return (
    <p
      role="status"
      className="fixed inset-x-0 top-[calc(4rem+env(safe-area-inset-top))] z-50 mx-auto flex w-fit animate-rise-in items-center gap-2 rounded-full bg-destructive px-4 py-2 text-[15px] font-bold text-destructive-foreground lg:top-2.5"
    >
      <Loader2 className="size-4 animate-spin" />
      재연결 중…
    </p>
  );
}
