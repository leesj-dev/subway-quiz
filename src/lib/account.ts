import type { Session } from "@supabase/supabase-js";

import { open } from "@/lib/navigation";
import { clearPlays, mergePlays, unsentPlays, type PlayRecord } from "@/lib/plays";
import { clearProgress, mergeProgress, readProgress, type Progress } from "@/lib/progress";
import { ACCOUNT_KEY, getAccountClient, isMultiplayerConfigured } from "@/lib/supabase";

/**
 * 구글 로그인과 기록 동기화. React에 의존하지 않음.
 *
 * 로그인은 선택이다. 기록은 늘 브라우저에 먼저 쌓이고, 로그인한 사람만 서버와 합친다.
 * 그래서 서버가 안 되더라도 게임과 기록에는 지장이 없다.
 */
export type AccountState = {
  /** unknown: 저장된 로그인을 확인하는 중. */
  status: "unknown" | "out" | "in";
  email: string | null;
  /** 구글 프로필 사진의 주소. */
  picture: string | null;
  userId: string | null;
  /** 서버에 구글 로그인이 켜져 있는지. 꺼져 있으면 버튼을 띄우지 않는다. */
  available: boolean;
  error: string | null;
  /** 서버의 기록이 합쳐질 때마다 바뀐다. 화면이 저장소를 다시 읽을 때를 안다. */
  synced: number;
};

let state: AccountState = {
  status: "out",
  email: null,
  picture: null,
  userId: null,
  available: false,
  error: null,
  synced: 0,
};
const listeners = new Set<() => void>();

export const getAccount = () => state;
export function subscribeAccount(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function update(patch: Partial<AccountState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/** 사진 주소는 구글이 준 값이라 형식을 믿지 않고 확인한다. */
function pictureOf(session: Session | null) {
  const url: unknown = session?.user.user_metadata?.avatar_url;
  return typeof url === "string" && url.startsWith("https://") ? url : null;
}

const show = (session: Session | null) =>
  update({
    status: session ? "in" : "out",
    email: session?.user.email ?? null,
    picture: pictureOf(session),
    userId: session?.user.id ?? null,
  });

/** 구글 로그인을 마치고 돌아오는 주소. */
const RETURN_PATH = "/records";

let started = false;

/** 앱을 켤 때 한 번. 로그인한 적이 없으면 아무 요청도 보내지 않는다. */
export async function startAccount() {
  if (started || !isMultiplayerConfigured) return;
  started = true;

  // 방 초대 링크도 ?code=를 쓰므로, 돌아오는 주소에서만 로그인 코드로 읽는다.
  const back = window.location.pathname === RETURN_PATH;
  const query = new URLSearchParams(back ? window.location.search : "");
  const code = query.get("code");
  const refused = query.get("error");
  if (code || refused) open(RETURN_PATH);
  // 구글 화면에서 취소하고 돌아온 것은 오류가 아니다.
  if (refused && refused !== "access_denied") update({ error: "로그인하지 못했습니다." });
  if (!code && !window.localStorage.getItem(ACCOUNT_KEY)) return;

  update({ status: "unknown" });
  try {
    const { auth } = getAccountClient();
    auth.onAuthStateChange((_event, session) => show(session));
    if (code) {
      const { error } = await auth.exchangeCodeForSession(code);
      if (error) throw error;
    }
    const { data } = await auth.getSession();
    show(data.session);
    await syncAccount();
  } catch {
    update({ status: "out", userId: null, error: code ? "로그인하지 못했습니다." : null });
  }
}

/** 서버에 구글 로그인이 켜져 있는지 본다. 로그인 버튼이 있는 화면에서만 부른다. */
export async function checkAvailable() {
  if (!isMultiplayerConfigured || state.available) return;
  try {
    const url = import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
    const apikey = import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey } });
    const settings = (await response.json()) as { external?: { google?: boolean } };
    if (settings.external?.google) update({ available: true });
  } catch {
    /* 서버에 닿지 않으면 로그인도 할 수 없다. 버튼 없이 둔다. */
  }
}

export async function signIn() {
  update({ error: null });
  const { error } = await getAccountClient().auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: window.location.origin + RETURN_PATH,
      queryParams: { prompt: "select_account" },
    },
  });
  if (error) update({ error: "로그인하지 못했습니다." });
}

/** 서버의 판 기록을 어디까지 받았는지. 계정이 바뀌면 처음부터 다시 받는다. */
const CURSOR_KEY = "sq:cursor";
function readCursor(user: string): number {
  const [owner, cursor] = (window.localStorage.getItem(CURSOR_KEY) ?? "").split("|");
  return owner === user ? Number(cursor) || 0 : 0;
}

/** 한 번에 올리는 판의 수. 서버는 500판까지 받는다. */
const BATCH = 200;

/**
 * 이 브라우저의 기록과 서버의 기록을 합친다. 됐는지를 돌려준다.
 * 최고기록과 배지는 통째로, 판 기록은 아직 주고받지 않은 것만 나눠서 보낸다.
 */
export async function syncAccount(): Promise<boolean> {
  const user = state.userId;
  if (state.status !== "in" || !user) return false;
  try {
    for (;;) {
      const { scores, badges } = readProgress();
      const sent = unsentPlays(user, BATCH);
      const { data, error } = await getAccountClient().rpc("progress_sync", {
        p_scores: scores,
        p_badges: badges,
        p_plays: sent,
        p_since: readCursor(user),
      });
      if (error || state.userId !== user) return false;
      const reply = data as Progress & { plays: PlayRecord[]; cursor: number; more: boolean };
      mergeProgress(reply);
      mergePlays(user, sent, reply.plays);
      window.localStorage.setItem(CURSOR_KEY, `${user}|${reply.cursor}`);
      if (!reply.more && sent.length < BATCH) break;
    }
    update({ synced: state.synced + 1 });
    return true;
  } catch {
    return false;
  }
}

/**
 * 로그아웃하면 이 기기의 기록을 지운다. 남겨 두면 다음에 로그인한 사람의 기록에 섞인다.
 * 그래서 서버에 다 올린 것을 확인한 다음에만 로그아웃한다.
 */
export async function signOut() {
  update({ error: null });
  if (!(await syncAccount())) {
    update({ error: "기록을 저장하지 못해 로그아웃하지 않았습니다. 잠시 후 다시 시도하세요." });
    return;
  }
  await getAccountClient().auth.signOut({ scope: "local" });
  clearProgress();
  clearPlays();
  window.localStorage.removeItem(CURSOR_KEY);
  update({ status: "out", email: null, picture: null, userId: null, synced: state.synced + 1 });
}

/** 계정과 서버의 기록을 지운다. 이 기기의 기록은 로그인하기 전처럼 남는다. */
export async function deleteAccount() {
  update({ error: null });
  const { error } = await getAccountClient().rpc("account_delete");
  if (error) {
    update({ error: "계정을 삭제하지 못했습니다. 잠시 후 다시 시도하세요." });
    return;
  }
  await getAccountClient().auth.signOut({ scope: "local" });
  update({ status: "out", email: null, picture: null, userId: null });
}

/**
 * 앱 안에 든 브라우저인지. 구글은 이런 곳에서 로그인을 막는다.
 * 카카오톡은 바깥 브라우저로 여는 주소가 따로 있다.
 */
export function embeddedBrowser(agent = navigator.userAgent): "kakao" | "other" | null {
  if (/KAKAOTALK/i.test(agent)) return "kakao";
  return /Instagram|FBAN|FBAV|Line\/|NAVER\(inapp|DaumApps|; wv\)/i.test(agent) ? "other" : null;
}

export const openOutside = () => {
  const url = encodeURIComponent(window.location.origin + RETURN_PATH);
  window.location.href = `kakaotalk://web/openExternal?url=${url}`;
};
