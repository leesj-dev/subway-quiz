"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListChecks, LogOut, Settings2, X } from "lucide-react";

import {
  AnswerPlate,
  type AnswerPlateHandle,
  type Feedback,
} from "@/components/AnswerPlate";
import { LineCircles } from "@/components/LineCircles";
import { LostNotice } from "@/components/LostNotice";
import { MapTool, MapTools } from "@/components/MapTools";
import { ResultScreen, type ResultPlayer } from "@/components/ResultScreen";
import { SubwayMap } from "@/components/SubwayMap";
import { ThemeIcon, toggleTheme } from "@/components/ThemeToggle";
import { ViewSettingsPanel } from "@/components/ViewSettingsPanel";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import {
  DEFAULT_VIEW,
  MULTI_MODE_INFO,
  type GameSettings,
  type ViewSettings,
} from "@/lib/game";
import type { MapEngineHandle } from "@/lib/mapEngine";
import { countStations, REGIONS, resolveStationIds } from "@/lib/regions";
import type { MatchSession, MatchView } from "@/lib/matchSession";
import { readHighScore, writeHighScore } from "@/lib/storage";
import { useCountdown } from "@/lib/useCountdown";
import { useVisibleHeight } from "@/lib/useVisibleHeight";
import { cn, formatClock } from "@/lib/utils";

export type MultiContext = MatchView & {
  connected: boolean;
  answer: MatchSession["answer"];
  settle: MatchSession["settle"];
};

/** 보이는 높이가 이보다 낮으면(대개 키보드가 올라온 상태) 노선 버튼을 한 줄로 줄인다. */
const COMPACT_HEIGHT = 600;

type Answer = { id: string; lines: string[] };

export function GameScreen({
  settings,
  multi,
  onExit,
  onReplay,
}: {
  settings: GameSettings;
  multi?: MultiContext;
  onExit: () => void;
  onReplay?: () => void;
}) {
  const region = REGIONS[settings.region];
  const playableLines = useMemo(
    () => region.lines.filter((l) => settings.lines.includes(l.id)),
    [region, settings.lines],
  );
  const total = useMemo(
    () => countStations(region, settings.lines),
    [region, settings.lines],
  );

  const [engine, setEngine] = useState<MapEngineHandle | null>(null);
  // 호선이 하나뿐이면 고를 것도 없다. 미리 골라 두고 해제도 막는다.
  const onlyLine = playableLines.length === 1 ? playableLines[0].id : null;
  const [selected, setSelected] = useState<string | null>(onlyLine);
  const [view, setView] = useState<ViewSettings>(DEFAULT_VIEW);
  const [localAnswers, setLocalAnswers] = useState<Answer[]>([]);
  const [ended, setEnded] = useState(false);
  // 끝난 뒤 결과 화면을 잠시 접고 노선도를 볼 수 있다.
  const [showMap, setShowMap] = useState(false);
  const [showedMap, setShowedMap] = useState(false);
  const [missed, setMissed] = useState<Record<string, string[]>>({});
  const [panel, setPanel] = useState<"none" | "menu" | "view">("none");

  const plateRef = useRef<AnswerPlateHandle>(null);
  const { height, top } = useVisibleHeight();
  const compact = height > 0 && height < COMPACT_HEIGHT;

  const isTerritory = multi?.settings.mode === "territory";

  // ── 진행 상황 ────────────────────────────────────────────────────────────
  // 여럿이 할 때는 서버에 쌓인 것이 곧 답안지다. 그래서 새로고침해도 이어서 할 수 있다.
  const myAnswers: Answer[] = useMemo(() => {
    if (!multi) return localAnswers;
    return multi.answers
      .filter((a) => a.player === multi.me.id)
      .map((a) => ({ id: a.station, lines: a.lines }));
  }, [multi, localAnswers]);

  const solvedByLine = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const line of playableLines) counts[line.id] = 0;
    for (const answer of myAnswers) {
      for (const line of answer.lines) {
        if (line in counts) counts[line] += 1;
      }
    }
    return counts;
  }, [myAnswers, playableLines]);

  const solved = myAnswers.length;

  // ── 타이머 ───────────────────────────────────────────────────────────────
  // 싱글은 노선도가 다 뜬 순간부터 잰다. 로딩 시간을 뺏기지 않도록.
  const [soloEndsAt, setSoloEndsAt] = useState<number | null>(null);
  const handleEngineReady = useCallback(
    (next: MapEngineHandle) => {
      setEngine(next);
      if (!multi) setSoloEndsAt(Date.now() + settings.minutes * 60_000);
    },
    [multi, settings.minutes],
  );

  const endsAt = multi ? multi.endsAt : soloEndsAt;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!multi) return;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [multi]);

  const starting = Boolean(multi && now < multi.startsAt);

  // ── 지도 반영 ────────────────────────────────────────────────────────────
  useEffect(() => {
    engine?.setMarksVisible(settings.showMarks);
  }, [engine, settings.showMarks]);

  useEffect(() => {
    engine?.setDimOpacity(view.dim);
  }, [engine, view.dim]);

  useEffect(() => {
    engine?.setTransferColors(view.transferColors);
  }, [engine, view.transferColors]);

  useEffect(() => {
    engine?.setZoomOnSelect(view.zoomOnSelect);
  }, [engine, view.zoomOnSelect]);

  useEffect(() => {
    engine?.selectLine(selected);
  }, [engine, selected]);

  // 답안을 노선도에 찍는다. 땅따먹기는 누가 차지했든 그 사람 색으로.
  const paintedRef = useRef(new Set<string>());
  useEffect(() => {
    if (!engine || !multi) return;
    const colorOf = new Map(multi.players.map((p) => [p.id, p.color]));
    for (const { station, player } of multi.answers) {
      if (paintedRef.current.has(station)) continue;
      paintedRef.current.add(station);
      engine.reveal(station, {
        // 이미 나가고 없는 사람이 차지한 역은 회색으로 남긴다.
        color: isTerritory ? (colorOf.get(player) ?? "#737373") : undefined,
      });
    }
  }, [engine, isTerritory, multi]);

  // ── 종료 처리 ────────────────────────────────────────────────────────────
  const [previousBest] = useState(() => (multi ? null : readHighScore(settings)));

  // 시간이 다 됐는지. 여럿이 할 때는 막판 답안까지 모은 뒤에야 끝낸다.
  const [timeUp, setTimeUp] = useState(false);
  const solvedRef = useRef(solved);
  useEffect(() => {
    solvedRef.current = solved;
  });

  const remaining = useCountdown(timeUp || ended ? null : endsAt, () => setTimeUp(true));
  const playing = Boolean(engine) && !timeUp && !ended && !starting;

  const finish = useCallback(() => {
    if (!engine) return;
    setEnded(true);
    setSelected(null);
    setMissed(engine.missedByLine());
    engine.revealMissed();
    if (!multi) writeHighScore(settings, solvedRef.current);
  }, [engine, multi, settings]);
  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  // 노선도가 뜨기 전에 끝난 판(끝난 뒤 새로고침)도 결과로 넘어가야 하므로 둘 다 기다린다.
  const settle = multi?.settle;
  useEffect(() => {
    if (!timeUp || !engine) return;
    let gone = false;
    void (async () => {
      if (settle) {
        await settle();
        // 마지막으로 받은 답안이 노선도에 칠해진 다음에 못 맞힌 역을 센다.
        await new Promise((done) => setTimeout(done, 50));
      }
      if (!gone) finishRef.current();
    })();
    return () => {
      gone = true;
    };
  }, [timeUp, engine, settle]);

  // 혼자 할 때는 다 맞히면 시간이 남아도 끝난다. 여럿이 할 때는 서버가 끝낸다.
  useEffect(() => {
    if (!multi && playing && total > 0 && solved >= total) finishRef.current();
  }, [multi, playing, solved, total]);

  // ── 정답 처리 ────────────────────────────────────────────────────────────
  const flash = useCallback((next: Feedback) => plateRef.current?.show(next), []);

  const submit = useCallback(
    async (raw: string) => {
      if (!engine || !playing || !selected) return;

      const hit = engine.findStation(
        resolveStationIds(region, raw, selected),
        selected,
      );
      if (!hit) {
        flash({ kind: "wrong", word: raw, label: "오답" });
        return;
      }
      if (hit.revealed) {
        flash({
          kind: "duplicate",
          word: raw,
          label: isTerritory ? "이미 차지된 역" : "이미 맞힌 역",
        });
        return;
      }

      if (multi && isTerritory) {
        const result = await multi.answer(hit.id, hit.lines);
        if (result === "won") {
          paintedRef.current.add(hit.id);
          engine.reveal(hit.id, { color: multi.me.color, pop: true });
          flash({ kind: "correct", word: raw });
        } else {
          flash({
            kind: "duplicate",
            word: raw,
            label:
              result === "taken" ? "이미 차지된 역" : result === "late" ? "시간 종료" : "전송 실패",
          });
        }
        return;
      }

      engine.reveal(hit.id, { pop: true });
      if (multi) {
        paintedRef.current.add(hit.id);
        void multi.answer(hit.id, hit.lines);
      } else {
        setLocalAnswers((prev) => [...prev, { id: hit.id, lines: hit.lines }]);
      }
      flash({ kind: "correct", word: raw });
    },
    [engine, playing, selected, region, flash, isTerritory, multi],
  );

  const resultPlayers: ResultPlayer[] | undefined = multi?.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    score: p.score,
    isMe: p.id === multi.me.id,
    left: p.left,
  }));

  // 땅따먹기 결과: 노선마다 누가 몇 역을 차지했는지.
  const shares = useMemo(() => {
    if (!multi || !isTerritory) return undefined;
    return Object.fromEntries(
      playableLines.map((line) => [
        line.id,
        multi.players
          .map((p) => ({
            color: p.color,
            count: multi.answers.filter(
              (a) => a.player === p.id && a.lines.includes(line.id),
            ).length,
          }))
          .filter((share) => share.count > 0),
      ]),
    );
  }, [multi, isTerritory, playableLines]);

  const clock = formatClock(remaining);
  const urgent = !ended && remaining <= 30;

  const handleSelectLine = useCallback(
    (line: string | null) => setSelected(line ?? onlyLine),
    [onlyLine],
  );

  // 컴퓨터에서는 노선을 고르면 바로 칠 수 있게 한다. 휴대폰에서는 키보드가 노선도를
  // 가리므로, 입력칸을 직접 누를 때까지 올리지 않는다.
  useEffect(() => {
    if (!selected || !playing) return;
    if (window.matchMedia("(pointer: fine)").matches) plateRef.current?.focus();
  }, [selected, playing]);

  const selectedLine = playableLines.find((l) => l.id === selected) ?? null;
  const exitLabel = multi ? "방 나가기" : "나가기";
  const plateArea = cn(
    "mt-2.5 shrink-0 lg:absolute lg:inset-x-0 lg:bottom-7 lg:mt-0",
    compact ? "mb-3" : "mb-[max(0.875rem,env(safe-area-inset-bottom))]",
    "lg:mb-0",
  );

  const opponents = multi?.players.filter((p) => p.id !== multi.me.id) ?? [];

  return (
    <div
      data-own-theme
      className="fixed inset-x-0 top-0 flex flex-col overflow-hidden bg-background"
      style={{ height: height || "100svh", transform: top ? `translateY(${top}px)` : undefined }}
    >
      <h1 className="sr-only">{region.label} 지하철 게임</h1>

      {/* 결과 화면이 덮고 있는 동안에는 뒤의 버튼이 눌리지 않게 한다. */}
      <div className="contents" inert={ended && !showMap}>
        {/* ── 시간·점수·노선 (휴대폰에서는 위쪽 한 줄) ────────────────────── */}
        <div
          className={cn(
            "z-10 shrink-0 pt-[max(0.875rem,env(safe-area-inset-top))] pr-3.5 pl-4",
            "lg:absolute lg:top-0 lg:bottom-28 lg:left-0 lg:w-[316px] lg:overflow-y-auto lg:pt-[clamp(18px,4.5vh,36px)] lg:pr-0 lg:pl-[30px] lg:[scrollbar-width:none]",
          )}
        >
          <div className="flex items-center gap-3.5 lg:block lg:pl-2.5">
            <div
              role="timer"
              className={cn(
                "tnum text-[clamp(40px,12.8vw,56px)] leading-none font-bold tracking-[-0.05em]",
                "lg:text-[clamp(64px,12vh,96px)] lg:leading-[0.86]",
                urgent && "text-destructive",
              )}
            >
              {clock}
            </div>
            <div className="ml-auto flex items-baseline gap-0.5 lg:mt-3.5 lg:ml-0">
              {multi && isTerritory ? (
                // 노선도에 칠해질 내 색.
                <span
                  className="mr-1.5 size-3 shrink-0 self-center rounded-full lg:mr-2.5 lg:size-5"
                  style={{ backgroundColor: multi.me.color }}
                />
              ) : null}
              <span className="tnum text-[clamp(24px,7.7vw,32px)] leading-none font-bold tracking-tight lg:text-[44px]">
                {solved}
              </span>
              <span className="tnum text-[19px] font-bold text-muted-foreground lg:text-[26px]">
                /{total}
              </span>
            </div>
            <button
              type="button"
              aria-label="메뉴"
              onClick={() => setPanel("menu")}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary active:bg-accent lg:hidden"
            >
              <Settings2 className="size-[22px]" />
            </button>
          </div>

          {opponents.length > 0 ? (
            <ul className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 lg:mt-4 lg:flex-col lg:items-stretch lg:pr-6 lg:pl-2.5">
              {opponents.map((p) => (
                <li
                  key={p.id}
                  className={cn(
                    "flex min-w-0 items-center gap-2 text-sm lg:text-base",
                    !p.online && "opacity-45",
                  )}
                >
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="max-w-24 min-w-0 truncate lg:max-w-none lg:flex-1">
                    {p.name}
                  </span>
                  {p.left || !p.online ? (
                    <span className="shrink-0">{p.left ? "나감" : "연결 끊김"}</span>
                  ) : null}
                  <span className="tnum font-bold">{p.score}</span>
                </li>
              ))}
            </ul>
          ) : null}

          <LineCircles
            lines={playableLines}
            selected={selected}
            solvedByLine={solvedByLine}
            disabled={!playing && !ended}
            onSelect={handleSelectLine}
            className="mt-4 hidden sm:hidden lg:flex"
          />
        </div>

        <SubwayMap
          key={`${settings.region}:${settings.lines.join(",")}`}
          region={region}
          enabledLines={settings.lines}
          onReady={handleEngineReady}
          className="min-h-0 flex-1 lg:absolute lg:top-0 lg:right-0 lg:bottom-28 lg:left-[304px]"
        />

        <LineCircles
          lines={playableLines}
          selected={selected}
          solvedByLine={solvedByLine}
          disabled={!playing && !ended}
          compact={compact}
          onSelect={handleSelectLine}
          className="shrink-0 px-2.5 lg:hidden"
        />

        {ended ? (
          <div className={cn(plateArea, "flex justify-center px-3 lg:h-20 lg:items-center")}>
            <Button
              className="h-16 w-full max-w-[560px] text-xl lg:w-auto lg:px-10 [&_svg]:size-[22px]"
              onClick={() => setShowMap(false)}
            >
              <ListChecks />
              결과 보기
            </Button>
          </div>
        ) : (
          <AnswerPlate
            ref={plateRef}
            line={selectedLine}
            solved={selected ? (solvedByLine[selected] ?? 0) : 0}
            disabled={!playing}
            onSubmit={submit}
            className={plateArea}
          />
        )}

        {/* ── 화면 설정·테마·나가기 ─────────────────────────────────────────── */}
        <MapTools className="absolute top-2.5 right-3.5 z-20 hidden lg:flex">
          <MapTool
            label="화면 설정"
            aria-expanded={panel === "view"}
            onClick={() => setPanel((p) => (p === "view" ? "none" : "view"))}
          >
            <Settings2 className="size-5" />
          </MapTool>
          <MapTool label="테마 전환" onClick={toggleTheme}>
            <ThemeIcon />
          </MapTool>
          <MapTool label={exitLabel} onClick={onExit}>
            <X className="size-5" />
          </MapTool>
        </MapTools>

        {panel === "view" ? (
          <ViewPopover onClose={() => setPanel("none")}>
            <ViewSettingsPanel value={view} onChange={setView} />
          </ViewPopover>
        ) : null}

        <Sheet open={panel === "menu"} onOpenChange={() => setPanel("none")} title="메뉴">
          <ViewSettingsPanel value={view} onChange={setView} />
          <div className="mt-3 flex gap-2">
            <Button variant="secondary" className="flex-1" onClick={toggleTheme}>
              <ThemeIcon />
              <span className="dark:hidden">다크 모드</span>
              <span className="hidden dark:inline">라이트 모드</span>
            </Button>
            <Button variant="secondary" className="flex-1" onClick={onExit}>
              <LogOut />
              {exitLabel}
            </Button>
          </div>
        </Sheet>

        {starting && multi ? (
          <div className="fixed inset-0 z-40 grid place-items-center bg-background/95 text-center font-bold">
            <div>
              <p className="text-2xl tracking-tight lg:text-4xl">
                {region.label} {MULTI_MODE_INFO[multi.settings.mode].label}
              </p>
              <Count value={Math.max(1, Math.ceil((multi.startsAt - now) / 1000))} />
            </div>
          </div>
        ) : null}
      </div>

      {multi && !multi.connected ? <LostNotice /> : null}

      {ended && !showMap ? (
        <ResultScreen
          lines={playableLines}
          solvedByLine={solvedByLine}
          missed={missed}
          missedLabel={isTerritory ? "아무도 못 맞힌 역" : "못 맞힌 역"}
          solved={solved}
          total={total}
          previousBest={previousBest}
          players={resultPlayers}
          shares={shares}
          initialLine={showedMap ? selected : null}
          onShowMap={(line) => {
            setSelected(line);
            setShowMap(true);
            setShowedMap(true);
          }}
          onReplay={onReplay}
          onHome={onExit}
        />
      ) : null}
    </div>
  );
}

/** 시작 전 3, 2, 1. 숫자가 바뀔 때마다 새로 튀어나온다. */
function Count({ value }: { value: number }) {
  return (
    <p
      key={value}
      className="tnum animate-pop-in text-[min(60vw,50svh)] leading-none tracking-[-0.06em]"
    >
      {value}
    </p>
  );
}

/** 컴퓨터에서 화면 설정을 여는 작은 창. 바깥을 누르거나 Esc로 닫는다. */
function ViewPopover({
  onClose,
  children,
}: {
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="hidden lg:block">
      {/* 노선도는 따로 떨어진 문서라 그 위의 클릭이 여기까지 올라오지 않는다. 막을 깔아 받는다. */}
      <div className="fixed inset-0 z-10" onClick={onClose} />
      <div
        role="dialog"
        aria-label="화면 설정"
        className="absolute top-[70px] right-3.5 z-20 w-80 animate-pop-in rounded-3xl bg-card px-5 py-2 ring-1 ring-foreground/13"
      >
        {children}
      </div>
    </div>
  );
}
