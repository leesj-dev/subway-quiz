"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";

import { LineSymbol } from "@/components/LineSymbol";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import type { GameSettings } from "@/lib/game";
import { REGIONS } from "@/lib/regions";
import { cn } from "@/lib/utils";

/*
  설정 화면과 대기실이 함께 쓰는 판 설정.
  대기실의 참가자에게는 readOnly로 같은 모양을 보여 주기만 한다.
*/
type OptionProps = {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  readOnly?: boolean;
};

const sameLines = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((line) => b.includes(line));

/** 묶음 단추와 노선 동그라미. 눌러서 켜고 끈다. */
export function LinePicker({ settings, onChange, readOnly }: OptionProps) {
  const { lines, groups } = REGIONS[settings.region];
  const choices = [{ label: "전체", lines: lines.map((l) => l.id) }, ...groups];
  const current = choices.find((c) => sameLines(c.lines, settings.lines))?.label ?? null;
  const single = lines.length === 1;

  // 하나씩 켜고 꺼도 늘 노선도의 순서를 지킨다.
  const toggle = (id: string) =>
    onChange({
      ...settings,
      lines: lines
        .map((l) => l.id)
        .filter((l) => (l === id) !== settings.lines.includes(l)),
    });

  return (
    <div className="flex flex-col gap-[4.6cqw] lg:gap-[4cqw]">
      {!single && !readOnly ? (
        <Segmented
          aria-label="노선 묶음"
          value={current}
          options={choices.map(({ label }) => ({ value: label, label }))}
          // 고른 묶음을 다시 누르면 모두 끈다.
          onChange={(label) =>
            onChange({
              ...settings,
              lines:
                label === current
                  ? []
                  : (choices.find((c) => c.label === label)?.lines ?? []),
            })
          }
          className={cn(groups.length < 2 && "w-fit")}
        />
      ) : null}

      <div
        style={{ "--cols": lines.length > 8 ? 6 : lines.length > 6 ? 4 : lines.length } as React.CSSProperties}
        className="grid grid-cols-[repeat(var(--cols),14cqw)] gap-[3.2cqw] lg:grid-cols-[repeat(8,10.4cqw)] lg:gap-[2.4cqw]"
      >
        {lines.map((line) => {
          const on = settings.lines.includes(line.id);
          return (
            <button
              key={line.id}
              type="button"
              aria-pressed={on}
              aria-label={`${line.id} ${line.stationCount}역`}
              title={`${line.id} ${line.stationCount}역`}
              // 노선이 하나뿐인 지역에서는 끌 수 없다.
              disabled={readOnly || single}
              onClick={() => toggle(line.id)}
              className={cn(
                "aspect-square rounded-full transition-[filter,opacity] duration-200",
                on ? "enabled:hover:brightness-90" : "opacity-28 grayscale enabled:hover:opacity-45",
              )}
            >
              <LineSymbol line={line} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** 제한시간과 역 눈금. 좁은 화면에서는 두 줄, 넓은 화면에서는 한 줄. */
export function RuleOptions({ settings, onChange, readOnly }: OptionProps) {
  const { maxMinutes } = REGIONS[settings.region];
  // 역이 적은 지역은 몇 분이면 끝나므로 1분씩, 나머지는 5분씩 움직인다.
  const step = maxMinutes <= 15 ? 1 : 5;
  const { minutes } = settings;

  const setMinutes = (value: number) =>
    onChange({ ...settings, minutes: Math.min(maxMinutes, Math.max(1, value)) });

  return (
    <div className="flex flex-col gap-3 text-xl font-bold tracking-tight lg:flex-row lg:items-center lg:gap-[8cqw] lg:text-[4.1cqw]">
      <div className="flex items-center justify-between lg:gap-[3.3cqw]">
        <span>제한시간</span>
        <div className="flex items-center gap-1.5 lg:gap-[1.2cqw]">
          {!readOnly ? (
            <RoundButton
              label={`${step}분 줄이기`}
              disabled={minutes <= 1}
              onClick={() => setMinutes((Math.ceil(minutes / step) - 1) * step)}
            >
              <Minus />
            </RoundButton>
          ) : null}
          {readOnly ? (
            <span className="tnum text-[32px] lg:text-[7.4cqw]">{minutes}분</span>
          ) : (
            <MinutesInput key={minutes} value={minutes} onCommit={setMinutes} />
          )}
          {!readOnly ? (
            <RoundButton
              label={`${step}분 늘리기`}
              disabled={minutes >= maxMinutes}
              onClick={() => setMinutes((Math.floor(minutes / step) + 1) * step)}
            >
              <Plus />
            </RoundButton>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-[46px] items-center justify-between lg:gap-[2.6cqw]">
        <span>역 눈금</span>
        {readOnly ? (
          <span>{settings.showMarks ? "켬" : "끔"}</span>
        ) : (
          <Switch
            size="lg"
            checked={settings.showMarks}
            aria-label="역 눈금 표시"
            onCheckedChange={(showMarks) => onChange({ ...settings, showMarks })}
          />
        )}
      </div>
    </div>
  );
}

/** 숫자를 눌러 직접 고칠 수도 있다. 다 치고 나서 반영한다. */
function MinutesInput({
  value,
  onCommit,
}: {
  value: number;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const commit = () => {
    if (draft && Number(draft) !== value) onCommit(Number(draft));
    else setDraft(String(value));
  };

  return (
    <label className="flex min-w-[88px] cursor-text items-baseline justify-center rounded-2xl text-[32px] leading-none focus-within:bg-secondary lg:min-w-[19cqw] lg:text-[7.4cqw]">
      <input
        value={draft}
        inputMode="numeric"
        maxLength={2}
        aria-label="제한시간(분)"
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        style={{ width: `${Math.max(1, draft.length) * 0.66}em` }}
        className="tnum bg-transparent py-1 text-right outline-none"
      />
      분
    </label>
  );
}

function RoundButton({
  label,
  children,
  ...props
}: { label: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      className="grid size-[46px] place-items-center rounded-full bg-secondary transition-colors enabled:hover:bg-accent disabled:text-muted-foreground/50 lg:size-[8.9cqw] [&_svg]:size-[22px] lg:[&_svg]:size-[4.1cqw]"
      {...props}
    >
      {children}
    </button>
  );
}
