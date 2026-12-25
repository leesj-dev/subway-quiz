import { useEffect, useImperativeHandle, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ArrowRight, Check, X } from "lucide-react";

import { LineSymbol } from "@/components/LineSymbol";
import type { LineMeta } from "@/lib/data/generated";
import { focusWithoutScroll } from "@/lib/focusInput";
import { cn } from "@/lib/utils";

export type Feedback = {
  kind: "correct" | "wrong" | "duplicate";
  /** 방금 낸 답. 정답이 아니면 새로 입력하기 전까지 입력칸에 남겨 보여 준다. */
  word: string;
  /** 오른쪽에 개수 대신 띄울 말. */
  label?: string;
};

export type AnswerPlateHandle = {
  focus: () => void;
  blur: () => void;
  show: (feedback: Feedback) => void;
};

const SHOW_MS = 1500;

/**
 * 역명판 모양의 입력칸. 고른 노선 색 띠가 화면을 가로지르고, 흰 판에 역 이름을 쓴다.
 */
export function AnswerPlate({
  ref,
  line,
  solved,
  count,
  disabled,
  onSubmit,
  onPickLine,
  className,
}: {
  ref: React.Ref<AnswerPlateHandle>;
  line: LineMeta | null;
  solved: number;
  /** 오른쪽에 노선별 개수 대신 띄울 말. */
  count?: string;
  disabled: boolean;
  onSubmit: (value: string) => void;
  /** 노선을 고르지 않은 채 입력칸을 눌렀을 때. */
  onPickLine: () => void;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const plateRef = useRef<HTMLFormElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const committedAt = useRef(0);
  const committed = useRef("");
  // 조합이 끝나면 채점하려고 기다리는 중인 타이머.
  const pending = useRef<number | undefined>(undefined);

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  // 다음 답을 치기 시작하면 앞 답의 글자는 바로 비켜 줘야 한다.
  const [typing, setTyping] = useState(false);

  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      window.clearTimeout(pending.current);
    },
    [],
  );

  useImperativeHandle(ref, () => ({
    focus: () => {
      if (inputRef.current) focusWithoutScroll(inputRef.current);
    },
    blur: () => inputRef.current?.blur(),
    show: (next) => {
      setFeedback(next);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setFeedback(null), SHOW_MS);
      if (
        next.kind === "wrong" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        plateRef.current?.animate(
          [0, -8, 7, -5, 3, -2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
          { duration: 320, easing: "ease-out" },
        );
      }
    },
  }));

  /** 입력칸을 읽고 비운 뒤 채점한다. */
  const commit = () => {
    window.clearTimeout(pending.current);
    pending.current = undefined;
    const input = inputRef.current;
    if (!input) return;
    const value = input.value.trim();
    input.value = "";
    // 조합을 끝낸 Enter가 한 번 더 오면서 마지막 글자만 되살아난 것은 새 답이 아니다.
    const now = performance.now();
    if (now - committedAt.current < 100 && committed.current.endsWith(value)) return;
    committedAt.current = now;
    committed.current = value;
    // 칸을 비우는 것과 결과를 띄우는 것이 한 화면에 그려져야 글자가 깜빡이지 않는다.
    flushSync(() => {
      setTyping(false);
      if (value) onSubmit(value);
    });
    // Enter가 한글 조합을 끝내면서 input 이벤트를 한 번 더 흘린다.
    // 그 이벤트가 방금 지운 글자를 되돌려 놓으므로 다음 틱에 한 번 더 비운다.
    setTimeout(() => {
      if (inputRef.current) inputRef.current.value = "";
    }, 0);
    // 계속 이어서 치는 게 기본이다. 모바일에서 키보드가 내려가면 매번 다시 눌러야 한다.
    input.focus();
  };

  const color = line?.color ?? "var(--foreground)";
  const shown = line ? feedback : null;
  // 맞힌 답은 노선도에 뜨므로 입력칸은 바로 비워 둔다.
  const word = shown && shown.kind !== "correct" && !typing ? shown.word : null;

  return (
    <div className={cn("relative flex justify-center", className)}>
      <div
        className="absolute inset-x-0 top-1/2 h-3 -translate-y-1/2 transition-colors duration-200 lg:h-4"
        style={{ backgroundColor: color }}
      />
      <form
        ref={plateRef}
        style={{ borderColor: color }}
        className={cn(
          "relative mx-3 flex h-14 w-full max-w-[480px] items-center gap-2.5 rounded-full border-[5px] bg-card pr-1 pl-2",
          "transition-[border-color] duration-200 lg:mx-6 lg:h-16 lg:gap-3 lg:border-[6px] lg:pr-1.5 lg:pl-2.5",
        )}
        onSubmit={(e) => {
          e.preventDefault();
          commit();
        }}
      >
        {line ? (
          <span className="size-8 shrink-0 lg:size-9">
            <LineSymbol line={line} />
          </span>
        ) : null}

        <span className="relative flex h-full min-w-0 flex-1 items-center">
          {/*
            값을 리액트가 들고 있지 않는 이유: 한글 조합 중에 value를 되돌려 쓰면
            IME가 글자를 다시 밀어 넣어 입력칸이 비워지지 않는다. ref로 읽고 지운다.
          */}
          <input
            ref={inputRef}
            defaultValue=""
            disabled={disabled || !line}
            onInput={(e) => {
              // 제출 직후 한 번 더 오는 조합 끝 이벤트는 새 입력이 아니다.
              if (performance.now() - committedAt.current < 60) return;
              setTyping(e.currentTarget.value !== "");
            }}
            onKeyDown={(e) => {
              // 조합 중(마지막 글자가 아직 완성 전)인 Enter는 브라우저가 폼 제출로
              // 넘기지 않는다. 한글로 치면 늘 그 상태라 직접 처리해야 한다.
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (!e.nativeEvent.isComposing) return commit();
              // 조합 중에 칸을 비우면 마지막 글자가 되살아나므로 조합이 끝난 뒤에 채점한다.
              // 조합이 끝났다고 알려 주지 않는 키보드도 있어 잠깐만 기다린다.
              window.clearTimeout(pending.current);
              pending.current = window.setTimeout(commit, 80);
            }}
            onCompositionEnd={() => {
              if (pending.current !== undefined) commit();
            }}
            // 아이폰은 autoComplete="off"여도 '이름'이라는 말이나 일반 글자 칸을 보고
            // 연락처 자동 완성을 띄운다. 검색 칸으로 두고 문구에서 '이름'을 뺀다.
            type="search"
            name="station-search"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="send"
            onTouchEnd={(e) => {
              // 브라우저에 맡기면 iOS가 페이지를 밀어 올린다. 누른 그 순간에 직접 포커스를 준다.
              if (document.activeElement === e.currentTarget || !line || disabled) return;
              e.preventDefault();
              focusWithoutScroll(e.currentTarget);
            }}
            placeholder={!line ? "" : word ? "" : "역명"}
            aria-label={line ? `${line.id} 역명` : "노선을 선택하세요"}
            // 줄 높이를 글자 크기로 고정한다. 폰트에 없는 글자가 섞여도 글줄이 밀리지 않는다.
            className={cn(
              "size-full min-w-0 bg-transparent text-[20px] leading-[1.4] font-bold tracking-tight outline-none lg:text-2xl lg:leading-[1.4]",
              "placeholder:font-bold placeholder:text-muted-foreground/60",
              word && "caret-transparent",
            )}
          />
          {word ? (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 flex items-center text-[20px] leading-[1.4] font-bold tracking-tight lg:text-2xl lg:leading-[1.4]",
                shown?.kind === "wrong" && "text-destructive line-through",
                shown?.kind === "duplicate" && "text-muted-foreground",
              )}
            >
              <span className="truncate">{word}</span>
            </span>
          ) : null}
        </span>

        {line ? (
          <>
            <span
              className={cn(
                "tnum shrink-0 text-sm font-bold whitespace-nowrap text-muted-foreground lg:text-base",
                shown?.kind === "wrong" && "text-destructive",
              )}
            >
              {shown?.label ?? count ?? `${solved}/${line.stationCount}`}
            </span>
            {/*
              pointerdown을 막아 포커스가 입력칸에 그대로 남게 한다.
              버튼으로 포커스가 옮겨가면 모바일 키보드가 내려갔다 올라오길 반복한다.
            */}
            <button
              type="submit"
              aria-label="제출"
              disabled={disabled}
              onPointerDown={(e) => e.preventDefault()}
              onMouseDown={(e) => e.preventDefault()}
              className={cn(
                "grid size-[38px] shrink-0 touch-manipulation place-items-center rounded-full bg-foreground text-background transition-colors duration-150 lg:size-11",
                shown?.kind === "correct" && "bg-[#0b7a43] text-white",
                shown?.kind === "wrong" && "bg-[#c81e1e] text-white",
              )}
            >
              {shown?.kind === "correct" ? (
                <Check className="size-5" />
              ) : shown?.kind === "wrong" ? (
                <X className="size-5" />
              ) : (
                <ArrowRight className="size-5" />
              )}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={onPickLine}
            className="absolute inset-0 rounded-full text-[17px] font-bold tracking-tight disabled:text-muted-foreground lg:text-lg"
          >
            노선을 선택하세요
          </button>
        )}
      </form>

      <span role="status" className="sr-only">
        {shown
          ? `${shown.word} ${shown.label ?? (shown.kind === "correct" ? "정답" : "")}`
          : ""}
      </span>
    </div>
  );
}
