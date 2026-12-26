import { useEffect, useState, useSyncExternalStore } from "react";
import { ExternalLink, LogOut } from "lucide-react";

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
  const { status, email, picture, available, error } = useSyncExternalStore(
    subscribeAccount,
    getAccount,
  );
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
            <div className="flex min-w-0 items-center gap-2.5 pl-2">
              <Avatar key={picture} picture={picture} name={email} />
              <p className="min-w-0 truncate text-[15px] font-bold tracking-tight">{email}</p>
            </div>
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
            <p className="pl-2 text-sm leading-snug text-balance break-keep text-muted-foreground">
              {embedded
                ? "앱 안에서는 Google로 로그인할 수 없습니다. 크롬이나 사파리로 열어 주세요."
                : "로그인하면 다른 기기에서도 내 기록을 볼 수 있습니다."}
            </p>
            {embedded === "other" ? null : (
              <Button
                className="shrink-0"
                disabled={busy || status === "unknown"}
                onClick={embedded ? openOutside : () => void run(signIn)}
              >
                {embedded ? <ExternalLink /> : <GoogleMark />}
                {embedded ? "브라우저로 열기" : "Google로 로그인"}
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

/** 프로필 사진. 없거나 불러오지 못하면 이름의 첫 글자를 보여 준다. */
function Avatar({ picture, name }: { picture: string | null; name: string | null }) {
  const [failed, setFailed] = useState(false);
  return picture && !failed ? (
    <img
      src={picture}
      alt=""
      // 구글의 사진 서버는 다른 사이트에서 온 요청을 막기도 한다.
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-9 shrink-0 rounded-full bg-secondary object-cover"
    />
  ) : (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground text-[15px] font-bold text-background uppercase"
    >
      {name?.[0]}
    </span>
  );
}

/** Google 로고. 정해진 네 가지 색을 그대로 쓴다. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" aria-hidden>
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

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
