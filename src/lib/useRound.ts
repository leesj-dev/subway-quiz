import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { syncAccount } from "@/lib/account";
import type { GameSettings, SoloMode } from "@/lib/game";
import type { MatchSession, MatchView } from "@/lib/matchSession";
import { addPlay } from "@/lib/plays";
import { addBadges, readBadges } from "@/lib/progress";
import {
  earnedBadges,
  playRound,
  startRound,
  tally,
  toPlay,
  type Ending,
  type RoundEvent,
} from "@/lib/round";
import { readHighScore, writeHighScore } from "@/lib/storage";
import { useCountdown } from "@/lib/useCountdown";

export type MultiContext = MatchView & {
  connected: boolean;
  answer: MatchSession["answer"];
  settle: MatchSession["settle"];
};

/**
 * 판 하나를 시계, 서버의 답안, 저장된 기록과 잇는다. 규칙은 모두 round.ts에 있고,
 * 노선도와 화면은 여기서 돌려준 값을 그리기만 한다.
 */
export function useRound({
  settings,
  soloMode,
  only,
  multi,
  ready,
}: {
  settings: GameSettings;
  soloMode: SoloMode;
  only: readonly string[] | null;
  multi?: MultiContext;
  /** 노선도가 떠서 답을 칠 수 있는지. */
  ready: boolean;
}) {
  const [round, setRound] = useState(() =>
    startRound({
      mode: multi?.settings.mode ?? soloMode,
      region: settings.region,
      lines: settings.lines,
      only,
    }),
  );
  const play = useCallback(
    (event: RoundEvent) => setRound((current) => playRound(current, event)),
    [],
  );
  const end = useCallback((by: Ending) => play({ type: "end", by }), [play]);

  // 여럿이 할 때는 서버에 쌓인 것이 곧 답안지다. 그래서 새로고침해도 이어서 할 수 있다.
  const [claims, me] = [multi?.answers, multi?.me.id];
  const score = useMemo(
    () => tally(round, claims && me ? { all: claims, me } : undefined),
    [round, claims, me],
  );
  const ended = round.ending !== null;

  // ── 시계 ─────────────────────────────────────────────────────────────────
  const [soloEndsAt, setSoloEndsAt] = useState<number | null>(null);
  /** 혼자 할 때는 노선도가 다 뜬 순간부터 잰다. 하던 중에 노선도를 바꿔도 시계는 그대로 간다. */
  const startClock = useCallback(
    () => setSoloEndsAt((at) => at ?? Date.now() + settings.minutes * 60_000),
    [settings.minutes],
  );
  const endsAt = multi ? multi.endsAt : soloEndsAt;
  /** 여럿이 할 때 다 같이 출발하기까지 남은 초. */
  const startsIn = useCountdown(multi ? multi.startsAt : null);
  const [timeUp, setTimeUp] = useState(false);
  const remaining = useCountdown(timeUp || ended || score.cleared ? null : endsAt, () =>
    setTimeUp(true),
  );
  const playing = ready && !timeUp && !ended && startsIn === 0 && !score.cleared;

  // 시간이 다 되면 끝낸다. 여럿이 할 때는 막판 답안까지 모은 뒤에 끝낸다.
  const settle = multi?.settle;
  useEffect(() => {
    if (!timeUp) return;
    let gone = false;
    void (async () => {
      await settle?.();
      if (!gone) end("time");
    })();
    return () => {
      gone = true;
    };
  }, [timeUp, settle, end]);

  // ── 남기기 ───────────────────────────────────────────────────────────────
  const [previousBest] = useState(() => (multi || only ? null : readHighScore(settings, soloMode)));
  const [ownedBefore] = useState(readBadges);
  const players = useMemo(
    () => multi?.players.map((p) => ({ score: p.score, isMe: p.id === multi.me.id })),
    [multi],
  );
  const badges = useMemo(() => earnedBadges(round, score, players), [round, score, players]);

  // 배지는 얻은 순간에 남긴다. 그 뒤에 판을 그만두어도 남는다.
  useEffect(() => {
    if (badges.length > 0) addBadges(badges);
  }, [badges]);

  const recorded = useRef(false);
  useEffect(() => {
    if (!ended || recorded.current) return;
    recorded.current = true;
    if (!multi && !only) writeHighScore(settings, score.score, soloMode);
    // 틀린 역만 다시 푼 판은 다른 판과 견줄 수 없어 남기지 않는다.
    if (!only && endsAt !== null) {
      addPlay(
        toPlay(round, score, {
          // 끝난 방을 새로고침해도 같은 판인 줄 알 수 있게 방과 회차로 짓는다.
          id: multi ? `${multi.code}:${multi.round}:${multi.me.id}` : crypto.randomUUID(),
          at: Math.min(Date.now(), endsAt),
          startedAt: multi ? multi.startsAt : endsAt - settings.minutes * 60_000,
          minutes: settings.minutes,
          before: previousBest ?? 0,
          players,
        }),
      );
    }
    void syncAccount();
  }, [ended, endsAt, multi, only, players, previousBest, round, score, settings, soloMode]);

  return {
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
    /** 이 판에서 처음 얻은 배지. */
    newBadges: useMemo(() => badges.filter((id) => !(id in ownedBefore)), [badges, ownedBefore]),
  };
}
