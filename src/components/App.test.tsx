import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { defaultSettings } from "@/lib/game";
import type { MatchSnapshot } from "@/lib/match";
import type { Play } from "@/lib/plays";

/* 주소와 저장해 둔 방으로 앱을 열었을 때 맞는 화면이 나오는지 본다. 서버만 가짜다. */
const server = vi.hoisted(() => ({
  syncMatch: vi.fn(),
  leaveMatch: vi.fn(),
  joinMatch: vi.fn(),
  kickPlayer: vi.fn(),
  setMatchPublic: vi.fn(),
  listMatches: vi.fn(),
}));
vi.mock("@/lib/match", async (original) => ({ ...(await original<object>()), ...server }));
// jsdom에는 캔버스가 없다.
vi.mock("@/components/HomeScene", () => ({ HomeScene: () => null }));
vi.mock("@/lib/supabase", () => {
  const channel = { on: () => channel, subscribe: () => channel, send: async () => {} };
  return {
    isMultiplayerConfigured: true,
    ACCOUNT_KEY: "sq:auth",
    getSupabase: () => ({ channel: () => channel, removeChannel: async () => {} }),
  };
});

const lobby = (): MatchSnapshot => ({
  now: Date.now(),
  code: "ABCDEF",
  hostId: "me",
  isPublic: false,
  settings: { ...defaultSettings("daejeon"), mode: "versus" },
  status: "lobby",
  round: 1,
  startsAt: null,
  endsAt: null,
  players: [
    { id: "me", name: "나", color: "#000", score: 0, online: true, left: false },
    { id: "you", name: "너", color: "#111", score: 0, online: true, left: false },
  ],
  answers: [],
});

async function openApp(url: string, saved?: string) {
  window.history.pushState(null, "", url);
  sessionStorage.setItem("sq:me", JSON.stringify({ id: "me", secret: "s" }));
  if (saved) sessionStorage.setItem("sq:match", saved);
  vi.resetModules();
  const { App } = await import("./App");
  await act(async () => void render(<App />));
}

beforeEach(() => {
  // jsdom에는 없다. 크기를 재는 화면이 뜨기만 하면 되므로 빈 껍데기를 둔다.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  sessionStorage.clear();
  localStorage.clear();
  server.syncMatch.mockReset().mockImplementation(async () => lobby());
  server.leaveMatch.mockReset().mockResolvedValue(null);
  server.joinMatch.mockReset().mockImplementation(async () => lobby());
  server.kickPlayer.mockReset().mockImplementation(async () => lobby());
  server.setMatchPublic
    .mockReset()
    .mockImplementation(async () => ({ ...lobby(), isPublic: true }));
  server.listMatches.mockReset().mockResolvedValue([]);
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("설정 화면의 주소를 열면 적힌 지역으로 시작한다", async () => {
  await openApp("/setup?region=busan");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("부산");
});

test("초대 링크를 열면 방 코드가 적힌 참가 화면이 나온다", async () => {
  await openApp("/room?code=abcdef");
  expect(screen.getByDisplayValue("ABCDEF")).toBeTruthy();
  expect(server.syncMatch).not.toHaveBeenCalled();
});

test("새로고침하면 하던 방으로 돌아가고, 뒤로 가면 방에서 나간다", async () => {
  await openApp("/room?code=ABCDEF", "ABCDEF");
  expect(await screen.findByText("대기실")).toBeTruthy();
  expect(window.location.search).toBe("?code=ABCDEF");

  await act(async () => {
    const moved = new Promise((done) => window.addEventListener("popstate", done, { once: true }));
    window.history.back();
    await moved;
  });
  expect(server.leaveMatch).toHaveBeenCalledOnce();
  expect(sessionStorage.getItem("sq:match")).toBeNull();
  expect(window.location.pathname).toBe("/");
});

test("다른 방의 초대 링크를 열면 하던 방으로 돌아가지 않는다", async () => {
  await openApp("/room?code=ZZZZZZ", "ABCDEF");
  expect(screen.getByDisplayValue("ZZZZZZ")).toBeTruthy();
  expect(server.syncMatch).not.toHaveBeenCalled();
});

test("공개방 목록에서 누른 방에 들어간다", async () => {
  server.listMatches.mockResolvedValue([
    {
      code: "QWERTY",
      mode: "versus",
      region: "daejeon",
      lines: ["1호선"],
      minutes: 3,
      host: "철수",
      players: 2,
    },
  ]);
  await openApp("/multi");
  await act(async () => void fireEvent.click(await screen.findByText("철수")));
  expect(server.joinMatch.mock.calls[0][0]).toBe("QWERTY");
  expect(await screen.findByText("대기실")).toBeTruthy();
});

test("방장은 물어본 뒤에 참가자를 내보낸다", async () => {
  await openApp("/room?code=ABCDEF", "ABCDEF");
  await screen.findByText("대기실");
  expect(screen.queryByLabelText("나 내보내기")).toBeNull();
  await act(async () => void fireEvent.click(screen.getByLabelText("너 내보내기")));
  expect(server.kickPlayer).not.toHaveBeenCalled();
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "내보내기" })));
  expect(server.kickPlayer.mock.calls[0][2]).toBe("you");
});

test("방장이 공개방으로 바꾸면 한 번만 보내고 켜진다", async () => {
  server.syncMatch.mockImplementation(async () => lobby());
  await openApp("/room?code=ABCDEF", "ABCDEF");
  const toggle = await screen.findByRole("switch", { name: "공개방 목록에 표시" });
  await act(async () => void fireEvent.click(toggle));
  expect(server.setMatchPublic).toHaveBeenCalledOnce();
  expect(server.setMatchPublic.mock.calls[0][2]).toBe(true);
  expect(toggle.getAttribute("aria-checked")).toBe("true");
});

test("끝난 방을 새로고침하면 노선도가 뜨지 않아도 결과가 나오고, 판은 한 번만 남는다", async () => {
  const over = (): MatchSnapshot => ({
    ...lobby(),
    status: "playing",
    startsAt: Date.now() - 200_000,
    endsAt: Date.now() - 20_000,
    players: lobby().players.map((p) => ({ ...p, score: p.id === "me" ? 2 : 1 })),
    answers: ["시청", "판암"].map((station) => ({ station, player: "me", lines: ["1호선"] })),
  });
  server.syncMatch.mockImplementation(async () => over());
  for (let visit = 0; visit < 2; visit++) {
    await openApp("/room?code=ABCDEF", "ABCDEF");
    expect(await screen.findByText("승리", {}, { timeout: 4_000 })).toBeTruthy();
    cleanup();
  }
  const plays = JSON.parse(localStorage.getItem("sq:plays") ?? "[]") as Play[];
  expect(plays).toHaveLength(1);
  expect(plays[0]).toMatchObject({ mode: "versus", score: 2, total: 22, rank: 1, players: 2 });
  expect(plays[0].missed).toHaveLength(20);
  expect(localStorage.getItem("sq:badges")).toContain("win:versus");
}, 12_000);
