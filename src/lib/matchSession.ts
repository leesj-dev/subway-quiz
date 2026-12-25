import type { RealtimeChannel } from "@supabase/supabase-js";

import {
  answerMatch,
  configureMatch,
  joinMatch,
  kickPlayer,
  leaveMatch,
  MatchError,
  rematch,
  setMatchPublic,
  startMatch,
  syncMatch,
  type AnswerResult,
  type Identity,
  type MatchAnswer,
  type MatchPlayer,
  type MatchSettings,
  type MatchSnapshot,
} from "@/lib/match";
import { countStations, REGIONS } from "@/lib/regions";
import { getSupabase } from "@/lib/supabase";

export type MatchState = {
  /** 아직 한 번도 받지 못했으면 null. */
  match: MatchView | null;
  /** 방이 없어졌다. */
  closed: boolean;
  /** 방장이 나를 내보냈다. closed와 함께 켜진다. */
  kicked: boolean;
  /** 서버와 제대로 이어져 있는지. 끊기면 화면에 알린다. */
  connected: boolean;
  /** 마지막으로 하려던 일이 안 된 까닭. */
  error: string | null;
};

export type MatchView = {
  code: string;
  isHost: boolean;
  isPublic: boolean;
  me: MatchPlayer;
  /** 나를 포함해 들어온 순서대로. */
  players: (MatchPlayer & { isHost: boolean })[];
  settings: MatchSettings;
  status: MatchSnapshot["status"];
  round: number;
  /** 이 기기의 시계로 옮긴 시각. */
  startsAt: number;
  endsAt: number;
  answers: MatchAnswer[];
};

/** 실시간 신호가 살아 있으면 확인만 하면 되고, 막혀 있으면 이걸로 따라잡아야 한다. */
const SYNC_MS = { live: 5_000, alone: 1_500 };
/** 이만큼 소식이 없으면 끊겼다고 알린다. */
const LOST_MS = 9_000;
const SAVE_DELAY_MS = 250;
const RETRY_MS = 1_000;

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** 채널로 주고받는 답안. score는 보낸 사람의 그때 점수. */
type Wired = MatchAnswer & { round: number; score?: number };

/**
 * 방 하나에 들어가 있는 동안의 연결. React를 모른다.
 *
 * 몇 초마다 서버에서 방 전체를 받아 갈아 끼우는 것이 뼈대다(그 자체가 "나 살아 있다"는
 * 신호이기도 하다). 다른 사람이 무언가 하면 실시간 채널로 귀띔이 오는데, 이건 빨리
 * 보이게 하려는 것일 뿐이라 놓치거나 막혀도 다음 확인 때 저절로 맞는다.
 */
export class MatchSession {
  private state: MatchState = {
    match: null,
    closed: false,
    kicked: false,
    connected: true,
    error: null,
  };
  private listeners = new Set<() => void>();

  private snapshot: MatchSnapshot | null = null;
  /** 아직 저장되지 않은 방장의 설정. 서버 응답이 덮어쓰지 못하게 따로 든다. */
  private draft: MatchSettings | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;

  /** 서버 상태에 아직 안 담겼을 수 있는 답안. 받은 순서를 함께 적는다. */
  private fresh: (Wired & { at: number })[] = [];
  /** 대결에서 먼저 화면에 그려 놓고 보내는 중인 내 답안. */
  private outbox: Wired[] = [];
  private flushing: Promise<void> | null = null;

  private ticks = 0;
  private applied = 0;
  private clock = { rtt: Infinity, offset: 0, at: 0 };
  private heardAt = Date.now();

  private channel: RealtimeChannel | null = null;
  private live = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private syncing: Promise<void> | null = null;
  private syncAgain = false;
  private running = false;
  private left = false;

  constructor(
    readonly code: string,
    private readonly me: Identity,
    private readonly name: string,
    first?: MatchSnapshot,
  ) {
    if (first) this.apply(first, ++this.ticks);
  }

  // ── 화면과 잇기 ──────────────────────────────────────────────────────────

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (!this.running) this.start();
    return () => {
      this.listeners.delete(listener);
      // 다시 그리느라 잠깐 떨어졌다 붙는 것까지 끊지는 않는다.
      setTimeout(() => {
        if (this.running && this.listeners.size === 0) this.stop();
      });
    };
  };

  private start() {
    this.running = true;
    this.heardAt = Date.now();
    this.channel = getSupabase()
      .channel(`match:${this.code}`, { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "changed" }, () => void this.sync())
      .on("broadcast", { event: "answer" }, ({ payload }) => this.hear(payload as Wired))
      .subscribe((status) => {
        this.live = status === "SUBSCRIBED";
        // 막 이어졌다. 끊겨 있던 사이의 일을 따라잡고, 내가 왔다고 알린다.
        if (this.live) void this.sync().then(() => this.tell("changed"));
      });
    window.addEventListener("online", this.wake);
    document.addEventListener("visibilitychange", this.wake);
    this.loop();
  }

  private stop() {
    this.running = false;
    this.live = false;
    clearTimeout(this.timer);
    window.removeEventListener("online", this.wake);
    document.removeEventListener("visibilitychange", this.wake);
    if (this.channel) void getSupabase().removeChannel(this.channel);
    this.channel = null;
  }

  /** 휴대폰을 껐다 켜거나 다른 앱에 갔다 오면 바로 따라잡는다. */
  private wake = () => {
    if (document.visibilityState === "visible") void this.sync();
  };

  private loop = () => {
    clearTimeout(this.timer);
    if (!this.running) return;
    void this.sync();
    this.timer = setTimeout(this.loop, this.live ? SYNC_MS.live : SYNC_MS.alone);
  };

  private tell(event: "changed" | "answer", payload: object = {}) {
    if (this.live) void this.channel?.send({ type: "broadcast", event, payload });
  }

  // ── 상태 맞추기 ──────────────────────────────────────────────────────────

  /** 서버에서 방 전체를 다시 받는다. 겹쳐 부르면 하나로 합친다. */
  sync = (): Promise<void> => {
    if (this.syncing) {
      this.syncAgain = true;
      return this.syncing;
    }
    this.syncing = (async () => {
      do {
        this.syncAgain = false;
        await this.syncOnce();
      } while (this.syncAgain && !this.state.closed);
      this.syncing = null;
    })();
    return this.syncing;
  };

  private async syncOnce() {
    if (this.left || this.state.closed) return;
    const tick = ++this.ticks;
    const before = Date.now();
    try {
      let next: MatchSnapshot;
      try {
        next = await syncMatch(this.code, this.me);
      } catch (e) {
        // 오래 끊겨 있어서 명단에서 빠졌다. 다시 들어간다.
        if (!(e instanceof MatchError) || e.code !== "not_in_match") throw e;
        next = await joinMatch(this.code, this.me, this.name);
        this.tell("changed");
      }
      this.setClock(next.now, before);
      this.apply(next, tick);
    } catch (e) {
      if (this.left) return;
      if (e instanceof MatchError && e.code !== "network") {
        this.update({ closed: true, kicked: e.code === "kicked" });
      } else if (Date.now() - this.heardAt > LOST_MS) {
        this.update({ connected: false });
      }
    }
  }

  /** 왕복이 가장 짧았던 응답이 가장 정확하다. 오래된 값은 버리고 다시 잰다. */
  private setClock(serverNow: number, before: number) {
    const now = Date.now();
    const rtt = now - before;
    if (rtt > this.clock.rtt && now - this.clock.at < 60_000) return;
    this.clock = { rtt, offset: serverNow - (before + rtt / 2), at: now };
  }

  private apply(next: MatchSnapshot, tick: number) {
    // 서버는 방을 잠그고 차례대로 답한다. 늦게 도착한 옛 응답은 버린다.
    if (next.now < this.applied) return;
    this.applied = next.now;
    this.heardAt = Date.now();
    if (this.clock.at === 0) this.clock = { rtt: Infinity, offset: next.now - Date.now(), at: 1 };

    const known = new Set(next.answers.map((a) => `${a.player} ${a.station}`));
    this.fresh = this.fresh.filter(
      (a) => a.round === next.round && a.at > tick && !known.has(`${a.player} ${a.station}`),
    );
    // 바뀐 게 없으면 같은 객체를 그대로 써서 노선도까지 다시 계산되지 않게 한다.
    const old = this.snapshot?.settings;
    const same = old && JSON.stringify(old) === JSON.stringify(next.settings);
    this.snapshot = same ? { ...next, settings: old } : next;
    this.publish({ connected: true });
  }

  private publish(extra: Partial<MatchState> = {}) {
    const s = this.snapshot;
    const me = s?.players.find((p) => p.id === this.me.id);
    if (!s || !me) return this.update(extra);

    const pending = this.outbox.filter((a) => a.round === s.round);
    const answers = [...s.answers, ...this.fresh, ...pending].filter(
      (a, i, all) =>
        all.findIndex((b) => b.station === a.station && b.player === a.player) === i,
    );
    const territory = s.settings.mode === "territory";
    const scoreOf = (p: MatchPlayer) =>
      territory || p.id === this.me.id
        ? answers.filter((a) => a.player === p.id).length
        : p.score;
    const isHost = s.hostId === this.me.id;
    if (!isHost) this.draft = null;

    this.update({
      ...extra,
      match: {
        code: s.code,
        isHost,
        isPublic: s.isPublic,
        me: { ...me, score: scoreOf(me) },
        players: s.players.map((p) => ({
          ...p,
          score: scoreOf(p),
          isHost: p.id === s.hostId,
        })),
        settings: this.draft ?? s.settings,
        status: s.status,
        round: s.round,
        startsAt: (s.startsAt ?? 0) - this.clock.offset,
        endsAt: (s.endsAt ?? 0) - this.clock.offset,
        answers,
      },
    });
  }

  private update(patch: Partial<MatchState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  /** 결과를 바로 알아야 하는 일. 안 되면 까닭을 화면에 남긴다. */
  private async act(run: () => Promise<MatchSnapshot>): Promise<boolean> {
    const tick = ++this.ticks;
    try {
      this.apply(await run(), tick);
      this.update({ error: null });
      this.tell("changed");
      return true;
    } catch (e) {
      this.update({ error: e instanceof MatchError ? e.message : String(e) });
      void this.sync();
      return false;
    }
  }

  // ── 방장이 하는 일 ───────────────────────────────────────────────────────

  /** 화면에는 바로 반영하고, 잠깐 모았다가 한 번에 저장한다. */
  configure = (next: MatchSettings) => {
    this.draft = next;
    this.publish();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      await this.act(() => configureMatch(this.code, this.me, next));
      if (this.draft === next) {
        this.draft = null;
        this.publish();
      }
    }, SAVE_DELAY_MS);
  };

  begin = async () => {
    const settings = this.state.match?.settings;
    if (!settings) return;
    clearTimeout(this.saveTimer);
    const total = countStations(REGIONS[settings.region], settings.lines);
    if (await this.act(() => startMatch(this.code, this.me, settings, total))) {
      this.draft = null;
      this.publish();
    }
  };

  setPublic = (next: boolean) => this.act(() => setMatchPublic(this.code, this.me, next));

  kick = (player: string) => this.act(() => kickPlayer(this.code, this.me, player));

  again = () => this.act(() => rematch(this.code, this.me));

  // ── 답안 ─────────────────────────────────────────────────────────────────

  /**
   * 대결은 남과 겹칠 일이 없으니 바로 맞은 것으로 치고 뒤에서 보낸다.
   * 땅따먹기는 누가 먼저인지 서버만 알기 때문에 답을 기다린다.
   */
  answer = async (station: string, lines: string[]): Promise<AnswerResult | "failed"> => {
    const match = this.state.match;
    if (!match) return "failed";
    const mine: Wired = { station, lines, player: this.me.id, round: match.round };

    if (match.settings.mode === "versus") {
      this.outbox.push(mine);
      this.publish();
      void this.flush();
      return "won";
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.send(mine);
      } catch {
        await wait(RETRY_MS / 2);
      }
    }
    return "failed";
  };

  private async send(mine: Wired): Promise<AnswerResult> {
    const reply = await answerMatch(this.code, this.me, mine.round, mine.station, mine.lines);
    if (reply.result === "won") {
      this.fresh.push({ ...mine, at: ++this.ticks });
      this.tell("answer", { ...mine, score: reply.score ?? undefined });
      // 이 답으로 판이 다 찼다. 끝난 시각을 모두가 다시 받아 간다.
      if (reply.endsAt !== null && this.snapshot && reply.endsAt !== this.snapshot.endsAt) {
        this.snapshot = { ...this.snapshot, endsAt: reply.endsAt };
        this.tell("changed");
      }
      this.publish();
    } else {
      void this.sync();
    }
    return reply.result;
  }

  private flush(): Promise<void> {
    this.flushing ??= (async () => {
      // 보낼 게 없어도 한 박자 쉰다. 바로 끝나 버리면 아래에서 비운 것을 이 대입이 되살린다.
      await Promise.resolve();
      while (this.outbox.length > 0 && !this.left && !this.state.closed) {
        try {
          await this.send(this.outbox[0]);
          this.outbox.shift();
          this.publish();
        } catch {
          await wait(RETRY_MS);
        }
      }
      this.flushing = null;
    })();
    return this.flushing;
  }

  private hear(answer: Wired) {
    const s = this.snapshot;
    if (!s || answer.round !== s.round || answer.player === this.me.id) return;
    if (s.settings.mode === "territory") {
      this.fresh.push({ ...answer, at: ++this.ticks });
    } else {
      // 대결에서는 무엇을 맞혔는지가 아니라 몇 개인지만 본다.
      this.snapshot = {
        ...s,
        players: s.players.map((p) =>
          p.id === answer.player
            ? { ...p, score: Math.max(p.score, answer.score ?? 0) }
            : p,
        ),
      };
    }
    this.publish();
  }

  /** 판이 끝났다. 막판에 보낸 답안까지 모두 모인 결과를 받아 온다. */
  settle = async () => {
    const wrapUp = async () => {
      await this.flush();
      await wait(1_100);
      await this.sync();
    };
    await Promise.race([wrapUp(), wait(5_000)]);
  };

  leave = () => {
    this.left = true;
    clearTimeout(this.saveTimer);
    // 화면이 먼저 떠나도 남은 사람들에게 알릴 때까지는 채널을 열어 둔다.
    const { channel, live } = this;
    this.channel = null;
    void leaveMatch(this.code, this.me)
      .then(() =>
        live ? channel?.send({ type: "broadcast", event: "changed", payload: {} }) : null,
      )
      // 나가는 길이라 실패해도 되돌릴 게 없다. 조금 뒤 서버가 끊긴 사람으로 치운다.
      .catch(() => {})
      .finally(() => {
        if (channel) void getSupabase().removeChannel(channel);
      });
  };
}
