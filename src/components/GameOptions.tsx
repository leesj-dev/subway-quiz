import { NumberField } from "@base-ui/react/number-field";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";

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
export function LineOptions({ settings, onChange, readOnly }: OptionProps) {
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
    <div className="flex flex-col gap-2.5">
      {!single && !readOnly ? (
        <Segmented
          aria-label="노선 묶음"
          value={current}
          options={choices.map(({ label }) => ({ value: label, label }))}
          onChange={(label) =>
            onChange({
              ...settings,
              lines: choices.find((c) => c.label === label)?.lines ?? [],
            })
          }
          // 고른 묶음을 다시 누르면 모두 끈다.
          onClear={() => onChange({ ...settings, lines: [] })}
          className={cn(groups.length < 2 && "w-fit")}
        />
      ) : null}

      {/* 동그라미 사이의 틈까지 버튼이라 촘촘해도 잘못 누르지 않는다. */}
      <div
        className={cn(
          "-mx-1",
          lines.length > 8 ? "grid grid-cols-8" : "flex flex-wrap",
        )}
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
                "touch-manipulation rounded-full p-1 transition-[filter,opacity] duration-150 enabled:active:brightness-90",
                lines.length <= 8 && "size-12",
                on
                  ? "enabled:hover:brightness-90"
                  : "opacity-28 grayscale enabled:hover:opacity-45",
              )}
            >
              <LineSymbol line={line} className="aspect-square h-auto" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Roll = { from: number; to: number; id: number };

/** 단추로 바꾼 숫자가 굴러가는 모습. 입력칸 위에 잠깐 겹치고, 바뀐 자리만 움직인다. */
function RollingNumber({ from, to, onEnd }: Roll & { onEnd: () => void }) {
  const size = Math.max(String(from).length, String(to).length);
  const [before, after] = [from, to].map((n) => String(n).padStart(size));
  const up = to > from;

  return (
    <span
      aria-hidden
      onAnimationEnd={onEnd}
      className="tnum pointer-events-none absolute inset-0 flex items-center justify-end overflow-hidden whitespace-pre"
    >
      {after.split("").map((digit, i) =>
        digit === before[i] ? (
          <span key={i}>{digit}</span>
        ) : (
          <span key={i} className="relative">
            <span className={up ? "animate-roll-in-up" : "animate-roll-in-down"}>{digit}</span>
            <span
              className={cn(
                "absolute right-0",
                up ? "animate-roll-out-up" : "animate-roll-out-down",
              )}
            >
              {before[i]}
            </span>
          </span>
        ),
      )}
    </span>
  );
}

/** 제한시간과 역 눈금. */
export function RuleOptions({ settings, onChange, readOnly }: OptionProps) {
  const { maxMinutes } = REGIONS[settings.region];
  // 역이 적은 지역은 몇 분이면 끝나므로 1분씩, 나머지는 5분씩 움직인다.
  const step = maxMinutes <= 15 ? 1 : 5;
  const { minutes } = settings;
  const [roll, setRoll] = useState<Roll | null>(null);
  const rolling = roll?.to === minutes ? roll : null;

  const setMinutes = (value: number, pressed = false) => {
    const next = Math.min(maxMinutes, Math.max(1, value));
    setRoll(
      pressed && next !== minutes
        ? { from: minutes, to: next, id: (roll?.id ?? 0) + 1 }
        : null,
    );
    onChange({ ...settings, minutes: next });
  };

  return (
    <div className="flex flex-col text-[15px] font-bold tracking-tight">
      <div className="flex h-12 items-center justify-between">
        <span>제한시간</span>
        {readOnly ? (
          <span className="tnum">{minutes}분</span>
        ) : (
          <NumberField.Root
            value={minutes}
            min={1}
            max={maxMinutes}
            step={step}
            onValueChange={(value, { reason }) => {
              if (value === null) return;
              // 버튼은 5분 단위에 맞춰 움직인다. 1에서 늘리면 6이 아니라 5가 된다.
              if (reason === "increment-press") setMinutes((Math.floor(minutes / step) + 1) * step, true);
              else if (reason === "decrement-press") setMinutes((Math.ceil(minutes / step) - 1) * step, true);
              else setMinutes(Math.round(value));
            }}
          >
            <NumberField.Group className="flex items-center rounded-full bg-secondary p-[3px]">
              <NumberField.Decrement
                aria-label={`${step}분 줄이기`}
                className="grid size-9 touch-manipulation place-items-center rounded-full transition-colors select-none hover:bg-accent active:bg-foreground/15 data-disabled:text-muted-foreground/50"
              >
                <Minus className="size-4" />
              </NumberField.Decrement>
              <label className="flex cursor-text items-baseline justify-center px-1 text-[17px]">
                <span className="relative">
                  <NumberField.Input
                    aria-label="제한시간(분)"
                    onFocus={(e) => e.currentTarget.select()}
                    className={cn(
                      "tnum w-[1.5em] bg-transparent text-right outline-none",
                      rolling && "text-transparent",
                    )}
                  />
                  {rolling ? (
                    <RollingNumber key={rolling.id} {...rolling} onEnd={() => setRoll(null)} />
                  ) : null}
                </span>
                분
              </label>
              <NumberField.Increment
                aria-label={`${step}분 늘리기`}
                className="grid size-9 touch-manipulation place-items-center rounded-full transition-colors select-none hover:bg-accent active:bg-foreground/15 data-disabled:text-muted-foreground/50"
              >
                <Plus className="size-4" />
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        )}
      </div>

      <div className="flex h-12 items-center justify-between">
        <span>역 눈금</span>
        {readOnly ? (
          <span>{settings.showMarks ? "켬" : "끔"}</span>
        ) : (
          <Switch
            checked={settings.showMarks}
            aria-label="역 눈금 표시"
            onCheckedChange={(showMarks) => onChange({ ...settings, showMarks })}
          />
        )}
      </div>
    </div>
  );
}
