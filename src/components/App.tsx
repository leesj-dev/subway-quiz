"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { House } from "lucide-react";

import { GameScreen } from "@/components/GameScreen";
import { HomeScreen } from "@/components/screens/HomeScreen";
import { LobbyScreen } from "@/components/screens/LobbyScreen";
import { MultiEntryScreen } from "@/components/screens/MultiEntryScreen";
import { SetupScreen } from "@/components/screens/SetupScreen";
import { Button } from "@/components/ui/button";
import {
  defaultSettings,
  randomPlayerName,
  withRegion,
  type GameSettings,
} from "@/lib/game";
import { createMatch, joinMatch, MatchError } from "@/lib/match";
import { MatchSession, type MatchState } from "@/lib/matchSession";
import { getPath, getRoomCode, goHome, guardBack, open, subscribe, toPath } from "@/lib/navigation";
import { REGION_IDS, type RegionId } from "@/lib/regions";
import {
  getIdentity,
  readCurrentMatch,
  readPlayerName,
  writeCurrentMatch,
  writePlayerName,
} from "@/lib/storage";
import { isMultiplayerConfigured } from "@/lib/supabase";

// ── 브라우저에만 있는 값들 ────────────────────────────────────────────────
// 서버 렌더에는 없고 클라이언트에서만 읽히므로 useSyncExternalStore로 가져온다.
// (한 번 정해지면 바뀌지 않아서 구독은 비워 둔다.)
const noSubscribe = () => () => {};

let cachedName: string | null = null;
const storedName = () => (cachedName ??= readPlayerName() ?? randomPlayerName());

/** 처음 열었을 때 주소에 적혀 있던 지역. 설정 화면에서 새로고침해도 고른 지역이 남는다. */
let cachedRegion: RegionId | null = null;
const regionFromUrl = () => {
  const wanted = new URLSearchParams(window.location.search).get("region");
  return (cachedRegion ??= REGION_IDS.find((id) => id === wanted) ?? "seoul");
};

/** 다른 방의 초대 링크를 연 것이면 하던 방으로 돌아가지 않는다. */
let cachedMatch: string | null | undefined;
const matchToResume = () => {
  if (cachedMatch === undefined) {
    const saved = readCurrentMatch();
    const invited = getRoomCode();
    cachedMatch = !invited || invited === saved ? saved : null;
  }
  return cachedMatch;
};

/** 주소에도 방 코드를 남긴다. 주소창을 그대로 복사해 보내도 초대가 된다. */
function openRoom(code: string) {
  writeCurrentMatch(code);
  open("/room", { code });
}

const NO_MATCH: MatchState = { match: null, closed: false, connected: true, error: null };

export function App() {
  const pathname = usePathname();
  const path = useSyncExternalStore(subscribe, getPath, () => toPath(pathname));
  // 서버는 주소 뒤의 ?code=, ?region=을 모른다. 알기 전에는 null이다.
  const roomCode = useSyncExternalStore(subscribe, getRoomCode, () => null);
  const urlRegion = useSyncExternalStore(noSubscribe, regionFromUrl, () => null);
  const defaultName = useSyncExternalStore(noSubscribe, storedName, () => "");

  const [chosen, setChosen] = useState<GameSettings | null>(null);
  const soloSettings = useMemo(
    () => chosen ?? defaultSettings(urlRegion ?? undefined),
    [chosen, urlRegion],
  );
  /** 혼자 하는 중이면 몇 번째 판인지. */
  const [run, setRun] = useState<number | null>(null);

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const playerName = nameDraft ?? defaultName;

  const [session, setSession] = useState<MatchSession | null>(null);
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { match, closed, connected, error: matchError } = useSyncExternalStore(
    session?.subscribe ?? noSubscribe,
    session?.getState ?? (() => NO_MATCH),
    () => NO_MATCH,
  );

  // 새로고침했거나 휴대폰이 탭을 비웠다 다시 연 경우, 하던 방으로 돌아간다.
  const resumeCode = useSyncExternalStore(noSubscribe, matchToResume, () => null);
  const [resumed, setResumed] = useState(false);
  useEffect(() => {
    if (!resumeCode || !isMultiplayerConfigured) return;
    const id = window.setTimeout(() => {
      setResumed(true);
      setSession(new MatchSession(resumeCode, getIdentity(), storedName()));
      if (getPath() !== "/room") openRoom(resumeCode);
    });
    return () => window.clearTimeout(id);
  }, [resumeCode]);

  const enter = async (kind: "create" | "join", code = "") => {
    setBusy(kind);
    setError(null);
    try {
      const me = getIdentity();
      const name = playerName.trim() || randomPlayerName();
      writePlayerName(name);
      const first =
        kind === "create"
          ? await createMatch(me, name, defaultSettings(soloSettings.region))
          : await joinMatch(code, me, name);
      setSession(new MatchSession(first.code, me, name, first));
      openRoom(first.code);
    } catch (e) {
      setError(e instanceof MatchError ? e.message : "방에 참가할 수 없습니다.");
    } finally {
      setBusy(null);
    }
  };

  /** 하던 것을 모두 접고 처음 화면으로. */
  const exit = useCallback(() => {
    writeCurrentMatch(null);
    setSession(null);
    setRun(null);
    setError(null);
    goHome();
  }, []);

  const leave = useCallback(() => {
    session?.leave();
    exit();
  }, [session, exit]);

  // 대기실에서 뒤로 가면 방에서 나간다. 게임 중에는 게임 화면이 직접 받아서 먼저 묻는다.
  const waiting = session !== null && (closed || match?.status !== "playing");
  useEffect(() => (waiting ? guardBack(leave) : undefined), [waiting, leave]);

  // ── 방에 들어가 있는 동안 ────────────────────────────────────────────────
  if (session) {
    if (closed) {
      return (
        <Notice title="종료된 방입니다" onHome={exit} />
      );
    }
    if (!match) return <Waiting />;

    if (match.status === "lobby") {
      return (
        <LobbyScreen
          match={match}
          connected={connected}
          error={matchError}
          onChange={session.configure}
          onStart={session.begin}
          onLeave={leave}
        />
      );
    }

    return (
      <GameScreen
        key={`${match.code}:${match.round}`}
        settings={match.settings}
        multi={{
          ...match,
          connected,
          answer: session.answer,
          settle: session.settle,
        }}
        onExit={leave}
        onReplay={match.isHost ? () => void session.again() : undefined}
      />
    );
  }

  if (resumeCode && isMultiplayerConfigured && !resumed) return <Waiting />;

  // ── 방 밖 ────────────────────────────────────────────────────────────────
  if (run !== null) {
    return (
      <GameScreen
        key={`solo:${run}`}
        settings={soloSettings}
        onExit={exit}
        onReplay={() => setRun(run + 1)}
      />
    );
  }

  // 게임 도중에 새로고침하면 하던 판은 없다. 같은 지역의 설정부터 다시 한다.
  if (path === "/setup" || path === "/play") {
    if (!urlRegion) return <Waiting />;
    return (
      <SetupScreen
        settings={soloSettings}
        onChange={setChosen}
        onBack={exit}
        onStart={() => {
          setRun(0);
          open("/play", { region: soloSettings.region });
        }}
      />
    );
  }

  if ((path === "/multi" || path === "/room") && isMultiplayerConfigured) {
    if (roomCode === null) return <Waiting />;
    return (
      <MultiEntryScreen
        region={soloSettings.region}
        name={playerName}
        initialCode={roomCode}
        onNameChange={setNameDraft}
        onCreate={() => void enter("create")}
        onJoin={(code) => void enter("join", code)}
        busy={busy}
        error={error}
        onBack={exit}
      />
    );
  }

  return (
    <HomeScreen
      region={soloSettings.region}
      onRegionChange={(next) => setChosen(withRegion(soloSettings, next))}
      onSingle={() => open("/setup", { region: soloSettings.region })}
      onMulti={() => {
        setError(null);
        open("/multi");
      }}
      multiDisabled={!isMultiplayerConfigured}
    />
  );
}

function Waiting() {
  return (
    <div className="grid min-h-[100svh] place-items-center text-[15px] font-bold text-muted-foreground">
      불러오는 중…
    </div>
  );
}

function Notice({ title, onHome }: { title: string; onHome: () => void }) {
  return (
    <main className="flex min-h-[100svh] animate-rise-in flex-col items-start justify-center gap-4 px-5 lg:px-14">
      <h1 className="text-[28px] leading-tight font-bold tracking-[-0.03em] lg:text-4xl">
        {title}
      </h1>
      <Button size="lg" onClick={onHome}>
        <House />
        처음으로
      </Button>
    </main>
  );
}
