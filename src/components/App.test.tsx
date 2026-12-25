import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { defaultSettings } from "@/lib/game";
import type { MatchSnapshot } from "@/lib/match";

/* 주소와 저장해 둔 방으로 앱을 열었을 때 맞는 화면이 나오는지 본다. 서버만 가짜다. */
const server = vi.hoisted(() => ({ syncMatch: vi.fn(), leaveMatch: vi.fn() }));
vi.mock("@/lib/match", async (original) => ({ ...(await original<object>()), ...server }));
// jsdom에는 캔버스가 없다.
vi.mock("@/components/HomeScene", () => ({ HomeScene: () => null }));
vi.mock("@/lib/supabase", () => {
  const channel = { on: () => channel, subscribe: () => channel, send: async () => {} };
  return {
    isMultiplayerConfigured: true,
    getSupabase: () => ({ channel: () => channel, removeChannel: async () => {} }),
  };
});

const lobby = (): MatchSnapshot => ({
  now: Date.now(),
  code: "ABCDEF",
  hostId: "me",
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
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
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
  await openApp("/?code=abcdef");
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
