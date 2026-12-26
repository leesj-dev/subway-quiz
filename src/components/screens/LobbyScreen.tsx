import { useLayoutEffect, useRef, useState } from "react";
import { Check, Link2, Loader2, Play, Share, X } from "lucide-react";

import { Crumbs } from "@/components/Crumbs";
import { LineOptions, RuleOptions } from "@/components/GameOptions";
import { LostNotice } from "@/components/LostNotice";
import { ScreenFrame } from "@/components/screens/ScreenFrame";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { MULTI_MODE_INFO, withRegion, type GameSettings } from "@/lib/game";
import { countStations, REGION_IDS, REGIONS } from "@/lib/regions";
import type { MatchSettings } from "@/lib/match";
import type { MatchView } from "@/lib/matchSession";
import { cn } from "@/lib/utils";

/**
 * 대기실. 방(코드·사람)과 게임 설정을 한 덩어리씩 묶는다.
 * 참가자에게는 같은 화면을 읽기 전용으로 보여 준다(무엇이 정해졌는지 알아야 하니까).
 */
export function LobbyScreen({
  match,
  connected,
  error,
  onChange,
  onPublicChange,
  onKick,
  onStart,
  onLeave,
}: {
  match: MatchView;
  connected: boolean;
  error: string | null;
  onChange: (next: MatchSettings) => void;
  onPublicChange: (next: boolean) => Promise<unknown>;
  onKick: (player: string) => void;
  onStart: () => Promise<void>;
  onLeave: () => void;
}) {
  const { code, players, isHost, isPublic, settings } = match;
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

  // 스위치는 누르자마자 움직이고, 서버가 답하면 서버의 값을 따른다.
  const [turning, setTurning] = useState<boolean | null>(null);
  const changePublic = async (next: boolean) => {
    setTurning(next);
    await onPublicChange(next);
    setTurning(null);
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
      title="대기실"
      backLabel="방 나가기"
      onBack={onLeave}
      aside={
        <section
          aria-label="게임 설정"
          className="mt-3 w-full rounded-3xl bg-card p-4 pb-2 lg:mx-auto lg:mt-0 lg:max-w-[480px] lg:p-6 lg:pb-4"
        >
          {isHost ? (
            <>
              <Segmented
                aria-label="방식"
                value={mode}
                onChange={(next) => onChange({ ...settings, mode: next })}
                options={(["territory", "versus"] as const).map((id) => ({
                  value: id,
                  label: MULTI_MODE_INFO[id].label,
                }))}
              />
              <p className="mt-2 mb-4 px-1 text-sm text-muted-foreground">
                {MULTI_MODE_INFO[mode].blurb}
              </p>
              <Segmented
                aria-label="지역"
                value={settings.region}
                onChange={(next) => changeRules(withRegion(settings, next))}
                options={REGION_IDS.map((id) => ({ value: id, label: REGIONS[id].label }))}
                className="mb-1"
              />
            </>
          ) : (
            <>
              <Crumbs
                path={[region.label, MULTI_MODE_INFO[mode].label]}
                className="text-[17px] font-bold tracking-tight"
              />
              <p className="mt-1 text-sm text-muted-foreground">{MULTI_MODE_INFO[mode].blurb}</p>
            </>
          )}
          <LineOptions
            settings={settings}
            meta={`${countStations(region, settings.lines)}역`}
            onChange={changeRules}
            readOnly={!isHost}
          />
          <div className="mt-2">
            <RuleOptions settings={settings} onChange={changeRules} readOnly={!isHost} />
          </div>
        </section>
      }
      footer={
        <Button
          size="lg"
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
      <section aria-label="방" className="mt-2 rounded-3xl bg-card p-4 lg:mt-0 lg:p-6">
        <div className="flex items-center justify-between gap-3">
          <p
            aria-label={`방 코드 ${code}`}
            className="text-[28px] leading-none font-bold tracking-[0.04em] lg:text-[32px]"
          >
            {code}
          </p>
          <Button variant="secondary" onClick={invite}>
            {invited ? <Check /> : canShare ? <Share /> : <Link2 />}
            {invited ? "복사 완료" : canShare ? "초대" : "링크 복사"}
          </Button>
        </div>

        <PlayerList players={players} me={match.me.id} onKick={isHost ? onKick : undefined} />

        {isHost ? (
          <div className="mt-3 -mb-2 flex h-12 items-center justify-between gap-4 text-[15px] font-bold tracking-tight">
            <span>공개방 목록에 표시</span>
            <Switch
              aria-label="공개방 목록에 표시"
              checked={turning ?? isPublic}
              disabled={turning !== null}
              onCheckedChange={(next) => void changePublic(next)}
            />
          </div>
        ) : null}
      </section>

      {connected ? null : <LostNotice />}
      {error ? (
        <p role="alert" className="mt-4 text-[15px] font-bold text-destructive">
          {error}
        </p>
      ) : null}
    </ScreenFrame>
  );
}

type Players = MatchView["players"];

const LEAVE_MS = 180;

/** 방에 있는 사람들. 들어오면 튀어나오고, 나가면 사라진 뒤 옆 이름이 그 자리로 당겨진다. */
function PlayerList({
  players,
  me,
  onKick,
}: {
  players: Players;
  me: string;
  /** 방장에게만 있다. */
  onKick?: (player: string) => void;
}) {
  const [kicking, setKicking] = useState<Players[number] | null>(null);
  const [asking, setAsking] = useState(false);
  const [shown, setShown] = useState(players);
  const [latest, setLatest] = useState(players);
  if (latest !== players) {
    // 나간 사람은 사라지는 동안 제자리에 남긴다.
    const next = [...players];
    shown.forEach((p, i) => {
      if (!players.some(({ id }) => id === p.id)) next.splice(i, 0, p);
    });
    setLatest(players);
    setShown(next);
  }
  const here = new Set(players.map((p) => p.id));
  const leaving = shown.some((p) => !here.has(p.id));

  useLayoutEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(
      () => setShown((prev) => prev.filter((p) => latest.some(({ id }) => id === p.id))),
      LEAVE_MS,
    );
    return () => window.clearTimeout(timer);
  }, [leaving, latest]);

  // 자리가 바뀐 이름은 있던 곳에서 새 자리로 미끄러진다.
  const listRef = useRef<HTMLUListElement>(null);
  const spots = useRef(new Map<string, { x: number; y: number }>());
  // 처음부터 있던 사람은 튀어나오지 않는다.
  const [first] = useState(() => new Set(players.map((p) => p.id)));
  useLayoutEffect(() => {
    const before = spots.current;
    const after = new Map<string, { x: number; y: number }>();
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const item of listRef.current?.children ?? []) {
      if (!(item instanceof HTMLElement) || !item.dataset.player) continue;
      const spot = { x: item.offsetLeft, y: item.offsetTop };
      const old = before.get(item.dataset.player);
      after.set(item.dataset.player, spot);
      if (calm || !old || (old.x === spot.x && old.y === spot.y)) continue;
      item.animate(
        [
          { transform: `translate(${old.x - spot.x}px, ${old.y - spot.y}px)` },
          { transform: "none" },
        ],
        { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
    spots.current = after;
  }, [shown]);

  return (
    <>
      <ul
        ref={listRef}
        className="mt-4 flex flex-wrap gap-1.5 text-[15px] font-bold tracking-tight"
      >
        {shown.map((p) => (
          <li
            key={p.id}
            data-player={p.id}
            aria-hidden={!here.has(p.id)}
            className={cn(
              "flex min-w-0 items-center gap-2 rounded-full bg-secondary px-3.5 py-2 leading-tight transition-opacity",
              !p.online && "opacity-45",
              !here.has(p.id) ? "animate-pop-out" : !first.has(p.id) && "animate-join",
            )}
          >
            <span
              className="size-[0.75em] shrink-0 rounded-full"
              style={{ backgroundColor: p.color }}
            />
            <span className="truncate">{p.name}</span>
            <span className="shrink-0 text-muted-foreground empty:hidden">
              {[p.isHost && "방장", !p.online && "연결 끊김"].filter(Boolean).join(", ")}
            </span>
            {onKick && p.id !== me && here.has(p.id) ? (
              <button
                type="button"
                aria-label={`${p.name} 내보내기`}
                title="내보내기"
                onClick={() => {
                  setKicking(p);
                  setAsking(true);
                }}
                // 보이는 것보다 넓게 눌린다.
                className="relative -mr-1 grid size-5 shrink-0 touch-manipulation place-items-center rounded-full text-muted-foreground after:absolute after:-inset-2 hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title={`${kicking?.name ?? ""} 님을 내보낼까요?`}
        description="이 방에 다시 들어올 수 없습니다."
        confirmLabel="내보내기"
        cancelLabel="취소"
        onConfirm={() => {
          setAsking(false);
          if (kicking) onKick?.(kicking.id);
        }}
      />
    </>
  );
}
