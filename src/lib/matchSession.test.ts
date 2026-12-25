import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { defaultSettings } from "./game";
import type { MatchSnapshot } from "./match";
import { MatchSession } from "./matchSession";

/*
  서버(DB 함수)와 실시간 채널만 가짜로 두고 나머지는 그대로 돌린다.
  규칙과 판정은 서버에 있으므로 여기서 보는 것은 "연결이 나빠도 화면이 맞는가"다.
*/
const server = vi.hoisted(() => ({
  joinMatch: vi.fn(),
  syncMatch: vi.fn(),
  answerMatch: vi.fn(),
  configureMatch: vi.fn(),
  startMatch: vi.fn(),
  leaveMatch: vi.fn(),
  rematch: vi.fn(),
}));
vi.mock("./match", async (original) => ({ ...(await original<object>()), ...server }));

const wire = vi.hoisted(() => ({
  handlers: {} as Record<string, (message: { payload: unknown }) => void>,
  status: (() => {}) as (status: string) => void,
  sent: [] as { event: string; payload: unknown }[],
  removed: 0,
}));
vi.mock("./supabase", () => {
  const channel = {
    on(_: string, { event }: { event: string }, handler: (m: { payload: unknown }) => void) {
      wire.handlers[event] = handler;
      return channel;
    },
    subscribe(status: (status: string) => void) {
      wire.status = status;
      return channel;
    },
    send: async (message: { event: string; payload: unknown }) => void wire.sent.push(message),
  };
  return {
    isMultiplayerConfigured: true,
    getSupabase: () => ({
      channel: () => channel,
      removeChannel: async () => void (wire.removed += 1),
    }),
  };
});

const { MatchError } = await import("./match");

const ME = { id: "me", secret: "s" };
const START = 1_000_000;

const player = (id: string, over = {}) => ({
  id,
  name: id,
  color: "#000",
  score: 0,
  online: true,
  left: false,
  ...over,
});

const snap = (over: Partial<MatchSnapshot> = {}, mode: "territory" | "versus" = "versus") =>
  ({
    now: Date.now(),
    code: "ABCDEF",
    hostId: "me",
    isPublic: false,
    settings: { ...defaultSettings("daejeon"), mode },
    status: "playing",
    round: 1,
    startsAt: START,
    endsAt: START + 60_000,
    players: [player("me"), player("you")],
    answers: [],
    ...over,
  }) satisfies MatchSnapshot;

const answer = (station: string, who = "me") => ({ station, player: who, lines: ["1호선"] });
const stations = (s: MatchSession) => s.getState().match?.answers.map((a) => a.station);
const score = (s: MatchSession, id: string) =>
  s.getState().match?.players.find((p) => p.id === id)?.score;
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let stop = () => {};
function enter(first: MatchSnapshot) {
  const session = new MatchSession("ABCDEF", ME, "나", first);
  stop = session.subscribe(() => {});
  return session;
}

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  for (const fn of Object.values(server)) fn.mockReset();
  wire.sent = [];
  wire.removed = 0;
  server.syncMatch.mockImplementation(async () => snap());
  server.leaveMatch.mockResolvedValue(null);
});
afterEach(async () => {
  stop();
  await pass(10_000);
  vi.useRealTimers();
});

test("대결: 답은 바로 화면에 뜨고, 서버가 잠깐 안 되면 다시 보낸다", async () => {
  const session = enter(snap());
  await pass(0);
  server.answerMatch
    .mockRejectedValueOnce(new MatchError("network"))
    .mockResolvedValue({ result: "won", score: 1, endsAt: null });

  expect(await session.answer("시청", ["1호선"])).toBe("won");
  expect(stations(session)).toEqual(["시청"]);
  expect(score(session, "me")).toBe(1);

  await pass(1_200);
  expect(server.answerMatch).toHaveBeenCalledTimes(2);
  // 서버의 다음 응답에 아직 안 담겼더라도 사라지거나 두 번 세지 않는다.
  expect(stations(session)).toEqual(["시청"]);
});

test("대결: 여러 답을 연달아 내도 낸 순서대로 하나씩 보낸다", async () => {
  const session = enter(snap());
  await pass(0);
  server.answerMatch.mockResolvedValue({ result: "won", score: 1, endsAt: null });
  void session.answer("시청", ["1호선"]);
  void session.answer("탄방", ["1호선"]);
  void session.answer("용문", ["1호선"]);
  await pass(10);
  expect(server.answerMatch.mock.calls.map((call) => call[3])).toEqual(["시청", "탄방", "용문"]);
});

test("땅따먹기: 서버가 남의 것이라고 하면 내 점수가 되지 않는다", async () => {
  const taken = snap({ answers: [answer("시청", "you")] }, "territory");
  server.syncMatch.mockImplementation(async () => ({ ...taken, now: Date.now() }));
  const session = enter(snap({}, "territory"));
  server.answerMatch.mockResolvedValue({ result: "taken", score: null, endsAt: null });

  expect(await session.answer("시청", ["1호선"])).toBe("taken");
  await pass(10);
  expect(score(session, "me")).toBe(0);
  expect(score(session, "you")).toBe(1);
});

test("땅따먹기: 세 번 안에 못 보내면 실패로 알린다", async () => {
  const session = enter(snap({}, "territory"));
  server.answerMatch.mockRejectedValue(new MatchError("network"));
  const result = session.answer("시청", ["1호선"]);
  await pass(5_000);
  expect(await result).toBe("failed");
  expect(server.answerMatch).toHaveBeenCalledTimes(3);
  expect(stations(session)).toEqual([]);
});

test("실시간으로 들은 남의 답은 바로 보이고, 지난 판의 답은 무시한다", async () => {
  server.syncMatch.mockImplementation(async () => snap({}, "territory"));
  const session = enter(snap({}, "territory"));
  await pass(0);
  wire.handlers.answer({ payload: { ...answer("시청", "you"), round: 1 } });
  wire.handlers.answer({ payload: { ...answer("탄방", "you"), round: 0 } });
  expect(stations(session)).toEqual(["시청"]);
  expect(score(session, "you")).toBe(1);
});

test("늦게 도착한 옛 응답이 새 상태를 덮지 않는다", async () => {
  server.syncMatch.mockResolvedValue(snap({ now: START + 50, answers: [] }));
  const session = enter(snap({ now: START + 100, answers: [answer("시청")] }));
  await pass(0);
  expect(stations(session)).toEqual(["시청"]);
});

test("서버와 시계가 달라도 시작 시각은 이 기기의 시계로 옮긴다", async () => {
  // 서버가 이 기기보다 5초 빠르다.
  const ahead = () => snap({ now: Date.now() + 5_000, startsAt: START + 8_000 });
  server.syncMatch.mockImplementation(async () => ahead());
  const session = enter(ahead());
  await pass(0);
  expect(session.getState().match?.startsAt).toBe(START + 3_000);
});

test("소식이 끊기면 알리고, 이어지면 거둔다", async () => {
  const session = enter(snap());
  await pass(0);
  server.syncMatch.mockRejectedValue(new MatchError("network"));
  await pass(5_000);
  expect(session.getState().connected).toBe(true);
  await pass(6_000);
  expect(session.getState().connected).toBe(false);

  server.syncMatch.mockImplementation(async () => snap());
  await pass(2_000);
  expect(session.getState().connected).toBe(true);
});

test("오래 끊겨 명단에서 빠졌으면 다시 들어가고, 방이 없어졌으면 닫는다", async () => {
  const session = enter(snap());
  await pass(0);
  server.syncMatch.mockRejectedValueOnce(new MatchError("not_in_match"));
  server.joinMatch.mockImplementation(async () => snap());
  await session.sync();
  expect(server.joinMatch).toHaveBeenCalledOnce();
  expect(session.getState().closed).toBe(false);

  server.syncMatch.mockRejectedValue(new MatchError("match_gone"));
  await session.sync();
  expect(session.getState().closed).toBe(true);
});

test("방장이 설정을 잇달아 바꾸면 화면은 바로, 저장은 마지막 것만 한 번 한다", async () => {
  server.syncMatch.mockImplementation(async () => snap({ status: "lobby" }));
  const session = enter(snap({ status: "lobby" }));
  await pass(0);
  const base = session.getState().match!.settings;
  server.configureMatch.mockImplementation(async (_c, _m, settings) =>
    snap({ status: "lobby", settings }),
  );
  session.configure({ ...base, minutes: 4 });
  session.configure({ ...base, minutes: 5 });
  expect(session.getState().match?.settings.minutes).toBe(5);
  await pass(400);
  expect(server.configureMatch).toHaveBeenCalledOnce();
  expect(server.configureMatch.mock.calls[0][2].minutes).toBe(5);
  expect(session.getState().match?.settings.minutes).toBe(5);
});

test("화면을 떠나면 더 묻지 않고 채널을 닫는다", async () => {
  enter(snap());
  await pass(0);
  stop();
  await pass(10);
  const asked = server.syncMatch.mock.calls.length;
  await pass(30_000);
  expect(server.syncMatch.mock.calls.length).toBe(asked);
  expect(wire.removed).toBe(1);
});

test("방장이 내보내면 다시 들어가지 못하고, 내보내졌다고 알린다", async () => {
  const session = enter(snap({ status: "lobby", hostId: "you" }));
  await pass(0);
  server.syncMatch.mockRejectedValue(new MatchError("not_in_match"));
  server.joinMatch.mockRejectedValue(new MatchError("kicked"));
  await session.sync();
  expect(session.getState()).toMatchObject({ closed: true, kicked: true });
});
