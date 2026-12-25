import { useState } from "react";
import { ArrowRight, Loader2, LogIn, Plus } from "lucide-react";

import { MapPreview } from "@/components/MapPreview";
import { OpenMatches, useOpenMatches } from "@/components/OpenMatches";
import { FieldLabel, PreviewArea, ScreenFrame } from "@/components/screens/ScreenFrame";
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
  /** 목록에서 누른 방. */
  const [picked, setPicked] = useState<string | null>(null);
  const matches = useOpenMatches();
  const canEnter = busy === null && name.trim() !== "";
  const canJoin = canEnter && code.length === CODE_LENGTH;

  return (
    <ScreenFrame
      title="멀티플레이"
      backLabel="처음으로"
      onBack={onBack}
      aside={
        <section className="mt-7 flex flex-1 flex-col lg:mt-0">
          {matches ? (
            <h2 className="mb-1.5 text-[15px] leading-tight font-bold tracking-tight lg:mb-3 lg:text-xl">
              공개방
            </h2>
          ) : null}
          {matches?.length ? (
            <div className="lg:scrollbar-thin lg:max-h-[76svh] lg:max-w-[560px] lg:overflow-y-auto">
              <OpenMatches
                matches={matches}
                joining={busy === "join" ? picked : null}
                disabled={!canEnter}
                onJoin={(next) => {
                  setPicked(next);
                  onJoin(next);
                }}
              />
            </div>
          ) : (
            <>
              {matches ? (
                <p className="text-[15px] text-muted-foreground">지금 열린 방이 없습니다.</p>
              ) : null}
              <PreviewArea>
                <MapPreview
                  region={region}
                  lines={REGIONS[region].lines.map((l) => l.id)}
                  className="size-full"
                />
              </PreviewArea>
            </>
          )}
        </section>
      }
      footer={
        // 코드를 다 적었으면(초대 링크로 들어온 경우 포함) 할 일은 참가다.
        code.length === CODE_LENGTH ? (
          <Button size="lg" className="w-full" disabled={!canJoin} onClick={() => onJoin(code)}>
            {busy === "join" ? <Loader2 className="animate-spin" /> : <LogIn />}
            참가
          </Button>
        ) : (
          <Button size="lg" className="w-full" disabled={!canEnter} onClick={onCreate}>
            {busy === "create" ? <Loader2 className="animate-spin" /> : <Plus />}방 만들기
          </Button>
        )
      }
    >
      <label className="mt-4 block lg:mt-0">
        <FieldLabel>닉네임</FieldLabel>
        <input
          // 검색 칸으로 두어야 아이폰이 연락처 자동 완성을 띄우지 않는다.
          type="search"
          name="player-search"
          enterKeyHint="done"
          value={name}
          maxLength={12}
          autoComplete="off"
          onChange={(e) => onNameChange(e.target.value)}
          className="h-13 w-full rounded-full bg-secondary px-5 text-[17px] font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-foreground"
        />
      </label>

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canJoin) onJoin(code);
        }}
      >
        <label htmlFor="room-code">
          <FieldLabel>방 코드로 참가</FieldLabel>
        </label>
        <div className="flex h-13 items-center rounded-full bg-secondary pr-1.5 pl-5 focus-within:ring-2 focus-within:ring-foreground">
          <input
            id="room-code"
            type="search"
            name="room-search"
            enterKeyHint="go"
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
            className="size-full min-w-0 bg-transparent text-xl font-bold tracking-[0.12em] uppercase outline-none placeholder:text-foreground/25"
          />
          <button
            type="submit"
            aria-label="참가"
            disabled={!canJoin}
            className={cn(
              "grid size-10 shrink-0 touch-manipulation place-items-center rounded-full transition-colors",
              canJoin || busy === "join"
                ? "bg-foreground text-background"
                : "text-muted-foreground",
            )}
          >
            {busy === "join" ? (
              <Loader2 className="size-5 animate-spin" />
            ) : (
              <ArrowRight className="size-5" />
            )}
          </button>
        </div>
      </form>

      {error ? (
        <p role="alert" className="mt-4 text-[15px] font-bold text-destructive">
          {error}
        </p>
      ) : null}
    </ScreenFrame>
  );
}
