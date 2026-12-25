import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Navigation = typeof import("./navigation");
let nav: Navigation;
let unsubscribe = () => {};

/** 주어진 주소로 처음 열린 탭. 모듈이 들고 있는 상태까지 새로 만든다. */
async function openTab(url: string) {
  unsubscribe();
  // 앞 테스트의 기록 위에 새 칸을 쌓는다. 그 뒤로는 지금 테스트의 기록만 오간다.
  window.history.pushState(null, "", url);
  vi.resetModules();
  nav = await import("./navigation");
  unsubscribe = nav.subscribe(() => {});
}

const url = () => window.location.pathname + window.location.search;

function moved(go: () => void) {
  const done = new Promise((resolve) =>
    window.addEventListener("popstate", resolve, { once: true }),
  );
  go();
  return done;
}
const pressBack = () => moved(() => window.history.back());

beforeEach(() => openTab("/"));
afterEach(() => unsubscribe());

test("어느 화면에서든 뒤로 가면 처음 화면이다", async () => {
  nav.open("/setup", { region: "busan" });
  expect(url()).toBe("/setup?region=busan");
  nav.open("/play", { region: "busan" });
  expect(nav.getPath()).toBe("/play");

  await pressBack();
  expect(nav.getPath()).toBe("/");
  expect(url()).toBe("/");
});

test("화면을 옮겨도 방문 기록은 한 칸만 는다", () => {
  const before = window.history.length;
  nav.open("/setup");
  nav.open("/play");
  nav.open("/setup");
  expect(window.history.length).toBe(before + 1);
});

test("링크로 바로 들어와도 게임에서 뒤로 가면 사이트 밖이 아니라 처음 화면이다", async () => {
  await openTab("/room?code=ABCDEF");
  nav.open("/room", { code: "ABCDEF" });
  await pressBack();
  expect(url()).toBe("/");
  expect(nav.getPath()).toBe("/");
});

test("게임 중에 뒤로 가면 화면은 그대로 두고 먼저 묻는다", async () => {
  nav.open("/play");
  const ask = vi.fn();
  nav.guardBack(ask);

  await pressBack();
  expect(ask).toHaveBeenCalledOnce();
  expect(nav.getPath()).toBe("/play");

  // 계속하기: 주소가 돌아오고, 다시 묻지 않는다.
  await moved(nav.stay);
  expect(url()).toBe("/play");
  expect(ask).toHaveBeenCalledOnce();

  // 다시 뒤로 가서 나가기: 기록을 더 건드리지 않고 화면만 바뀐다.
  await pressBack();
  expect(ask).toHaveBeenCalledTimes(2);
  nav.goHome();
  expect(nav.getPath()).toBe("/");
  expect(url()).toBe("/");
});

test("나가기 버튼으로 나갈 때는 다시 묻지 않는다", async () => {
  nav.open("/play");
  const ask = vi.fn();
  nav.guardBack(ask);
  await moved(nav.goHome);
  expect(ask).not.toHaveBeenCalled();
  expect(url()).toBe("/");
});

test("뒤로 가기는 마지막에 등록한 화면이 받고, 사라진 화면은 받지 않는다", async () => {
  nav.open("/room", { code: "ABCDEF" });
  const [lobby, game] = [vi.fn(), vi.fn()];
  nav.guardBack(lobby);
  const gone = nav.guardBack(game);
  await pressBack();
  await moved(nav.stay);
  gone();
  await pressBack();
  expect(game).toHaveBeenCalledOnce();
  expect(lobby).toHaveBeenCalledOnce();
});

test("방 주소의 코드는 다듬고, 다른 화면의 ?code=는 읽지 않는다", async () => {
  await openTab("/room?code=abc-def9");
  expect(nav.getRoomCode()).toBe("ABCDEF");
  await openTab("/records?code=abcdef");
  expect(nav.getRoomCode()).toBe("");
});

test("모르는 주소는 처음 화면이다", () => {
  expect(nav.toPath("/nowhere")).toBe("/");
});
