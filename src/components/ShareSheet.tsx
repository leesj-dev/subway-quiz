import { useEffect, useState } from "react";
import { Check, Copy, Download, Share2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { drawShareImage, type ShareCard } from "@/lib/shareImage";

type Drawn = { card: ShareCard; file: File; url: string };

const canShare = (file: File) =>
  typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });
const canCopy = () => typeof ClipboardItem !== "undefined" && "clipboard" in navigator;

/**
 * 결과 이미지를 미리 보여 주고 내보낸다.
 * 앱 안의 브라우저(카카오톡 등)는 공유도 저장도 막는 경우가 있는데, 그때는 그림을 길게 눌러 저장한다.
 */
export function ShareSheet({
  card,
  open,
  onOpenChange,
}: {
  card: ShareCard | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // 공유 창은 누른 그 순간에만 열 수 있어서, 버튼을 누르기 전에 이미지를 다 만들어 둔다.
  useEffect(() => {
    if (!card) return;
    let gone = false;
    let url = "";
    drawShareImage(card).then(
      (blob) => {
        if (gone) return;
        const file = new File([blob], "subway-quiz.png", { type: "image/png" });
        url = URL.createObjectURL(file);
        setError(null);
        setCopied(false);
        setDrawn({ card, file, url });
      },
      () => {
        if (!gone) setError("이미지를 만들지 못했습니다.");
      },
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [card]);

  const ready = drawn?.card === card ? drawn : null;

  const share = async () => {
    if (!ready) return;
    try {
      await navigator.share({ files: [ready.file] });
    } catch (e) {
      // 공유 창을 그냥 닫은 것은 오류가 아니다.
      if ((e as Error).name !== "AbortError")
        setError("공유하지 못했습니다. 이미지를 저장해 주세요.");
    }
  };

  const copy = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": ready.file })]);
      setCopied(true);
    } catch {
      setError("복사하지 못했습니다. 이미지를 저장해 주세요.");
    }
  };

  const save = () => {
    if (!ready) return;
    const link = document.createElement("a");
    link.href = ready.url;
    link.download = ready.file.name;
    link.click();
  };

  const shareable = ready ? canShare(ready.file) : false;

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="결과 공유">
      <div className="mt-2 grid h-[min(52svh,520px)] place-items-center">
        {ready ? (
          <img
            src={ready.url}
            alt={`${ready.card.name} ${ready.card.condition}, ${ready.card.total}역 중 ${ready.card.solved}역`}
            className="max-h-full max-w-full rounded-2xl ring-1 ring-foreground/13"
            style={{ maxHeight: "min(52svh, 520px)" }}
          />
        ) : error ? null : (
          <span className="text-sm text-muted-foreground">이미지 만드는 중…</span>
        )}
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-center text-[15px] font-bold text-destructive">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex gap-2">
        {shareable ? (
          <Button className="flex-1" onClick={() => void share()}>
            <Share2 />
            공유
          </Button>
        ) : null}
        <Button
          variant={shareable ? "secondary" : "default"}
          className="flex-1"
          disabled={!ready}
          onClick={save}
        >
          <Download />
          저장
        </Button>
        {canCopy() ? (
          <Button
            variant="secondary"
            className="flex-1"
            disabled={!ready}
            onClick={() => void copy()}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? "복사됨" : "복사"}
          </Button>
        ) : null}
      </div>
    </Sheet>
  );
}
