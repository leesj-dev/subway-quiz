"use client";

import { useState } from "react";
import { Check, Copy, Loader2, Play } from "lucide-react";

import { LinePicker, RuleOptions } from "@/components/GameOptions";
import { FieldLabel, ScreenFrame, ScreenTitle } from "@/components/screens/ScreenFrame";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import {
  MULTI_MODE_INFO,
  withRegion,
  type GameSettings,
  type MultiMode,
} from "@/lib/game";
import { countStations, REGION_IDS, REGIONS } from "@/lib/regions";
import type { Player } from "@/lib/room";
import { cn } from "@/lib/utils";

/**
 * 대기실. 왼쪽에는 방(코드·사람·방식), 오른쪽에는 판 설정을 둔다.
 * 참가자에게는 같은 화면을 읽기 전용으로 보여 준다(무엇이 정해졌는지 알아야 하니까).
 */
export function LobbyScreen({
  code,
  players,
  meId,
  isHost,
  mode,
  settings,
  connected,
  error,
  onModeChange,
  onSettingsChange,
  onStart,
  onLeave,
}: {
  code: string;
  players: Player[];
  meId: string;
  isHost: boolean;
  mode: MultiMode;
  settings: GameSettings;
  connected: boolean;
  error: string | null;
  onModeChange: (next: MultiMode) => void;
  onSettingsChange: (next: GameSettings) => void;
  onStart: () => Promise<void>;
  onLeave: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const region = REGIONS[settings.region];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 클립보드를 막아 둔 브라우저 — 코드는 화면에 그대로 보인다 */
    }
  };

  const start = async () => {
    setStarting(true);
    await onStart();
    setStarting(false);
  };

  // 지금 시작할 수 없는 까닭. 비어 있으면 시작할 수 있다.
  const waitingFor = !isHost
    ? "방장을 기다리는 중"
    : players.length < 2
      ? "상대를 기다리는 중"
      : settings.lines.length === 0
        ? "노선을 선택하세요"
        : null;

  return (
    <ScreenFrame
      backLabel="방 나가기"
      onBack={onLeave}
      aside={
        // 왼쪽 단과 같은 너비로 묶어야 안의 부품이 같은 크기로 나온다.
        <div className="@container lg:mx-auto lg:w-[min(42vw,67svh)]">
          <section className="mt-9 flex flex-col gap-6 lg:mt-0 lg:gap-[5cqw]">
            {isHost ? (
              <Segmented
                aria-label="지역"
                value={settings.region}
                onChange={(next) => onSettingsChange(withRegion(settings, next))}
                options={REGION_IDS.map((id) => ({ value: id, label: REGIONS[id].label }))}
              />
            ) : null}
            <p className="tnum text-[34px] leading-none font-bold tracking-tight lg:text-[8.2cqw]">
              {isHost ? null : `${region.label} `}
              {countStations(region, settings.lines)}역
            </p>
            <LinePicker settings={settings} onChange={onSettingsChange} readOnly={!isHost} />
            <RuleOptions settings={settings} onChange={onSettingsChange} readOnly={!isHost} />
          </section>
        </div>
      }
      footer={
        <Button
          size="xl"
          className="w-full"
          disabled={waitingFor !== null || starting}
          onClick={start}
        >
          {waitingFor ? (
            waitingFor
          ) : (
            <>
              {starting ? <Loader2 className="animate-spin" /> : <Play fill="currentColor" />}
              시작
            </>
          )}
        </Button>
      }
    >
      <div className="mt-5 flex items-end justify-between gap-3 lg:mt-[5cqw]">
        <FieldLabel>방 코드</FieldLabel>
        <Button
          variant="secondary"
          className="-mt-1 mb-1 h-11 pr-5 pl-4 lg:h-[8.5cqw] lg:text-[3.3cqw]"
          onClick={copy}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "복사했습니다" : "복사"}
        </Button>
      </div>
      <ScreenTitle className="text-[22.5cqw] tracking-[-0.02em] lg:text-[22.5cqw]">
        {code}
      </ScreenTitle>

      <ul className="mt-6 flex flex-wrap gap-2 font-bold tracking-tight lg:mt-[5cqw] lg:gap-[1.6cqw] lg:text-[3.7cqw]">
        {players.map((p) => (
          <li
            key={p.id}
            className="flex min-w-0 items-center gap-2 rounded-full bg-secondary px-4 py-2.5 leading-tight"
          >
            <span
              className="size-[0.75em] shrink-0 rounded-full"
              style={{ backgroundColor: p.color }}
            />
            <span className="truncate">{p.name}</span>
            {p.is_host || p.id === meId ? (
              <span className="shrink-0 text-muted-foreground">
                {[p.is_host && "방장", p.id === meId && "나"].filter(Boolean).join(", ")}
              </span>
            ) : null}
          </li>
        ))}
        {!connected ? (
          <li className="flex items-center gap-2 px-2 py-2.5 text-muted-foreground">
            <Loader2 className="size-[1.1em] animate-spin" />
            연결 중
          </li>
        ) : null}
      </ul>

      <div className="mt-6 lg:mt-[6cqw]">
        {isHost ? (
          <Segmented
            aria-label="방식"
            value={mode}
            onChange={onModeChange}
            options={(["territory", "versus"] as const).map((id) => ({
              value: id,
              label: MULTI_MODE_INFO[id].label,
            }))}
          />
        ) : (
          <p className="text-2xl font-bold tracking-tight lg:text-[5.4cqw]">
            {MULTI_MODE_INFO[mode].label}
          </p>
        )}
        <p
          className={cn(
            "mt-2.5 leading-relaxed text-muted-foreground lg:text-[3.2cqw]",
            isHost && "px-3",
          )}
        >
          {MULTI_MODE_INFO[mode].blurb}
        </p>
      </div>

      {error ? (
        <p role="alert" className="mt-4 font-bold text-destructive lg:text-[3.5cqw]">
          {error}
        </p>
      ) : null}
    </ScreenFrame>
  );
}
