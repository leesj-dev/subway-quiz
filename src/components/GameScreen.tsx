import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Popover } from "@base-ui/react/popover";
import { ListChecks, Settings2, SkipForward, X } from "lucide-react";

import { AnswerPlate, type AnswerPlateHandle, type Feedback } from "@/components/AnswerPlate";
import { Crumbs } from "@/components/Crumbs";
import { LineList, LineRail, RAIL_FITS } from "@/components/LinePicker";
import { LostNotice } from "@/components/LostNotice";
import { MapTool, MapTools } from "@/components/MapTools";
import { ResultScreen, type ResultPlayer } from "@/components/ResultScreen";
import { SubwayMap } from "@/components/SubwayMap";
import { ThemeIcon, toggleTheme } from "@/components/ThemeToggle";
import { ViewSettingsPanel } from "@/components/ViewSettingsPanel";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { RollingCount } from "@/components/ui/rolling-number";
import { Sheet } from "@/components/ui/sheet";
import {
  DEFAULT_VIEW,
  MULTI_MODE_INFO,
  SOLO_MODE_INFO,
  type GameSettings,
  type SoloMode,
  type ViewSettings,
} from "@/lib/game";
import { MISSED_INK, type MapEngineHandle } from "@/lib/mapEngine";
import { guardBack, stay } from "@/lib/navigation";
import { lineMapUrl, REGIONS } from "@/lib/regions";
import { askedNow, judge, missedByLine, resultLines } from "@/lib/round";
import { useDock } from "@/lib/useDock";
import { useRound, type MultiContext } from "@/lib/useRound";
import { cn, formatClock } from "@/lib/utils";

/** 위치 맞히기에서 답을 보여 주고 다음 역으로 넘어가기까지. */
const NEXT_MS = 650;

/** 휴대폰의 시계 옆 버튼. 점수보다 튀지 않게 작게 그리고, 누르는 범위만 위아래로 넓힌다. */
const SMALL_TOOL = "relative h-7 w-9 before:absolute before:-inset-y-2 before:inset-x-0";

export function GameScreen({
  settings,
  multi,
  soloMode = "recall",
  only = null,
  onExit,
  onReplay,
  onRetryMissed,
}: {
  settings: GameSettings;
  multi?: MultiContext;
  /** 혼자 할 때의 방식. */
  soloMode?: SoloMode;
  /** 위치 맞히기에서 이 역들만 묻는다. 기록에는 남기지 않는다. */
  only?: readonly string[] | null;
  onExit: () => void;
  onReplay?: () => void;
  onRetryMissed?: (ids: string[]) => void;
}) {
  const region = REGIONS[settings.region];
  const playableLines = useMemo(
    () => region.lines.filter((l) => settings.lines.includes(l.id)),
    [region, settings.lines],
  );

  const [engine, setEngine] = useState<MapEngineHandle | null>(null);
  // 호선이 하나뿐이면 고를 것도 없다. 미리 골라 두고 해제도 막는다.
  const onlyLine = playableLines.length === 1 ? playableLines[0].id : null;
  const [selected, setSelected] = useState<string | null>(onlyLine);
  const [view, setView] = useState<ViewSettings>(DEFAULT_VIEW);

  // ── 노선도 고르기 ────────────────────────────────────────────────────────
  // 한 노선만 할 때는 그 노선만 크게 그린 노선도를 쓴다. 모양은 시작할 때의 화면에 맞춘다.
  const [wide] = useState(() => window.innerWidth > window.innerHeight);
  const lineMap = onlyLine ? lineMapUrl(region, onlyLine, wide) : null;
  const mapUrl = lineMap && view.lineMap ? lineMap : region.mapUrl;
  // 한 노선만 그린 노선도에서 다른 노선은 환승 표시로만 나온다. 빠진 노선으로 흐리게 하지 않도록 뺀다.
  const mapLines = mapUrl === region.mapUrl ? region.lines : playableLines;
  // 끝난 뒤 결과 화면을 잠시 접고 노선도를 볼 수 있다.
  const [showMap, setShowMap] = useState(false);
  const [showedMap, setShowedMap] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** 휴대폰에서 노선 목록을 펼쳤는지. */
  const [picking, setPicking] = useState(false);

  const plateRef = useRef<AnswerPlateHandle>(null);
  const { rootRef, headerRef, dockRef } = useDock(engine);

  const isTerritory = multi?.settings.mode === "territory";
  const isLocate = !multi && soloMode === "locate";

  // ── 판 ───────────────────────────────────────────────────────────────────
  const {
    round,
    score,
    play,
    end,
    startClock,
    endsAt,
    startsIn,
    remaining,
    timeUp,
    playing,
    ended,
    previousBest,
    newBadges,
  } = useRound({ settings, soloMode, only, multi, ready: engine !== null });
  const { score: solved, solvedByLine, cleared, outOf } = score;
  const { between, skipped } = round;
  const starting = startsIn > 0;
  // 위치 맞히기에는 노선 목록이 없다. 컴퓨터에서도 왼쪽 단을 비우고 노선도를 끝까지 편다.
  const spread = isLocate && !ended;

  const handleEngineReady = useCallback(
    (next: MapEngineHandle) => {
      setEngine(next);
      startClock();
    },
    [startClock],
  );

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

  // 결과 화면이 덮고 있는 동안에는 노선을 놓아 둔다. 다시 고르면 그 노선에 새로 맞춘다.
  const shownLine = ended && !showMap ? null : selected;
  useEffect(() => {
    engine?.selectLine(shownLine);
  }, [engine, shownLine]);

  // 드러난 역을 노선도에 칠한다. 땅따먹기는 누가 차지했든 그 사람 색으로, 못 맞힌 역은 빨갛게.
  const ink = useMemo(() => {
    const colors = new Map(multi?.players.map((p) => [p.id, p.color]));
    const next = new Map<string, string | null>([...score.known].map((id) => [id, null]));
    if (isTerritory) {
      // 이미 나가고 없는 사람이 차지한 역은 회색으로 남긴다.
      for (const { station, player } of multi?.answers ?? []) {
        next.set(station, colors.get(player) ?? "#737373");
      }
    }
    for (const id of ended ? score.missed : skipped) next.set(id, MISSED_INK);
    return next;
  }, [multi, isTerritory, score, ended, skipped]);
  useEffect(() => engine?.paint(ink), [engine, ink]);

  /** 이름을 크게 띄울 역. 같은 역을 다시 띄울 수도 있어서 매번 새로 만든다. */
  const [pop, setPop] = useState<{ station: string } | null>(null);
  // 칠한 다음에 띄워야 하므로 위의 effect보다 뒤에 둔다.
  useEffect(() => {
    if (pop) engine?.pop(pop.station);
  }, [engine, pop]);

  const changeView = useCallback(
    (next: ViewSettings) => {
      setView(next);
      if (!lineMap || next.lineMap === view.lineMap) return;
      // 노선도가 통째로 바뀐다. 새 노선도가 뜨면 드러난 역은 다시 칠해진다.
      setEngine(null);
      setPop(null);
    },
    [lineMap, view.lineMap],
  );

  // 방금 다 맞힌 노선에 열차를 보낸다. 새로고침해서 돌아온 판의 노선은 이미 지난 일이다.
  const completedRef = useRef<Set<string> | null>(null);
  const showUntil = useRef(0);
  useEffect(() => {
    if (!engine) return;
    const completed = playableLines
      .filter((line) => solvedByLine[line.id] >= line.stationCount)
      .map((line) => line.id);
    const before = completedRef.current;
    completedRef.current = new Set(completed);
    if (!before) return;
    for (const id of completed) {
      if (!before.has(id)) showUntil.current = Date.now() + engine.celebrate(id);
    }
  }, [engine, playableLines, solvedByLine]);

  // 끝날 때 끝낼지 묻던 창이 떠 있었으면 뒤로 가기로 바뀐 주소를 되돌린다.
  useEffect(() => {
    if (ended) stay();
  }, [ended]);

  // 혼자 할 때는 다 맞히면 시간이 남아도 끝난다. 여럿이 할 때는 서버가 끝낸다.
  useEffect(() => {
    if (!cleared || ended) return;
    const timer = window.setTimeout(
      () => end("cleared"),
      Math.max(0, showUntil.current - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [cleared, ended, end]);

  // 물을 역을 노선도에 표시한다. 화면 배치(arrange)가 먼저 끝나 있어야 가운데가 맞는다.
  const askId = isLocate && playing && !between ? askedNow(round) : null;
  useEffect(() => {
    if (isLocate) engine?.ask(askId);
  }, [engine, isLocate, askId]);

  // 맞혔든 넘겼든 답을 잠깐 보여 준 뒤 다음 역을 묻는다.
  useEffect(() => {
    if (!between || ended) return;
    const timer = window.setTimeout(() => play({ type: "next" }), NEXT_MS);
    return () => window.clearTimeout(timer);
  }, [between, ended, play]);

  // ── 정답 처리 ────────────────────────────────────────────────────────────
  const flash = useCallback((next: Feedback) => plateRef.current?.show(next), []);

  const submit = async (raw: string) => {
    if (!playing || between || (!isLocate && !selected)) return;

    const verdict = judge(round, raw, selected, score.known);
    if (verdict.kind === "wrong") {
      flash({ kind: "wrong", word: raw, label: "오답" });
      return;
    }
    const { id } = verdict.station;
    if (verdict.kind === "known") {
      setPop({ station: id });
      const label = isTerritory ? "이미 차지된 역" : "이미 맞힌 역";
      flash({ kind: "duplicate", word: raw, label });
      return;
    }

    if (multi) {
      const result = await multi.answer(id);
      if (result !== "won") {
        const label = { taken: "이미 차지된 역", late: "시간 종료", failed: "전송 실패" }[result];
        flash({ kind: "duplicate", word: raw, label });
        return;
      }
    } else {
      play({ type: "solve", station: id });
    }
    setPop({ station: id });
    flash({ kind: "correct", word: raw });
  };

  const skip = () => {
    const station = askedNow(round);
    if (!playing || !station || between) return;
    play({ type: "skip" });
    setPop({ station });
    flash({
      kind: "duplicate",
      word: region.stations.get(station)?.name ?? station,
      label: "정답",
    });
  };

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
              (a) =>
                a.player === p.id && region.stations.get(a.station)?.lines.includes(line.id),
            ).length,
          }))
          .filter((share) => share.count > 0),
      ]),
    );
  }, [multi, isTerritory, playableLines, region]);

  // 출발 전에는 아직 센 시간이 없다. 0초가 아니라 제한시간이 다 남은 것으로 보여 준다.
  const waiting = endsAt === null || (remaining === 0 && !timeUp && !ended);
  const fullTime = settings.minutes * 60;
  const clock = formatClock(waiting ? fullTime : remaining);
  const urgent = !ended && !waiting && remaining <= 30;
  // 막대는 다음 초의 자리까지 1초에 걸쳐 줄어들어 끊기지 않는다.
  const timeLeft = waiting ? 1 : Math.min(1, Math.max(0, remaining - 1) / fullTime);

  // 노선을 고르면 바로 칠 수 있게 입력칸으로 넘어간다. 휴대폰 키보드는 손가락이 닿은
  // 그 순간에 포커스를 줘야만 올라오므로, 화면에 먼저 반영하고 이어서 포커스를 준다.
  const handleSelectLine = useCallback(
    (line: string | null) => {
      flushSync(() => {
        setSelected(line ?? onlyLine);
        setPicking(false);
      });
      if (line && playing) plateRef.current?.focus();
    },
    [onlyLine, playing],
  );

  // 컴퓨터에서는 시작하자마자 칠 수 있게 한다. 휴대폰에서는 누르지 않은 키보드가 올라오지 않는다.
  useEffect(() => {
    if (!playing || !(onlyLine || isLocate)) return;
    if (window.matchMedia("(pointer: fine)").matches) plateRef.current?.focus();
  }, [playing, onlyLine, isLocate]);

  // 노선도를 누르면 휴대폰에서는 펼친 목록과 키보드를 내리고,
  // 컴퓨터에서는 노선도로 넘어간 포커스를 입력칸에 돌려준다.
  useEffect(
    () =>
      engine?.onTap(() => {
        setPicking(false);
        if (window.matchMedia("(pointer: fine)").matches) plateRef.current?.focus();
        else plateRef.current?.blur();
      }),
    [engine],
  );

  // 위치 맞히기에서는 묻는 역의 노선이 곧 고른 노선이다.
  const asked = region.stations.get(askedNow(round) ?? round.questions.at(-1) ?? "");
  const selectedLine =
    isLocate && !ended
      ? (playableLines.find((l) => asked?.lines.includes(l.id)) ?? playableLines[0])
      : (playableLines.find((l) => l.id === selected) ?? null);
  const exitLabel = multi ? "방 나가기" : ended ? "처음으로" : "게임 끝내기";

  // 하던 게임이 있으면 한 번 묻는다. 혼자 할 때는 그대로 끝내고 결과를 보여 준다.
  const requestExit = () => {
    setMenuOpen(false);
    // 위치 맞히기에서 넘기기만 했어도 못 맞힌 역을 볼 수 있어야 한다.
    if (ended || (!multi && solved + skipped.length === 0)) onExit();
    else setLeaving(true);
  };

  // 브라우저의 뒤로 가기(휴대폰에서 화면을 미는 것 포함). 떠 있는 것이 있으면 그것부터 닫고,
  // 없으면 나가기 버튼을 누른 것과 같다.
  const goBack = () => {
    if (menuOpen || picking || (ended && showMap)) {
      setMenuOpen(false);
      setPicking(false);
      if (ended) setShowMap(false);
      stay();
    } else {
      requestExit();
    }
  };
  const goBackRef = useRef(goBack);
  useEffect(() => {
    goBackRef.current = goBack;
  });
  useEffect(() => guardBack(() => goBackRef.current()), []);

  const opponents = multi?.players.filter((p) => p.id !== multi.me.id) ?? [];

  return (
    <div ref={rootRef} data-own-theme className="fixed inset-0 overflow-hidden bg-background">
      <h1 className="sr-only">{region.label} 지하철 게임</h1>

      {/* 결과 화면이 덮고 있는 동안에는 뒤의 버튼이 눌리지 않게 한다. */}
      <div className="contents" inert={ended && !showMap}>
        <SubwayMap
          key={`${mapUrl}:${settings.lines.join(",")}`}
          label={region.label}
          lines={mapLines}
          mapUrl={mapUrl}
          enabledLines={settings.lines}
          onReady={handleEngineReady}
          fadeEdge={!spread}
          className={cn("absolute inset-0", !spread && "lg:left-[272px]")}
        />

        {/* ── 시간·점수 (컴퓨터에서는 노선 목록까지 왼쪽 단에) ─────────────── */}
        <div
          ref={headerRef}
          className={cn(
            "absolute inset-x-0 top-0 z-10 touch-none bg-linear-to-b from-background from-65% to-transparent px-4 pt-[env(safe-area-inset-top)] pb-3",
            "lg:right-auto lg:bg-none",
            spread
              ? "lg:top-3.5 lg:left-3.5 lg:w-60 lg:rounded-3xl lg:bg-card lg:px-3 lg:pt-4 lg:pb-5 lg:ring-1 lg:ring-foreground/13"
              : "lg:bottom-0 lg:flex lg:w-[272px] lg:flex-col lg:touch-auto lg:overflow-y-auto lg:px-5 lg:pt-[clamp(16px,3.5vh,28px)] lg:pb-20 lg:[scrollbar-width:none]",
          )}
        >
          {/* 점수가 주인공이고 시간은 곁들인다. 아래 막대는 남은 시간만큼 줄어든다. */}
          <div className="relative flex h-13 items-center gap-3 lg:h-auto lg:shrink-0 lg:px-2.5">
            <div className="flex min-w-0 flex-1 items-baseline">
              <RollingCount
                value={solved}
                ink={selectedLine?.color}
                className={cn(
                  "text-[32px] leading-none font-bold tracking-[-0.04em] lg:text-[48px]",
                  // 폭을 맞춘 숫자에서 1은 왼쪽이 비어, 아래 막대와 줄이 어긋나 보인다.
                  String(solved).startsWith("1") && "-ml-[0.1em]",
                )}
              />
              <span className="tnum ml-0.5 text-sm font-semibold text-muted-foreground lg:text-base">
                {isLocate && outOf === 0 ? null : `/${outOf}`}
              </span>
              <span
                role="timer"
                className={cn(
                  "tnum text-xl leading-none font-semibold tracking-[-0.02em]",
                  // 휴대폰에서는 점수 자릿수와 상관없이 화면 한가운데에 둔다.
                  "absolute top-1/2 left-1/2 -translate-1/2 lg:static lg:ml-auto lg:translate-none lg:text-2xl",
                  urgent && "text-destructive",
                )}
              >
                {clock}
              </span>
            </div>
            <MapTools className="shrink-0 touch-manipulation p-0.5 lg:hidden">
              {isLocate ? null : (
                <MapTool label="화면 설정" className={SMALL_TOOL} onClick={() => setMenuOpen(true)}>
                  <Settings2 className="size-4" />
                </MapTool>
              )}
              <MapTool label="테마 전환" className={SMALL_TOOL} onClick={toggleTheme}>
                <ThemeIcon className="size-4" />
              </MapTool>
              <MapTool label={exitLabel} className={SMALL_TOOL} onClick={requestExit}>
                <X className="size-4" />
              </MapTool>
            </MapTools>
          </div>
          <div className="mb-1 lg:mt-3 lg:mb-0 lg:shrink-0 lg:px-2.5">
            <div className="relative h-1 overflow-hidden rounded-full bg-foreground/13">
              <div
                className={cn(
                  "absolute inset-0 origin-left transition-[transform,background-color] duration-1000 ease-linear",
                  urgent ? "bg-destructive" : "bg-foreground",
                )}
                style={{
                  transform: `scaleX(${timeLeft})`,
                  // 땅따먹기에서는 노선도에 칠해질 내 색. 얼마 안 남으면 시계와 함께 빨개진다.
                  backgroundColor: multi && isTerritory && !urgent ? multi.me.color : undefined,
                }}
              />
            </div>
          </div>

          {opponents.length > 0 ? (
            <ul className="flex touch-pan-x items-center gap-x-4 overflow-x-auto [scrollbar-width:none] lg:mt-4 lg:flex-col lg:items-stretch lg:gap-y-1 lg:px-2.5">
              {opponents.map((p) => (
                <li
                  key={p.id}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 text-sm lg:min-w-0 lg:gap-2 lg:text-[15px]",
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
                  <RollingCount value={p.score} clip className="font-bold" />
                </li>
              ))}
            </ul>
          ) : null}

          <LineList
            lines={playableLines}
            selected={selected}
            solvedByLine={solvedByLine}
            disabled={!playing && !ended}
            onSelect={handleSelectLine}
            // 입력칸을 지나는 노선 줄 바로 위에 붙인다. 고르고 나서 입력칸까지 눈과 손이 덜 움직인다.
            className={cn("mt-auto hidden shrink-0 pt-5", !spread && "lg:grid")}
          />
        </div>

        {/* ── 노선 줄과 입력칸. 키보드가 올라오면 그 위로 따라 올라간다 ──────── */}
        <div
          ref={dockRef}
          className={cn(
            "absolute inset-x-0 bottom-0 z-20 touch-none bg-background pb-[max(0.75rem,env(safe-area-inset-bottom))]",
            "transition-transform duration-[320ms] ease-sheet",
            "before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-6 before:bg-linear-to-t before:from-background before:to-transparent",
            "lg:bottom-6 lg:bg-transparent lg:pb-0 lg:before:hidden",
          )}
        >
          {isLocate && !ended ? (
            <div className="mb-2 flex justify-center lg:mb-3">
              <Button
                variant="secondary"
                disabled={!playing}
                // 포커스가 입력칸에 남아야 휴대폰 키보드가 내려가지 않는다.
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={skip}
              >
                <SkipForward />
                모르겠어요
              </Button>
            </div>
          ) : null}
          {/* 노선이 하나뿐이면 고를 것이 없고 진행률은 입력칸에도 있다. 그 자리를 노선도에 준다. */}
          {onlyLine ? null : (
            <LineRail
              lines={playableLines}
              selected={selected}
              solvedByLine={solvedByLine}
              disabled={!playing && !ended}
              onSelect={handleSelectLine}
              expanded={picking}
              onExpandedChange={setPicking}
              className={cn("mb-1.5 lg:hidden", isLocate && !ended && "hidden")}
            />
          )}

          {ended ? (
            <div className="flex h-14 items-center justify-center px-3 lg:h-16">
              <Button
                size="lg"
                className="w-full max-w-[480px] lg:w-auto lg:px-8"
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
              count={isLocate ? "" : undefined}
              disabled={!playing}
              onSubmit={submit}
              onPickLine={() => setPicking(playableLines.length > RAIL_FITS)}
            />
          )}
        </div>

        {/* ── 화면 설정·테마·나가기 ─────────────────────────────────────────── */}
        <MapTools className="absolute top-3 right-3.5 z-20 hidden lg:flex">
          {/* 화면 설정은 모두 노선을 골랐을 때의 모습에 관한 것이라 위치 맞히기에서는 쓸 데가 없다. */}
          {isLocate ? null : (
            <Popover.Root>
              <Popover.Trigger
                render={
                  <MapTool label="화면 설정">
                    <Settings2 className="size-[18px]" />
                  </MapTool>
                }
              />
              <Popover.Portal>
                {/* 노선도는 따로 떨어진 문서라 그 위의 클릭이 여기까지 올라오지 않는다. 막을 깔아 받는다. */}
                <Popover.Backdrop className="fixed inset-0 z-40" />
                <Popover.Positioner className="z-50" align="end" alignOffset={-84} sideOffset={12}>
                  <Popover.Popup
                    aria-label="화면 설정"
                    className="w-80 origin-(--transform-origin) rounded-3xl bg-popover px-5 py-2 ring-1 ring-foreground/13 outline-none transition-[opacity,scale] duration-150 ease-sheet data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0"
                  >
                    <ViewSettingsPanel
                      value={view}
                      hasLineMap={lineMap !== null}
                      onChange={changeView}
                    />
                  </Popover.Popup>
                </Popover.Positioner>
              </Popover.Portal>
            </Popover.Root>
          )}
          <MapTool label="테마 전환" onClick={toggleTheme}>
            <ThemeIcon className="size-[18px]" />
          </MapTool>
          <MapTool label={exitLabel} onClick={requestExit}>
            <X className="size-[18px]" />
          </MapTool>
        </MapTools>

        <Sheet open={menuOpen} onOpenChange={setMenuOpen} title="화면 설정">
          <ViewSettingsPanel value={view} hasLineMap={lineMap !== null} onChange={changeView} />
        </Sheet>

        {/* 묻는 동안에도 시계는 간다. 그사이 시간이 다 되면 창을 닫고 결과로 넘어간다. */}
        <Confirm
          open={leaving && !ended}
          onOpenChange={(open) => {
            setLeaving(open);
            if (!open) stay();
          }}
          title={multi ? "방에서 나갈까요?" : "게임을 끝낼까요?"}
          description={multi ? "진행 중인 게임에서 빠지게 됩니다." : undefined}
          cancelLabel="계속하기"
          confirmLabel={multi ? "나가기" : "끝내기"}
          onConfirm={multi ? onExit : () => end("stopped")}
        />

        {starting && multi ? (
          <div className="fixed inset-0 z-40 grid place-items-center bg-background/95 text-center font-bold">
            <div>
              <Crumbs
                path={[region.label, MULTI_MODE_INFO[multi.settings.mode].label]}
                className="justify-center text-lg tracking-tight lg:text-xl"
              />
              <Count value={startsIn} />
            </div>
          </div>
        ) : null}
      </div>

      {multi && !multi.connected ? <LostNotice /> : null}

      {ended && !showMap ? (
        <ResultScreen
          name={`${region.label} · ${
            (multi ? MULTI_MODE_INFO[multi.settings.mode] : SOLO_MODE_INFO[soloMode]).label
          }`}
          condition={only ? "틀린 역만" : `${settings.minutes}분`}
          title={
            // 물어본 역을 다 맞혔어도 남은 역이 있으면 완주가 아니다.
            isLocate && !cleared
              ? timeUp
                ? "시간 종료"
                : "게임 종료"
              : isLocate && skipped.length > 0
                ? "모두 풀었습니다"
                : undefined
          }
          lines={resultLines(round)}
          solvedByLine={solvedByLine}
          missed={missedByLine(round.setup, score.missed)}
          missedLabel={isTerritory ? "아무도 못 맞힌 역" : "못 맞힌 역"}
          solved={solved}
          total={outOf}
          previousBest={previousBest}
          newBadges={newBadges}
          stopped={round.ending !== "time"}
          players={resultPlayers}
          shares={shares}
          initialLine={showedMap ? selected : null}
          onShowMap={(line) => {
            setSelected(line);
            setShowMap(true);
            setShowedMap(true);
          }}
          onReplay={onReplay}
          retryCount={isLocate ? skipped.length : 0}
          onRetryMissed={() => onRetryMissed?.([...skipped])}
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
      className="tnum animate-pop-in mt-2 text-[min(32vw,8rem)] leading-none tracking-[-0.06em]"
    >
      {value}
    </p>
  );
}
