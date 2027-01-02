import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Trash2 } from "lucide-react";

import { AccountBar, DeleteAccount } from "@/components/AccountSection";
import { BadgeIcon } from "@/components/BadgeIcon";
import { BadgeList } from "@/components/BadgeList";
import { Crumbs } from "@/components/Crumbs";
import { LineSymbol } from "@/components/LineSymbol";
import { ScoreChart } from "@/components/ScoreChart";
import { Confirm } from "@/components/ui/confirm";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { getAccount, subscribeAccount, syncAccount } from "@/lib/account";
import { BADGE_COUNT, badgeOf } from "@/lib/badges";
import { MULTI_MODE_INFO, SOLO_MODE_INFO } from "@/lib/game";
import {
  linesLabel,
  oftenMissed,
  outcome,
  readPlays,
  removePlay,
  summarize,
  tracksOf,
  type Play,
  type Track,
} from "@/lib/plays";
import { readProgress } from "@/lib/progress";
import { countStations, REGION_IDS, REGIONS, stationName, type RegionId } from "@/lib/regions";
import { cn } from "@/lib/utils";

const MODES = { ...SOLO_MODE_INFO, ...MULTI_MODE_INFO };
const OUTCOMES = { win: "승리", draw: "무승부", loss: "패배" };

/** 지금까지의 기록과 계정. 로그인하지 않아도 이 브라우저의 기록으로 모두 보인다. */
export function RecordsScreen({ onBack }: { onBack: () => void }) {
  // 동기화되면 synced가, 여기서 판을 지우면 removed가 바뀐다. 그때만 저장소를 새로 읽는다.
  const { synced } = useSyncExternalStore(subscribeAccount, getAccount);
  const [removed, setRemoved] = useState(0);
  const { plays, tracks, badges } = useMemo(() => {
    const all = readPlays();
    const progress = readProgress();
    return { plays: all, tracks: tracksOf(all, progress.scores), badges: progress.badges };
    // 저장소가 바뀐 것은 이 둘로만 알 수 있다.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [synced, removed]);
  const remove = (id: string) => {
    removePlay(id);
    setRemoved((n) => n + 1);
    // 로그인했으면 서버에서도 지운다. 안 되면 다음에 동기화할 때 지워진다.
    void syncAccount();
  };

  return (
    <main className="mx-auto min-h-[100svh] w-full max-w-[560px] animate-fade-in px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:max-w-[1240px] lg:px-12 lg:pt-8">
      {/* 오른쪽 위에는 테마 버튼이 떠 있다. */}
      <div className="lg:flex lg:items-center lg:justify-between lg:gap-8">
        <header className="flex h-12 shrink-0 items-center gap-2.5 pr-12 lg:pr-0">
          <button
            type="button"
            aria-label="처음으로"
            title="처음으로"
            onClick={onBack}
            className="grid size-10 shrink-0 touch-manipulation place-items-center rounded-full bg-secondary transition-colors hover:bg-accent active:bg-foreground/15"
          >
            <ArrowLeft className="size-[18px]" />
          </button>
          <h1 className="text-xl font-bold tracking-tight whitespace-nowrap lg:text-[28px] lg:tracking-[-0.03em]">
            내 기록
          </h1>
        </header>
        <div className="mt-2 lg:mt-0 lg:pr-8">
          <AccountBar />
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3 lg:mt-6 lg:gap-4">
        <Summary plays={plays} />
        {/* 넓은 화면은 두 단. 좁은 화면은 두 단을 풀어 한 줄로 세우고 배지를 맨 뒤로 보낸다. */}
        <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start lg:gap-4">
          <div className="contents lg:flex lg:flex-col lg:gap-4">
            <Card title="최고기록">
              {tracks.length > 0 ? (
                <Tracks tracks={tracks} />
              ) : (
                <Empty>한 판을 끝까지 하면 여기에 점수가 쌓입니다.</Empty>
              )}
            </Card>
            <Badges owned={badges} />
          </div>
          <div className="contents lg:flex lg:flex-col lg:gap-4">
            {plays.length > 0 ? (
              <>
                <Card title="최근 플레이">
                  <Recent plays={plays} onRemove={remove} />
                </Card>
                <Often plays={plays} />
              </>
            ) : null}
          </div>
        </div>
      </div>
      <div className="mt-3 text-center">
        <DeleteAccount />
      </div>
    </main>
  );
}

function Card({
  title,
  meta,
  className,
  children,
}: {
  title: string;
  meta?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("min-w-0 rounded-3xl bg-card p-5 lg:p-6", className)}>
      <h2 className="mb-4 flex items-baseline gap-2 text-lg leading-tight font-bold tracking-tight">
        {title}
        {meta ? <span className="tnum text-[15px] text-muted-foreground">{meta}</span> : null}
      </h2>
      {children}
    </section>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[15px] leading-normal text-muted-foreground">{children}</p>
);

/** 목록을 더 펴는 버튼. 내용보다 눈에 띄지 않게 글자만 둔다. */
const More = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button
    type="button"
    onClick={onClick}
    className="mt-2 -mb-2.5 h-11 w-full touch-manipulation rounded-full text-[15px] font-bold tracking-tight text-muted-foreground transition-colors hover:text-foreground"
  >
    {children}
  </button>
);

/** 얼마나 맞혔는지. */
const Meter = ({ ratio, className }: { ratio: number; className?: string }) => (
  <span className={cn("block h-1.5 overflow-hidden rounded-full bg-foreground/8", className)}>
    <span
      className="block h-full rounded-full bg-foreground"
      style={{ width: `${Math.min(1, ratio) * 100}%` }}
    />
  </span>
);

function duration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}분`;
  return `${Math.floor(minutes / 60).toLocaleString()}시간${minutes % 60 ? ` ${minutes % 60}분` : ""}`;
}

function Summary({ plays }: { plays: Play[] }) {
  const { games, solved, seconds, win, draw, loss } = summarize(plays);
  const items = [
    ["플레이", `${games.toLocaleString()}판`],
    ["맞힌 역", `${solved.toLocaleString()}역`],
    ["플레이 시간", duration(seconds)],
    ["멀티 전적", `${win}승 ${draw ? `${draw}무 ` : ""}${loss}패`],
  ];
  return (
    <dl
      aria-label="요약"
      className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-3xl bg-card p-5 lg:grid-cols-4 lg:p-6"
    >
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="tnum mt-1 text-2xl leading-tight font-bold tracking-[-0.03em] whitespace-nowrap lg:text-[32px]">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const trackPath = (t: Track) => [REGIONS[t.region].label, MODES[t.mode].label];
const trackDetail = (t: Track) => `${linesLabel(t)}, ${t.minutes}분`;

function Tracks({ tracks }: { tracks: Track[] }) {
  // 가장 많이 한 구성부터 보여 준다. 그래프에 볼 것이 가장 많다.
  const [key, setKey] = useState(
    () => tracks.reduce((a, b) => (b.plays.length > a.plays.length ? b : a)).key,
  );
  // 로그아웃하면 고른 것이 사라질 수 있다.
  const track = tracks.find((t) => t.key === key) ?? tracks[0];
  const total = countStations(REGIONS[track.region], track.lines);

  return (
    <>
      <Select
        aria-label="판 구성"
        value={track.key}
        options={tracks.map((t) => ({
          value: t.key,
          text: `${trackPath(t).join(" ")} ${trackDetail(t)}`,
          label: (
            <>
              <Crumbs path={trackPath(t)} className="shrink-0 font-bold" />
              <span className="tnum truncate text-[15px] text-muted-foreground">
                {trackDetail(t)}
              </span>
            </>
          ),
        }))}
        onChange={setKey}
        className="mb-6"
      />
      {track.plays.length > 1 ? (
        <ScoreChart key={track.key} plays={track.plays} best={track.best} total={total} />
      ) : (
        <p className="tnum flex items-baseline font-bold">
          <span className="text-[52px] leading-[0.85] tracking-[-0.045em]">{track.best}</span>
          <span className="ml-1 text-lg leading-none tracking-tight text-muted-foreground">
            /{total}
          </span>
        </p>
      )}
    </>
  );
}

const DAY = 86_400_000;

/** 며칠 전인지. 일주일이 넘으면 날짜로 적는다. */
function when(at: number) {
  const days = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY,
  );
  if (days <= 0) return "오늘";
  if (days === 1) return "어제";
  if (days < 7) return `${days}일 전`;
  return new Date(at).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
}

/** 켠 노선. 몇 개 안 되면 심볼로 보여 주는 쪽이 이름보다 빨리 읽힌다. */
function Lines({ play }: { play: Play }) {
  const all = REGIONS[play.region].lines;
  const lines = all.filter(({ id }) => play.lines.includes(id));
  if (lines.length === all.length && all.length > 1) return <span>전 노선</span>;
  return (
    <span className="flex items-center gap-1">
      {lines.slice(0, 4).map((line) => (
        <span key={line.id} className="size-4">
          <LineSymbol line={line} />
        </span>
      ))}
      {lines.length > 4 ? `외 ${lines.length - 4}` : null}
    </span>
  );
}

const PAGE = 5;

/** 되돌릴 수 없으므로 한 번 묻는다. */
function DeletePlay({ play, onRemove }: { play: Play; onRemove: (id: string) => void }) {
  const [asking, setAsking] = useState(false);
  // 혼자 한 판의 최고기록만 따로 저장돼 있다. 여럿이 한 판의 것은 남은 판에서 다시 계산한다.
  const kept = outcome(play) ? "얻은 배지는" : "최고기록과 배지는";
  return (
    <>
      <button
        type="button"
        aria-label="기록 삭제"
        onClick={() => setAsking(true)}
        className="-mr-2 flex h-10 shrink-0 touch-manipulation items-center gap-1 rounded-full px-2 text-sm font-bold tracking-tight text-muted-foreground transition-colors hover:text-destructive"
      >
        <Trash2 className="size-[15px]" />
        삭제
      </button>
      <Confirm
        open={asking}
        onOpenChange={setAsking}
        title="이 기록을 삭제할까요?"
        description={`되돌릴 수 없습니다. ${kept} 그대로 남습니다.`}
        confirmLabel="삭제"
        cancelLabel="취소"
        onConfirm={() => onRemove(play.id)}
      />
    </>
  );
}

function Recent({ plays, onRemove }: { plays: Play[]; onRemove: (id: string) => void }) {
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const recent = plays.slice(-limit).reverse();

  return (
    <>
      <ul className="-mx-2.5 -mt-1.5 flex flex-col">
        {recent.map((play) => {
          const result = outcome(play);
          const expanded = open === play.id;
          return (
            // 펼친 내용이 누른 줄과 한 덩어리로 보이게 바탕을 함께 깐다.
            <li
              key={play.id}
              className={cn(
                "rounded-2xl transition-colors",
                expanded ? "my-1 bg-secondary/60" : "hover:bg-secondary/60",
              )}
            >
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpen(expanded ? null : play.id)}
                className="flex w-full touch-manipulation items-center gap-4 rounded-2xl px-2.5 py-2.5 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-base leading-snug font-bold tracking-tight">
                    <Crumbs path={[REGIONS[play.region].label, MODES[play.mode].label]} />
                    {result ? (
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-[0.6em] py-[0.3em] text-[13px] leading-none",
                          result === "win"
                            ? "bg-foreground text-background"
                            : "bg-secondary text-muted-foreground",
                        )}
                      >
                        {OUTCOMES[result]}
                      </span>
                    ) : null}
                  </span>
                  <span className="tnum mt-0.5 flex items-center gap-2.5 text-sm leading-snug whitespace-nowrap text-muted-foreground">
                    {when(play.at)}
                    <Lines play={play} />
                    <span>{play.minutes}분</span>
                  </span>
                </span>
                <span className="w-[76px] shrink-0">
                  <span className="tnum block text-right text-[17px] leading-tight font-bold tracking-tight">
                    {play.score}
                    <span className="text-sm text-muted-foreground">/{play.total}</span>
                  </span>
                  <Meter ratio={play.total ? play.score / play.total : 0} className="mt-1.5" />
                </span>
              </button>
              {expanded ? (
                <div className="animate-fade-in px-2.5 pb-3 text-[15px] leading-normal">
                  <div className="flex min-h-10 items-center justify-between gap-3">
                    {play.missed.length > 0 ? (
                      <h3 className="font-bold tracking-tight">못 맞힌 역 {play.missed.length}</h3>
                    ) : (
                      <Empty>
                        {play.score >= play.total
                          ? "모두 맞혔습니다."
                          : "못 맞힌 역이 남아 있지 않습니다."}
                      </Empty>
                    )}
                    <DeletePlay play={play} onRemove={onRemove} />
                  </div>
                  {play.missed.length > 0 ? (
                    <ul className="scrollbar-thin flex max-h-56 flex-wrap gap-x-3.5 gap-y-0.5 overflow-y-auto text-muted-foreground">
                      {play.missed.map((id) => (
                        <li key={id}>{stationName(REGIONS[play.region], id)}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {plays.length > limit ? <More onClick={() => setLimit(limit + 20)}>더 보기</More> : null}
    </>
  );
}

const OFTEN_SHOWN = 5;

function Often({ plays }: { plays: Play[] }) {
  const regions = REGION_IDS.filter((id) => plays.some(({ region }) => region === id));
  const [picked, setPicked] = useState<RegionId>(plays[plays.length - 1].region);
  const region = regions.includes(picked) ? picked : regions[0];
  const [all, setAll] = useState(false);
  const missed = oftenMissed(plays, region);
  const most = missed[0]?.count ?? 1;

  return (
    <Card title="자주 못 맞힌 역">
      {regions.length > 1 ? (
        <Segmented
          aria-label="지역"
          value={region}
          options={regions.map((id) => ({ value: id, label: REGIONS[id].label }))}
          onChange={(next) => {
            setPicked(next);
            setAll(false);
          }}
          className="mb-4"
        />
      ) : null}
      {missed.length > 0 ? (
        <ol className="scrollbar-thin flex max-h-[420px] flex-col gap-2.5 overflow-y-auto">
          {missed.slice(0, all ? undefined : OFTEN_SHOWN).map(({ station, count }) => (
            <li
              key={station}
              className="grid grid-cols-[minmax(0,7.5rem)_1fr_2.5rem] items-center gap-3 text-base leading-snug font-bold tracking-tight"
            >
              <span className="truncate">{stationName(REGIONS[region], station)}</span>
              <Meter ratio={count / most} />
              <span className="tnum text-right text-[15px]">{count}번</span>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>두 번 이상 못 맞힌 역이 생기면 여기에 모입니다.</Empty>
      )}
      {!all && missed.length > OFTEN_SHOWN ? (
        <More onClick={() => setAll(true)}>모두 보기</More>
      ) : null}
    </Card>
  );
}

/** 얻은 것만 크게 보여 준다. 나머지는 펴야 나온다. */
function Badges({ owned }: { owned: Record<string, number> }) {
  const [all, setAll] = useState(false);
  const mine = Object.entries(owned)
    .sort(([, a], [, b]) => b - a)
    .flatMap(([id]) => badgeOf(id) ?? []);

  return (
    <Card title="배지" meta={`${mine.length}/${BADGE_COUNT}`} className="order-1 lg:order-none">
      {all ? (
        <BadgeList owned={owned} />
      ) : mine.length > 0 ? (
        <ul className="flex flex-wrap gap-x-2 gap-y-4">
          {mine.map((badge) => (
            <li
              key={badge.id}
              className="flex w-[72px] flex-col items-center gap-1.5 text-center text-[13px] leading-tight font-bold tracking-tight"
            >
              <BadgeIcon badge={badge} className="size-12" />
              {badge.label}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>한 판에 한 노선의 모든 역을 맞히면 그 노선의 배지를 얻습니다.</Empty>
      )}
      <More onClick={() => setAll(!all)}>{all ? "얻은 배지만 보기" : "전체 배지 보기"}</More>
    </Card>
  );
}
