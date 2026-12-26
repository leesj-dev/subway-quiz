import { useEffect, useState } from "react";
import { House, ListRestart, LogOut, Map as MapIcon, RotateCcw, Share2 } from "lucide-react";

import { BadgeIcon } from "@/components/BadgeIcon";
import { LineSymbol } from "@/components/LineSymbol";
import { MiniTrain } from "@/components/MiniTrain";
import { ShareSheet } from "@/components/ShareSheet";
import { Button } from "@/components/ui/button";
import { badgeOf } from "@/lib/badges";
import type { LineMeta } from "@/lib/data/generated";
import { guardBack, stay } from "@/lib/navigation";
import type { ShareCard } from "@/lib/shareImage";
import { cn } from "@/lib/utils";

export type ResultPlayer = {
  id: string;
  name: string;
  color: string;
  score: number;
  isMe: boolean;
  /** 판 도중에 나갔는지. */
  left: boolean;
};

/** 여럿이 했으면 등수를, 혼자 했으면 어떻게 끝났는지를 제목으로 쓴다. */
function titleFor(players: ResultPlayer[] | undefined, complete: boolean, stopped: boolean) {
  const mine = players?.find((p) => p.isMe)?.score ?? 0;
  if (!players || players.length < 2) {
    if (complete) return "완주";
    return stopped ? "게임 종료" : "시간 종료";
  }
  const above = players.filter((p) => p.score > mine).length;
  const tied = players.filter((p) => p.score === mine).length > 1;
  if (players.length > 2) return `${tied ? "공동 " : ""}${above + 1}등`;
  return tied ? "무승부" : above === 0 ? "승리" : "패배";
}

export function ResultScreen({
  name,
  condition,
  title: givenTitle,
  lines,
  solvedByLine,
  missed,
  missedLabel,
  solved,
  total,
  previousBest,
  newBadges = [],
  stopped = false,
  players,
  shares,
  initialLine,
  onShowMap,
  onReplay,
  retryCount = 0,
  onRetryMissed,
  onHome,
}: {
  /** 어떤 판이었는지(지역과 방식). 공유 이미지에 적는다. */
  name: string;
  /** 제한시간처럼 판에 붙은 조건. 공유 이미지에서 이름과 떨어뜨려 적는다. */
  condition: string;
  /** 정해진 제목 대신 쓸 말. */
  title?: string;
  lines: LineMeta[];
  solvedByLine: Record<string, number>;
  missed: Record<string, string[]>;
  missedLabel: string;
  solved: number;
  total: number;
  /** 같은 설정으로 세운 이전 최고 기록. 멀티플레이면 null. */
  previousBest: number | null;
  /** 이 판에서 처음 얻은 배지. */
  newBadges?: string[];
  /** 시간이 남았는데 직접 끝냈는지. */
  stopped?: boolean;
  players?: ResultPlayer[];
  /** 땅따먹기: 노선마다 누가 몇 역을 차지했는지. 막대를 그 사람들 색으로 나눠 칠한다. */
  shares?: Record<string, { color: string; count: number }[]>;
  /** 노선도를 보고 돌아왔을 때 이어서 펴 둘 노선. */
  initialLine: string | null;
  onShowMap: (line: string | null) => void;
  /** 멀티플레이에서는 방장에게만 있다. */
  onReplay?: () => void;
  /** 위치 맞히기에서 못 맞힌 역의 수. 0이면 다시 풀기를 띄우지 않는다. */
  retryCount?: number;
  onRetryMissed?: () => void;
  onHome: () => void;
}) {
  // 넓은 화면은 못 맞힌 역 자리가 늘 있으므로 첫 노선을 미리 펴 둔다.
  // 좁은 화면은 목록 사이에 끼어들어 가므로 누를 때까지 접어 둔다.
  const [picked, setPicked] = useState(initialLine);
  const first = lines.find((l) => missed[l.id]?.length) ?? lines[0];
  const shown = lines.find((l) => l.id === picked) ?? first;

  const ranked = players ? [...players].sort((a, b) => b.score - a.score) : null;
  const record = previousBest !== null && solved > previousBest;

  const title = givenTitle ?? titleFor(players, total > 0 && solved >= total, stopped);

  // ── 공유 ─────────────────────────────────────────────────────────────────
  const [card, setCard] = useState<ShareCard | null>(null);
  const [sharing, setSharing] = useState(false);
  const closeShare = () => {
    setSharing(false);
    stay();
  };
  // 뒤로 가기를 누르면 결과 화면을 나가지 않고 공유 창만 닫는다.
  useEffect(() => (sharing ? guardBack(closeShare) : undefined), [sharing]);

  const shareButton = (
    <Button
      variant="secondary"
      aria-label="결과 공유"
      className="shrink-0 max-lg:w-11 max-lg:px-0"
      onClick={() => {
        setCard({
          name,
          condition,
          title,
          solved,
          total,
          record,
          lines,
          solvedByLine,
          players: ranked,
          shares,
        });
        setSharing(true);
      }}
    >
      <Share2 />
      <span className="max-lg:hidden">공유</span>
    </Button>
  );

  const retry =
    retryCount > 0 && onRetryMissed ? (
      <Button size="lg" variant="secondary" className="w-full" onClick={onRetryMissed}>
        <ListRestart />
        틀린 역만 다시 풀기 ({retryCount})
      </Button>
    ) : null;

  const actions = (
    <>
      {onReplay ? (
        <Button size="lg" className="flex-[1.15]" onClick={onReplay}>
          <RotateCcw />
          {players ? "한 판 더" : "다시 하기"}
        </Button>
      ) : null}
      <Button size="lg" variant="secondary" className="flex-1" onClick={onHome}>
        {players ? <LogOut /> : <House />}
        {players ? "방 나가기" : "처음으로"}
      </Button>
    </>
  );

  const waitingNote =
    players && !onReplay ? (
      <p className="pb-1 text-center text-sm text-muted-foreground lg:text-left">
        다음 게임 대기 중
      </p>
    ) : null;

  const showMapButton = (line: string | null) => (
    <Button variant="secondary" className="shrink-0" onClick={() => onShowMap(line)}>
      <MapIcon />
      노선도 보기
    </Button>
  );

  return (
    <div className="absolute inset-0 z-40 flex animate-fade-in flex-col bg-background">
      <div className="mx-auto min-h-0 w-full max-w-[560px] flex-1 overflow-y-auto overscroll-contain px-4 pt-[max(1.5rem,env(safe-area-inset-top))] [scrollbar-width:none] lg:flex lg:max-w-[1360px] lg:gap-14 lg:overflow-visible lg:py-[5.5svh] lg:px-12">
        <section className="flex flex-col lg:w-[340px] lg:shrink-0">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl leading-none font-bold tracking-tight whitespace-nowrap lg:text-[28px]">
              {title}
            </h2>
            <div className="flex gap-2">
              <div className="lg:hidden">{showMapButton(picked)}</div>
              {shareButton}
            </div>
          </div>

          <p className="mt-5 flex items-baseline font-bold whitespace-nowrap lg:mt-8">
            <span className="tnum -ml-[0.04em] text-[72px] leading-[0.85] tracking-[-0.05em] lg:text-[104px]">
              {solved}
            </span>
            <span className="tnum ml-1.5 text-2xl leading-none tracking-tight text-muted-foreground lg:text-3xl">
              /{total}
            </span>
          </p>

          {record || previousBest ? (
            <p className="tnum mt-4 flex items-center gap-2 text-[15px] font-bold tracking-tight lg:mt-6 lg:text-base">
              {record ? (
                <span className="rounded-full bg-foreground px-[0.7em] py-[0.35em] leading-none text-background">
                  신기록
                </span>
              ) : null}
              {previousBest ? (
                <span className="text-muted-foreground">
                  {record ? "이전 기록" : "최고 기록"} {previousBest}
                </span>
              ) : null}
            </p>
          ) : null}

          {newBadges.length > 0 ? <NewBadges ids={newBadges} /> : null}

          {ranked ? (
            <ol className="-mx-2 mt-6 flex min-h-0 flex-col gap-0.5 overflow-y-auto text-base font-bold tracking-tight">
              {ranked.map((p) => (
                <li
                  key={p.id}
                  className={cn(
                    "flex shrink-0 items-center gap-3 rounded-full px-4 py-[0.45em] leading-tight",
                    p.isMe && "bg-secondary",
                  )}
                >
                  <span
                    className="size-[0.75em] shrink-0 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {p.name}
                    {p.left ? <span className="text-muted-foreground"> 나감</span> : null}
                  </span>
                  <span className="tnum">{p.score}</span>
                </li>
              ))}
            </ol>
          ) : null}

          <div className="mt-auto hidden flex-col gap-2.5 pt-6 lg:flex">
            {waitingNote}
            {retry}
            <div className="flex gap-2.5">{actions}</div>
          </div>
        </section>

        <section className="-mx-2 mt-5 pb-4 lg:mx-0 lg:mt-0 lg:flex lg:min-h-0 lg:min-w-0 lg:flex-1 lg:flex-col lg:gap-6 lg:pb-0">
          <ul
            style={
              {
                "--rows": lines.length > 12 ? Math.ceil(lines.length / 2) : lines.length,
              } as React.CSSProperties
            }
            className="flex flex-col gap-0.5 lg:grid lg:shrink-0 lg:auto-cols-fr lg:grid-flow-col lg:grid-rows-[repeat(var(--rows),auto)] lg:gap-x-4"
          >
            {lines.map((line, i) => {
              const count = solvedByLine[line.id] ?? 0;
              const percent = (count / line.stationCount) * 100;
              const open = picked === line.id;
              const delay = { animationDelay: `${150 + (i % 12) * 35}ms` };
              return (
                <li key={line.id}>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-label={`${line.id} ${count}/${line.stationCount}`}
                    onClick={() => setPicked(open ? null : line.id)}
                    style={{ "--tint": `${line.color}2e` } as React.CSSProperties}
                    className={cn(
                      "flex h-11 w-full touch-manipulation items-center gap-3 rounded-full px-2.5 transition-colors lg:h-[clamp(28px,4.75svh,42px)]",
                      open && "bg-[var(--tint)]",
                      shown.id === line.id && "lg:bg-[var(--tint)]",
                      !open && "hover:bg-secondary",
                    )}
                  >
                    <span className="size-7 shrink-0 lg:size-[clamp(22px,3.5svh,31px)]">
                      <LineSymbol line={line} />
                    </span>
                    <span className="relative h-5 min-w-0 flex-1">
                      <span
                        className="absolute inset-x-0 top-1.5 h-2 rounded-full"
                        style={{ backgroundColor: `${line.color}3d` }}
                      />
                      {shares ? (
                        <Shares
                          shares={shares[line.id] ?? []}
                          total={line.stationCount}
                          style={delay}
                        />
                      ) : (
                        <>
                          <span
                            className="absolute top-1.5 left-0 h-2 animate-fill-in rounded-full"
                            style={{
                              width: `${percent}%`,
                              backgroundColor: line.color,
                              ...delay,
                            }}
                          />
                          <MiniTrain
                            color={line.color}
                            className="absolute top-0 h-5 w-[38px] animate-run-in"
                            style={{ left: `max(0px, calc(${percent}% - 36px))`, ...delay }}
                          />
                        </>
                      )}
                    </span>
                    <span className="tnum w-[62px] shrink-0 text-right text-[15px] font-bold tracking-tight">
                      {count}
                      <span className="text-muted-foreground">/{line.stationCount}</span>
                    </span>
                  </button>

                  {open ? (
                    <MissedStations
                      line={line}
                      label={missedLabel}
                      names={missed[line.id] ?? []}
                      className="animate-fade-in px-3 pt-2.5 pb-4 lg:hidden"
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>

          <MissedStations
            line={shown}
            label={missedLabel}
            names={missed[shown.id] ?? []}
            action={showMapButton(shown.id)}
            className="hidden min-h-0 flex-1 px-2.5 lg:flex"
          />
        </section>
      </div>

      <div className="mx-auto w-full max-w-[560px] shrink-0 px-4 pt-2 pb-[max(1.125rem,env(safe-area-inset-bottom))] lg:hidden">
        {waitingNote}
        {retry ? <div className="mb-2">{retry}</div> : null}
        <div className="flex gap-2.5">{actions}</div>
      </div>

      <ShareSheet
        card={card}
        open={sharing}
        onOpenChange={(open) => (open ? setSharing(true) : closeShare())}
      />
    </div>
  );
}

/** 많이 얻었을 때 이만큼만 펴 보이고 나머지는 수로 적는다. */
const BADGES_SHOWN = 4;

function NewBadges({ ids }: { ids: string[] }) {
  const rest = ids.length - BADGES_SHOWN;
  return (
    <section className="mt-5">
      <h3 className="text-[15px] leading-tight font-bold tracking-tight">새 배지</h3>
      <ul className="mt-2 flex flex-wrap items-center gap-1.5 text-[15px] font-bold tracking-tight">
        {ids.slice(0, BADGES_SHOWN).map((id) => {
          const badge = badgeOf(id);
          return badge ? (
            <li
              key={id}
              className="flex animate-pop-in items-center gap-2 rounded-full bg-secondary py-1.5 pr-3.5 pl-1.5 leading-tight"
            >
              <BadgeIcon badge={badge} className="size-7" />
              {badge.label}
            </li>
          ) : null;
        })}
        {rest > 0 ? <li className="px-1 text-muted-foreground">외 {rest}개</li> : null}
      </ul>
    </section>
  );
}

/** 한 노선을 나눠 가진 막대. */
function Shares({
  shares,
  total,
  style,
}: {
  shares: { color: string; count: number }[];
  total: number;
  style: React.CSSProperties;
}) {
  const taken = shares.reduce((sum, share) => sum + share.count, 0);
  return (
    <span
      className="absolute top-[3px] left-0 flex h-3.5 animate-fill-in gap-px overflow-hidden rounded-full"
      style={{ width: `${(taken / total) * 100}%`, ...style }}
    >
      {shares.map((share) => (
        <span key={share.color} style={{ flexGrow: share.count, backgroundColor: share.color }} />
      ))}
    </span>
  );
}

function MissedStations({
  line,
  label,
  names,
  action,
  className,
}: {
  line: LineMeta;
  label: string;
  names: string[];
  action?: React.ReactNode;
  className?: string;
}) {
  // 노선 기호의 글자색을 그대로 쓴다. 밝은 노선(수인·분당선 등)은 검은 글자다.
  const ink = /fill="#231f20"/.test(line.symbol) ? "#231f20" : "#fff";

  return (
    <div className={cn("flex flex-col gap-2 font-bold tracking-tight lg:gap-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[17px] leading-tight lg:text-xl">
          <span
            className="rounded-full px-[0.55em] pt-[0.15em] pb-[0.2em]"
            style={{ backgroundColor: line.color, color: ink }}
          >
            {line.id}
          </span>
          {names.length > 0 ? `${label} ${names.length}` : "모두 정답"}
        </h3>
        {action}
      </div>
      <ul className="scrollbar-thin flex min-h-0 flex-wrap content-start gap-x-3.5 gap-y-1 overflow-y-auto text-base leading-snug lg:gap-x-4 lg:text-[17px]">
        {names.map((name) => (
          <li key={name} className="whitespace-nowrap">
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}
