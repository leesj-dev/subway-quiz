import { NumberField } from "@base-ui/react/number-field";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";

import { LineSymbol } from "@/components/LineSymbol";
import { RollingDigits } from "@/components/ui/rolling-number";
import { Switch } from "@/components/ui/switch";
import { type GameSettings, type SoloMode, stepMinutes, withLines } from "@/lib/game";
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
export function LineOptions({
  settings,
  mode,
  meta,
  onChange,
  readOnly,
}: OptionProps & {
  /** 혼자 할 때의 방식. 노선에 따라 잡는 제한시간이 달라진다. */
  mode?: SoloMode;
  /** '노선' 옆에 옅게 붙는 말. */
  meta?: React.ReactNode;
}) {
  const { lines, groups } = REGIONS[settings.region];
  const choices = [{ label: "전체", lines: lines.map((l) => l.id) }, ...groups];
  const current = choices.find((c) => sameLines(c.lines, settings.lines))?.label ?? null;
  const single = lines.length === 1;

  // 묶음이 통째로 켜져 있을 때 그 안의 노선을 누르면 그 노선만 남긴다. 한 노선만 고르기 쉽다.
  // 그다음부터는 하나씩 켜고 끈다. 늘 노선도의 순서를 지킨다.
  const pick = (id: string) => {
    const solo = current !== null && settings.lines.length > 1 && settings.lines.includes(id);
    const next = solo
      ? [id]
      : lines.map((l) => l.id).filter((l) => (l === id) !== settings.lines.includes(l));
    onChange(withLines(settings, next, mode));
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex min-h-12 items-center justify-between gap-3 text-[15px] font-bold tracking-tight whitespace-nowrap">
        <p>
          노선
          {meta ? <span className="tnum ml-2 text-muted-foreground">{meta}</span> : null}
        </p>
        {!single && !readOnly ? (
          <div role="group" aria-label="노선 묶음" className="-mr-2.5 flex">
            {choices.map((choice) => {
              const on = choice.label === current;
              return (
                <button
                  key={choice.label}
                  type="button"
                  aria-pressed={on}
                  // 고른 묶음을 다시 누르면 모두 끈다.
                  onClick={() => onChange(withLines(settings, on ? [] : choice.lines, mode))}
                  className={cn(
                    "h-10 touch-manipulation rounded-full px-2.5 transition-colors",
                    on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {choice.label}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* 동그라미 사이의 틈까지 버튼이라 촘촘해도 잘못 누르지 않는다. */}
      <div
        className={cn(
          "-mx-1",
          lines.length > 8 ? "grid grid-cols-8" : "flex",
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
              onClick={() => pick(line.id)}
              className={cn(
                "touch-manipulation rounded-full p-1 transition-[filter,opacity] duration-150 enabled:active:brightness-90",
                // 좁으면 동그라미를 줄여서라도 한 줄에 둔다.
                lines.length <= 8 && "max-w-12 min-w-0 flex-1",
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

/** 제한시간과 역 눈금. */
export function RuleOptions({ settings, onChange, readOnly }: OptionProps) {
  const { maxMinutes } = REGIONS[settings.region];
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
            onValueChange={(value, { reason }) => {
              if (value === null) return;
              // 버튼은 자주 쓰는 값들 사이를 오간다. 1분씩 맞추려면 숫자를 직접 적는다.
              if (reason === "increment-press") setMinutes(stepMinutes(settings.region, minutes, 1), true);
              else if (reason === "decrement-press") setMinutes(stepMinutes(settings.region, minutes, -1), true);
              else setMinutes(Math.round(value));
            }}
          >
            <NumberField.Group className="flex items-center rounded-full bg-secondary p-[3px]">
              <NumberField.Decrement
                aria-label="제한시간 줄이기"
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
                    // 굴러가는 동안만 입력칸 위에 겹쳐 놓는다.
                    <span
                      key={rolling.id}
                      aria-hidden
                      onAnimationEnd={() => setRoll(null)}
                      className="tnum pointer-events-none absolute inset-0 flex items-center justify-end overflow-hidden whitespace-pre"
                    >
                      <RollingDigits from={rolling.from} to={rolling.to} />
                    </span>
                  ) : null}
                </span>
                분
              </label>
              <NumberField.Increment
                aria-label="제한시간 늘리기"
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
