import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
const key = import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * 멀티플레이는 Supabase가 있어야 돌아간다. 없으면 싱글플레이만 열어 두고
 * 멀티 버튼을 잠근다 — 환경변수 없이도 앱 자체는 뜨게 하는 게 목적.
 */
export const isMultiplayerConfigured = Boolean(url && key);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!url || !key) {
    throw new Error(
      "멀티플레이를 쓰려면 NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY 가 필요합니다.",
    );
  }
  client ??= createClient(url, key, {
    auth: { persistSession: false },
    realtime: { params: { eventsPerSecond: 20 } },
  });
  return client;
}

/** 로그인한 상태를 저장하는 이름. */
export const ACCOUNT_KEY = "sq:auth";

let accountClient: SupabaseClient | null = null;

/**
 * 로그인용은 따로 둔다. 멀티플레이는 누구인지 알 필요가 없고,
 * 로그인을 갱신하다 막혀도 하던 판에 지장이 없어야 한다.
 */
export function getAccountClient(): SupabaseClient {
  if (!url || !key) throw new Error("로그인하려면 Supabase 설정이 필요합니다.");
  accountClient ??= createClient(url, key, {
    // 돌아온 주소는 account.ts가 직접 읽는다. 알아서 읽게 두면 방 초대 링크의 ?code=까지 집어 간다.
    auth: { storageKey: ACCOUNT_KEY, flowType: "pkce", detectSessionInUrl: false },
  });
  return accountClient;
}
