import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { House } from "lucide-react";

import { GameScreen } from "@/components/GameScreen";
import { HomeScreen } from "@/components/screens/HomeScreen";
import { LobbyScreen } from "@/components/screens/LobbyScreen";
import { MultiEntryScreen } from "@/components/screens/MultiEntryScreen";
import { RecordsScreen } from "@/components/screens/RecordsScreen";
import { SetupScreen } from "@/components/screens/SetupScreen";
import { Button } from "@/components/ui/button";
import { startAccount } from "@/lib/account";
import {
  defaultSettings,
  randomPlayerName,
  withRegion,
  withSoloMode,
  type SoloMode,
} from "@/lib/game";
import { createMatch, joinMatch, MatchError } from "@/lib/match";
import { MatchSession, type MatchState } from "@/lib/matchSession";
import { getPath, getRoomCode, goHome, guardBack, open, subscribe } from "@/lib/navigation";
import { REGION_IDS } from "@/lib/regions";
import {
  getIdentity,
  readCurrentMatch,
  readPlayerName,
  writeCurrentMatch,
  writePlayerName,
} from "@/lib/storage";
import { isMultiplayerConfigured } from "@/lib/supabase";

/** 주소에 적힌 지역. 설정 화면에서 새로고침해도 고른 지역이 남는다. */
function regionFromUrl() {
  const wanted = new URLSearchParams(window.location.search).get("region");
  return REGION_IDS.find((id) => id === wanted);
}

/**
 * 새로고침했거나 휴대폰이 탭을 비웠다 다시 연 경우, 하던 방으로 돌아간다.
 * 다른 방의 초대 링크를 연 것이면 돌아가지 않는다.
 */
function resumeMatch(name: string) {
  const saved = readCurrentMatch();
  const invited = getRoomCode();
  if (!saved || !isMultiplayerConfigured || (invited && invited !== saved)) return null;
  return new MatchSession(saved, getIdentity(), name);
}

const noSubscribe = () => () => {};
const NO_MATCH: MatchState = {
  match: null,
  closed: false,
  kicked: false,
  connected: true,
  error: null,
};

export function App() {
  const path = useSyncExternalStore(subscribe, getPath);
  const roomCode = useSyncExternalStore(subscribe, getRoomCode);

  const [soloSettings, setSoloSettings] = useState(() => defaultSettings(regionFromUrl()));
  const [soloMode, setSoloMode] = useState<SoloMode>("recall");
  /** 위치 맞히기에서 틀린 역만 다시 할 때 그 역들. */
  const [only, setOnly] = useState<string[] | null>(null);
  /** 혼자 하는 중이면 몇 번째 판인지. */
  const [run, setRun] = useState<number | null>(null);

  const [playerName, setPlayerName] = useState(() => readPlayerName() ?? randomPlayerName());
  const [session, setSession] = useState(() => resumeMatch(playerName));
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const {
    match,
    closed,
    kicked,
    connected,
    error: matchError,
  } = useSyncExternalStore(
    session?.subscribe ?? noSubscribe,
    session?.getState ?? (() => NO_MATCH),
  );

  useEffect(() => void startAccount(), []);

  // 주소에도 방 코드를 남긴다. 주소창을 그대로 복사해 보내도 초대가 된다.
  useEffect(() => {
    if (!session) return;
    writeCurrentMatch(session.code);
    open("/room", { code: session.code });
  }, [session]);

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
      return <Notice title={kicked ? "방장이 내보냈습니다" : "종료된 방입니다"} onHome={exit} />;
    }
    if (!match) return <Waiting />;

    if (match.status === "lobby") {
      return (
        <LobbyScreen
          match={match}
          connected={connected}
          error={matchError}
          onChange={session.configure}
          onPublicChange={session.setPublic}
          onKick={(player) => void session.kick(player)}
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

  // ── 방 밖 ────────────────────────────────────────────────────────────────
  if (run !== null) {
    return (
      <GameScreen
        key={`solo:${run}`}
        settings={soloSettings}
        soloMode={soloMode}
        only={only}
        onExit={exit}
        onReplay={() => {
          setOnly(null);
          setRun(run + 1);
        }}
        onRetryMissed={(ids) => {
          setOnly(ids);
          setRun(run + 1);
        }}
      />
    );
  }

  // 게임 도중에 새로고침하면 하던 판은 없다. 같은 지역의 설정부터 다시 한다.
  if (path === "/setup" || path === "/play") {
    return (
      <SetupScreen
        settings={soloSettings}
        mode={soloMode}
        onModeChange={(next) => {
          setSoloMode(next);
          setSoloSettings((prev) => withSoloMode(prev, next));
        }}
        onChange={setSoloSettings}
        onBack={exit}
        onStart={() => {
          setOnly(null);
          setRun(0);
          open("/play", { region: soloSettings.region });
        }}
      />
    );
  }

  if ((path === "/multi" || path === "/room") && isMultiplayerConfigured) {
    return (
      <MultiEntryScreen
        region={soloSettings.region}
        name={playerName}
        initialCode={roomCode}
        onNameChange={setPlayerName}
        onCreate={() => void enter("create")}
        onJoin={(code) => void enter("join", code)}
        busy={busy}
        error={error}
        onBack={exit}
      />
    );
  }

  if (path === "/records") return <RecordsScreen onBack={exit} />;

  return (
    <HomeScreen
      region={soloSettings.region}
      onRegionChange={(next) => {
        // 제한시간이 새 지역의 기본값으로 돌아가므로 방식도 함께 되돌린다.
        if (next !== soloSettings.region) setSoloMode("recall");
        setSoloSettings((prev) => withRegion(prev, next));
      }}
      onSingle={() => open("/setup", { region: soloSettings.region })}
      onMulti={() => {
        setError(null);
        open("/multi");
      }}
      onRecords={() => open("/records")}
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
