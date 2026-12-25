/**
 * 화면과 주소를 잇는다. React에 의존하지 않음.
 *
 * 방문 기록은 늘 [처음 화면, 지금 화면] 두 칸이다. 처음 화면에서 다른 화면으로 갈 때만 한 칸을
 * 쌓고, 그다음부터는 그 칸을 바꿔 쓴다. 그래서 어디서든 뒤로 가기는 처음 화면으로 간다.
 *
 * 게임 중에는 뒤로 가기를 누르자마자 화면을 바꾸면 안 된다. 브라우저는 뒤로 가기를 막게 해
 * 주지 않으므로, 주소는 바뀌게 두고 화면(current)만 붙들고 있다가 대답에 따라 맞춘다.
 */
const PATHS = ["/", "/setup", "/play", "/multi", "/room", "/records"] as const;
export type Path = (typeof PATHS)[number];

/** 바로 앞 칸이 처음 화면이라는 표시. 기록에 남으므로 새로고침해도 이어진다. */
const HOME_BEHIND = "sqHomeBehind";

let current: Path | null = null;
const listeners = new Set<() => void>();
/** 뒤로 가기를 가로채는 화면들. 마지막에 등록한 쪽이 받는다. */
const guards: (() => void)[] = [];

export const toPath = (pathname: string): Path =>
  PATHS.find((path) => path === pathname) ?? "/";

/** 주소에 적힌 방 코드. 내 기록 화면의 ?code=는 구글 로그인에서 돌아온 것이라 읽지 않는다. */
export const getRoomCode = () =>
  window.location.pathname === "/records"
    ? ""
    : (new URLSearchParams(window.location.search).get("code") ?? "")
        .toUpperCase()
        .replace(/[^A-Z]/g, "")
        .slice(0, 6);

/** 주소가 가리키는 화면. 예전 초대 링크는 `/?code=ABCDEF` 꼴이다. */
const located = (): Path => {
  const path = toPath(window.location.pathname);
  return path === "/" && getRoomCode() ? "/room" : path;
};

const homeBehind = () =>
  Boolean((window.history.state as Record<string, unknown> | null)?.[HOME_BEHIND]);

function show(path: Path) {
  current = path;
  listeners.forEach((listener) => listener());
}

function onPopState() {
  const next = located();
  if (next === getPath()) return;
  const guard = guards.at(-1);
  if (guard) guard();
  else show(next);
}

export const getPath = (): Path => (current ??= located());

export function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("popstate", onPopState);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("popstate", onPopState);
  };
}

export function open(path: Exclude<Path, "/">, query: Record<string, string> = {}) {
  const search = new URLSearchParams(query).toString();
  const url = search ? `${path}?${search}` : path;
  if (homeBehind()) {
    window.history.replaceState({ [HOME_BEHIND]: true }, "", url);
  } else {
    // 링크로 바로 들어온 화면이다. 뒤로 갈 처음 화면을 먼저 깔아 둔다.
    if (located() !== "/") window.history.replaceState(null, "", "/");
    window.history.pushState({ [HOME_BEHIND]: true }, "", url);
  }
  show(path);
}

export function goHome() {
  if (located() !== "/") {
    if (homeBehind()) window.history.back();
    else window.history.replaceState(null, "", "/");
  }
  show("/");
}

/** 뒤로 가기를 화면을 바꾸는 대신 넘겨받는다. 받은 쪽은 goHome이나 stay로 답한다. */
export function guardBack(onBack: () => void) {
  const guard = () => onBack();
  guards.push(guard);
  return () => {
    guards.splice(guards.indexOf(guard), 1);
  };
}

/** 뒤로 가기를 눌렀지만 나가지 않기로 했다. 주소를 지금 화면으로 되돌린다. */
export function stay() {
  if (located() !== getPath()) window.history.forward();
}
