import { beforeEach, expect, test, vi } from "vitest";

/* 구글과 서버만 가짜로 두고, 돌아온 주소를 읽는 것과 기록을 합치고 지우는 순서를 본다. */
const client = vi.hoisted(() => ({
  rpc: vi.fn(),
  auth: {
    onAuthStateChange: vi.fn(),
    exchangeCodeForSession: vi.fn(),
    getSession: vi.fn(),
    signOut: vi.fn(),
  },
}));
const getAccountClient = vi.hoisted(() => vi.fn());
vi.mock("./supabase", () => ({
  isMultiplayerConfigured: true,
  ACCOUNT_KEY: "sq:auth",
  getAccountClient,
}));

const session = { user: { id: "u1", email: "me@example.com" } };
const SCORE = "sq:hs:busan:1:5";

async function start(url: string) {
  window.history.replaceState(null, "", url);
  vi.resetModules();
  const account = await import("./account");
  await account.startAccount();
  return account;
}

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  getAccountClient.mockReturnValue(client);
  client.auth.exchangeCodeForSession.mockResolvedValue({ error: null });
  client.auth.getSession.mockResolvedValue({ data: { session } });
  client.auth.signOut.mockResolvedValue({ error: null });
  client.rpc.mockResolvedValue({
    data: { scores: { "busan:1:5": 9 }, badges: {}, plays: [], cursor: 0, more: false },
    error: null,
  });
});

test("방 초대 링크의 ?code=는 로그인으로 읽지 않고, 로그인한 적이 없으면 서버를 부르지 않는다", async () => {
  await start("/room?code=ABCDEF");
  expect(getAccountClient).not.toHaveBeenCalled();
  expect(window.location.search).toBe("?code=ABCDEF");
});

test("구글에서 돌아오면 로그인하고 기록을 합친 뒤 주소에서 코드를 지운다", async () => {
  const account = await start("/records?code=1f2e-abc");
  expect(client.auth.exchangeCodeForSession).toHaveBeenCalledWith("1f2e-abc");
  expect(account.getAccount()).toMatchObject({ status: "in", email: "me@example.com" });
  expect(localStorage.getItem(SCORE)).toBe("9");
  expect(window.location.pathname + window.location.search).toBe("/records");
});

test("구글 화면에서 취소한 것은 오류로 알리지 않는다", async () => {
  const account = await start("/records?error=access_denied");
  expect(account.getAccount()).toMatchObject({ status: "out", error: null });
});

test("로그아웃은 기록을 서버에 올린 다음에만 하고, 이 기기의 기록을 지운다", async () => {
  localStorage.setItem("sq:auth", "{}");
  const account = await start("/");
  client.rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
  await account.signOut();
  expect(account.getAccount().status).toBe("in");
  expect(localStorage.getItem(SCORE)).toBe("9");

  await account.signOut();
  expect(client.auth.signOut).toHaveBeenCalledOnce();
  expect(account.getAccount().status).toBe("out");
  expect(localStorage.getItem(SCORE)).toBeNull();
  expect(localStorage.getItem("sq:plays")).toBeNull();
});

const play = (id: string, at: number) => ({
  id,
  at,
  mode: "recall" as const,
  region: "daejeon" as const,
  lines: ["1호선"],
  minutes: 3,
  seconds: 60,
  score: 5,
  total: 22,
  before: 0,
  missed: ["판암"],
});

test("판 기록은 새로 한 것만 올리고, 받던 데부터 이어 받는다", async () => {
  localStorage.setItem("sq:auth", "{}");
  localStorage.setItem("sq:plays", JSON.stringify([play("mine", 2)]));
  const reply = { scores: {}, badges: {}, more: false };
  client.rpc.mockResolvedValueOnce({
    data: { ...reply, plays: [play("other", 1)], cursor: 7, more: true },
    error: null,
  });
  client.rpc.mockResolvedValue({ data: { ...reply, plays: [], cursor: 9 }, error: null });
  const account = await start("/");
  const sent = () => client.rpc.mock.calls.map(([, args]) => [args.p_plays.length, args.p_since]);
  expect(sent()).toEqual([
    [1, 0],
    [0, 7],
  ]);
  const { readPlays } = await import("./plays");
  expect(readPlays().map(({ id }) => id)).toEqual(["other", "mine"]);

  await account.syncAccount();
  expect(sent().at(-1)).toEqual([0, 9]);

  // 다른 계정으로 바뀌면 처음부터 주고받는다.
  client.auth.getSession.mockResolvedValue({ data: { session: { user: { id: "u2" } } } });
  client.rpc.mockClear();
  await start("/");
  expect(sent()).toEqual([[2, 0]]);
});

test("계정을 삭제해도 이 기기의 기록은 남는다", async () => {
  localStorage.setItem("sq:auth", "{}");
  const account = await start("/");
  await account.deleteAccount();
  expect(client.rpc).toHaveBeenLastCalledWith("account_delete");
  expect(account.getAccount().status).toBe("out");
  expect(localStorage.getItem(SCORE)).toBe("9");
});

test("앱 안의 브라우저를 알아본다", async () => {
  const { embeddedBrowser } = await start("/");
  expect(embeddedBrowser("Mozilla/5.0 (iPhone) KAKAOTALK 10.8")).toBe("kakao");
  expect(embeddedBrowser("Mozilla/5.0 (Linux; Android 15; wv) Chrome/140")).toBe("other");
  expect(embeddedBrowser("Mozilla/5.0 (iPhone) Version/19.0 Mobile Safari/604.1")).toBeNull();
});
