"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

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
import {
  getIdentity,
  readCurrentMatch,
  readPlayerName,
  writeCurrentMatch,
  writePlayerName,
} from "@/lib/storage";
import { isMultiplayerConfigured } from "@/lib/supabase";

/** 방에 들어가 있지 않을 때의 화면. 방에 들어가면 방 상태가 화면을 정한다. */
type Stage = "home" | "setup" | "multi" | "solo";

// ── 브라우저에만 있는 값들 ────────────────────────────────────────────────
// 서버 렌더에는 없고 클라이언트에서만 읽히므로 useSyncExternalStore로 가져온다.
// (한 번 정해지면 바뀌지 않아서 구독은 비워 둔다.)
const noSubscribe = () => () => {};

let cachedName: string | null = null;
const storedName = () => (cachedName ??= readPlayerName() ?? randomPlayerName());

let cachedCode: string | null = null;
const codeFromUrl = () =>
  (cachedCode ??=
    new URLSearchParams(window.location.search)
      .get("code")
      ?.toUpperCase()
      .replace(/[^A-Z]/g, "")
      .slice(0, 6) ?? "");

/** 다른 방의 초대 링크를 연 것이면 하던 방으로 돌아가지 않는다. */
let cachedMatch: string | null | undefined;
const matchToResume = () => {
  if (cachedMatch === undefined) {
    const saved = readCurrentMatch();
    cachedMatch = !codeFromUrl() || codeFromUrl() === saved ? saved : null;
  }
  return cachedMatch;
};

/** 주소에도 방 코드를 남긴다. 주소창을 그대로 복사해 보내도 초대가 된다. */
function rememberMatch(code: string | null) {
  writeCurrentMatch(code);
  window.history.replaceState(null, "", code ? `?code=${code}` : window.location.pathname);
}

const NO_MATCH: MatchState = { match: null, closed: false, connected: true, error: null };

export default function Page() {
  const initialCode = useSyncExternalStore(noSubscribe, codeFromUrl, () => "");
  const defaultName = useSyncExternalStore(noSubscribe, storedName, () => "");

  // 초대 링크로 들어오면 처음 화면을 거치지 않는다.
  const [chosenStage, setStage] = useState<Stage | null>(null);
  const stage = chosenStage ?? (initialCode && isMultiplayerConfigured ? "multi" : "home");
  const [runId, setRunId] = useState(0);

  const [soloSettings, setSoloSettings] = useState<GameSettings>(() => defaultSettings());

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
      rememberMatch(first.code);
      setSession(new MatchSession(first.code, me, name, first));
    } catch (e) {
      setError(e instanceof MatchError ? e.message : "방에 참가할 수 없습니다.");
    } finally {
      setBusy(null);
    }
  };

  const goHome = useCallback(() => {
    rememberMatch(null);
    setSession(null);
    setError(null);
    setStage("home");
  }, []);

  const leave = useCallback(() => {
    session?.leave();
    goHome();
  }, [session, goHome]);

  // ── 방에 들어가 있는 동안 ────────────────────────────────────────────────
  if (session) {
    if (closed) {
      return (
        <Notice title="종료된 방입니다" onHome={goHome} />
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
  if (stage === "setup") {
    return (
      <SetupScreen
        settings={soloSettings}
        onChange={setSoloSettings}
        onBack={() => setStage("home")}
        onStart={() => {
          setRunId((n) => n + 1);
          setStage("solo");
        }}
      />
    );
  }

  if (stage === "solo") {
    return (
      <GameScreen
        key={`solo:${runId}`}
        settings={soloSettings}
        onExit={() => setStage("home")}
        onReplay={() => setRunId((n) => n + 1)}
      />
    );
  }

  if (stage === "multi") {
    return (
      <MultiEntryScreen
        region={soloSettings.region}
        name={playerName}
        initialCode={initialCode}
        onNameChange={setNameDraft}
        onCreate={() => void enter("create")}
        onJoin={(code) => void enter("join", code)}
        busy={busy}
        error={error}
        onBack={goHome}
      />
    );
  }

  return (
    <HomeScreen
      region={soloSettings.region}
      onRegionChange={(next) => setSoloSettings((prev) => withRegion(prev, next))}
      onSingle={() => setStage("setup")}
      onMulti={() => {
        setError(null);
        setStage("multi");
      }}
      multiDisabled={!isMultiplayerConfigured}
    />
  );
}

function Waiting() {
  return (
    <div className="grid min-h-[100svh] place-items-center text-lg font-bold text-muted-foreground">
      불러오는 중…
    </div>
  );
}

function Notice({ title, onHome }: { title: string; onHome: () => void }) {
  return (
    <main className="flex min-h-[100svh] animate-rise-in flex-col items-start justify-center gap-4 px-5 lg:px-14">
      <h1 className="text-[clamp(2.75rem,9vw,7rem)] leading-tight font-bold tracking-[-0.05em]">
        {title}
      </h1>
      <Button className="mt-4 h-16 px-8 text-xl [&_svg]:size-[22px]" onClick={onHome}>
        <House />
        처음으로
      </Button>
    </main>
  );
}
