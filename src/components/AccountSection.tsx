import { useEffect, useState, useSyncExternalStore } from "react";
import { ExternalLink, LogIn, LogOut } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import {
  checkAvailable,
  deleteAccount,
  embeddedBrowser,
  getAccount,
  openOutside,
  signIn,
  signOut,
  subscribeAccount,
} from "@/lib/account";

/** 로그인은 선택이다. 서버에 구글 로그인이 꺼져 있으면 아무것도 그리지 않는다. */
export function AccountBar() {
  const { status, email, available, error } = useSyncExternalStore(subscribeAccount, getAccount);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => void checkAvailable(), []);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    await work();
    setBusy(false);
  };

  const embedded = embeddedBrowser();
  if (status !== "in" && !available && !error) return null;

  return (
    <section aria-label="계정" className="min-w-0">
      <div className="flex items-center justify-between gap-3 lg:justify-end">
        {status === "in" ? (
          <>
            <p className="min-w-0 truncate text-[15px] font-bold tracking-tight">{email}</p>
            <Button
              variant="secondary"
              className="shrink-0"
              disabled={busy}
              onClick={() => setLeaving(true)}
            >
              <LogOut />
              로그아웃
            </Button>
          </>
        ) : available ? (
          <>
            <p className="text-sm leading-snug text-muted-foreground">
              {embedded
                ? "앱 안에서는 구글로 로그인할 수 없습니다. 크롬이나 사파리로 열어 주세요."
                : "로그인하면 다른 기기에서도 이어집니다."}
            </p>
            {embedded === "other" ? null : (
              <Button
                className="shrink-0"
                disabled={busy || status === "unknown"}
                onClick={embedded ? openOutside : () => void run(signIn)}
              >
                {embedded ? <ExternalLink /> : <LogIn />}
                {embedded ? "브라우저로 열기" : "구글로 로그인"}
              </Button>
            )}
          </>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-2 text-[15px] font-bold text-destructive lg:text-right">
          {error}
        </p>
      ) : null}

      <Confirm
        open={leaving}
        onOpenChange={setLeaving}
        title="로그아웃할까요?"
        description="이 기기에서는 기록이 지워집니다. 다시 로그인하면 돌아옵니다."
        confirmLabel="로그아웃"
        cancelLabel="취소"
        onConfirm={() => {
          setLeaving(false);
          void run(signOut);
        }}
      />
    </section>
  );
}

/** 계정 삭제. 좀처럼 쓰지 않으므로 화면 맨 아래에 작게 둔다. */
export function DeleteAccount() {
  const { status } = useSyncExternalStore(subscribeAccount, getAccount);
  const [asking, setAsking] = useState(false);
  if (status !== "in") return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="h-10 touch-manipulation px-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        계정 삭제
      </button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="계정을 삭제할까요?"
        description="서버에 저장된 기록이 지워지고 되돌릴 수 없습니다. 이 기기의 기록은 남습니다."
        confirmLabel="삭제"
        cancelLabel="취소"
        onConfirm={() => {
          setAsking(false);
          void deleteAccount();
        }}
      />
    </>
  );
}
