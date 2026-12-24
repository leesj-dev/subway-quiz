"use client";

import { useState } from "react";
import { ArrowRight, Loader2, LogIn, Plus } from "lucide-react";

import { MapPreview } from "@/components/MapPreview";
import { FieldLabel, PreviewArea, ScreenFrame, ScreenTitle } from "@/components/screens/ScreenFrame";
import { Button } from "@/components/ui/button";
import { REGIONS, type RegionId } from "@/lib/regions";
import { cn } from "@/lib/utils";

const CODE_LENGTH = 6;

export function MultiEntryScreen({
  region,
  name,
  initialCode = "",
  onNameChange,
  onCreate,
  onJoin,
  busy,
  error,
  onBack,
}: {
  region: RegionId;
  name: string;
  /** ?code=ABCDEF 로 들어온 경우 미리 채워 둔다. */
  initialCode?: string;
  onNameChange: (next: string) => void;
  onCreate: () => void;
  onJoin: (code: string) => void;
  busy: "create" | "join" | null;
  error: string | null;
  onBack: () => void;
}) {
  const [code, setCode] = useState(initialCode);
  const canEnter = busy === null && name.trim() !== "";
  const canJoin = canEnter && code.length === CODE_LENGTH;

  return (
    <ScreenFrame
      backLabel="처음으로"
      onBack={onBack}
      aside={
        <PreviewArea>
          <MapPreview
            region={region}
            lines={REGIONS[region].lines.map((l) => l.id)}
            className="size-full"
          />
        </PreviewArea>
      }
      footer={
        // 코드를 다 적었으면(초대 링크로 들어온 경우 포함) 할 일은 참가다.
        code.length === CODE_LENGTH ? (
          <Button size="xl" className="w-full" disabled={!canJoin} onClick={() => onJoin(code)}>
            {busy === "join" ? <Loader2 className="animate-spin" /> : <LogIn />}
            참가
          </Button>
        ) : (
          <Button size="xl" className="w-full" disabled={!canEnter} onClick={onCreate}>
            {busy === "create" ? <Loader2 className="animate-spin" /> : <Plus />}방 만들기
          </Button>
        )
      }
    >
      <ScreenTitle className="mt-5 text-[21.5cqw] lg:mt-[4.5cqw] lg:text-[21cqw]">
        멀티플레이
      </ScreenTitle>

      <label className="mt-9 block lg:mt-[8cqw]">
        <FieldLabel>닉네임</FieldLabel>
        <input
          value={name}
          maxLength={12}
          autoComplete="off"
          onChange={(e) => onNameChange(e.target.value)}
          className="h-16 w-full rounded-full bg-secondary px-6 text-2xl font-bold tracking-tight outline-none focus-visible:ring-[3px] focus-visible:ring-foreground lg:h-[14cqw] lg:px-[5cqw] lg:text-[5.4cqw]"
        />
      </label>

      <form
        className="mt-7 lg:mt-[6cqw]"
        onSubmit={(e) => {
          e.preventDefault();
          if (canJoin) onJoin(code);
        }}
      >
        <label htmlFor="room-code">
          <FieldLabel>방 코드로 참가</FieldLabel>
        </label>
        <div className="flex h-16 items-center rounded-full bg-secondary pr-2 pl-6 focus-within:ring-[3px] focus-within:ring-foreground lg:h-[14cqw] lg:pr-[1.8cqw] lg:pl-[5cqw]">
          <input
            id="room-code"
            value={code}
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={CODE_LENGTH}
            placeholder="ABCDEF"
            onChange={(e) =>
              setCode(
                e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z]/g, "")
                  .slice(0, CODE_LENGTH),
              )
            }
            className="size-full min-w-0 bg-transparent text-[clamp(24px,8.4cqw,34px)] font-bold tracking-[0.14em] uppercase outline-none placeholder:text-foreground/25 lg:text-[7.4cqw]"
          />
          <button
            type="submit"
            aria-label="참가"
            disabled={!canJoin}
            className={cn(
              "grid aspect-square h-12 shrink-0 place-items-center rounded-full transition-colors lg:h-[10.4cqw]",
              canJoin || busy === "join"
                ? "bg-foreground text-background"
                : "text-muted-foreground",
            )}
          >
            {busy === "join" ? (
              <Loader2 className="size-6 animate-spin lg:size-[4.8cqw]" />
            ) : (
              <ArrowRight className="size-6 lg:size-[4.8cqw]" />
            )}
          </button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-4 font-bold text-destructive lg:text-[3.5cqw]">
          {error}
        </p>
      ) : null}
    </ScreenFrame>
  );
}
