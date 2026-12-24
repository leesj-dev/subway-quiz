"use client";

import { useState } from "react";
import { Check, Link2, Loader2, Play, Share } from "lucide-react";

import { LinePicker, RuleOptions } from "@/components/GameOptions";
import { LostNotice } from "@/components/LostNotice";
import { FieldLabel, ScreenFrame, ScreenTitle } from "@/components/screens/ScreenFrame";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import {
  MULTI_MODE_INFO,
  withRegion,
  type GameSettings,
} from "@/lib/game";
import { countStations, REGION_IDS, REGIONS } from "@/lib/regions";
import type { MatchSettings } from "@/lib/match";
import type { MatchView } from "@/lib/matchSession";
import { cn } from "@/lib/utils";

/**
 * 대기실. 왼쪽에는 방(코드·사람·방식), 오른쪽에는 판 설정을 둔다.
 * 참가자에게는 같은 화면을 읽기 전용으로 보여 준다(무엇이 정해졌는지 알아야 하니까).
 */
export function LobbyScreen({
  match,
  connected,
  error,
  onChange,
  onStart,
  onLeave,
}: {
  match: MatchView;
  connected: boolean;
  error: string | null;
  onChange: (next: MatchSettings) => void;
  onStart: () => Promise<void>;
  onLeave: () => void;
}) {
  const { code, players, me, isHost, settings } = match;
  const { mode } = settings;
  const region = REGIONS[settings.region];

  const [invited, setInvited] = useState(false);
  const [starting, setStarting] = useState(false);

  // 휴대폰에서는 메신저로 바로 보낼 수 있게 공유 창을 띄우고, 컴퓨터에서는 복사한다.
  const canShare =
    typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
  const invite = async () => {
    const url = `${window.location.origin}${window.location.pathname}?code=${code}`;
    try {
      if (canShare) {
        await navigator.share({ title: "지하철 게임", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setInvited(true);
      window.setTimeout(() => setInvited(false), 1500);
    } catch {
      /* 공유 창을 그냥 닫았거나 클립보드가 막힌 브라우저 — 코드는 화면에 그대로 보인다 */
    }
  };

  const start = async () => {
    setStarting(true);
    await onStart();
    setStarting(false);
  };

  // 판 설정 부품들은 방식(mode)을 모른다. 고친 것에 지금 방식을 다시 붙인다.
  const changeRules = (next: GameSettings) => onChange({ ...next, mode });

  // 지금 시작할 수 없는 까닭. 비어 있으면 시작할 수 있다.
  const waitingFor = !isHost
    ? "시작 대기 중"
    : players.filter((p) => p.online).length < 2
      ? "참가자 대기 중"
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
                onChange={(next) => changeRules(withRegion(settings, next))}
                options={REGION_IDS.map((id) => ({ value: id, label: REGIONS[id].label }))}
              />
            ) : null}
            <p className="tnum text-[34px] leading-none font-bold tracking-tight lg:text-[8.2cqw]">
              {isHost ? null : `${region.label} `}
              {countStations(region, settings.lines)}역
            </p>
            <LinePicker settings={settings} onChange={changeRules} readOnly={!isHost} />
            <RuleOptions settings={settings} onChange={changeRules} readOnly={!isHost} />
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
          onClick={invite}
        >
          {invited ? <Check /> : canShare ? <Share /> : <Link2 />}
          {invited ? "복사 완료" : canShare ? "초대 링크 공유" : "초대 링크 복사"}
        </Button>
      </div>
      <ScreenTitle className="text-[22.5cqw] tracking-[-0.02em] lg:text-[22.5cqw]">
        {code}
      </ScreenTitle>

      <ul className="mt-6 flex flex-wrap gap-2 font-bold tracking-tight lg:mt-[5cqw] lg:gap-[1.6cqw] lg:text-[3.7cqw]">
        {players.map((p) => (
          <li
            key={p.id}
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-full bg-secondary px-4 py-2.5 leading-tight transition-opacity",
              !p.online && "opacity-45",
            )}
          >
            <span
              className="size-[0.75em] shrink-0 rounded-full"
              style={{ backgroundColor: p.color }}
            />
            <span className="truncate">{p.name}</span>
            <span className="shrink-0 text-muted-foreground empty:hidden">
              {[p.isHost && "방장", p.id === me.id && "나", !p.online && "연결 끊김"]
                .filter(Boolean)
                .join(", ")}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-6 lg:mt-[6cqw]">
        {isHost ? (
          <Segmented
            aria-label="방식"
            value={mode}
            onChange={(next) => onChange({ ...settings, mode: next })}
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

      {connected ? null : <LostNotice />}
      {error ? (
        <p role="alert" className="mt-4 font-bold text-destructive lg:text-[3.5cqw]">
          {error}
        </p>
      ) : null}
    </ScreenFrame>
  );
}
