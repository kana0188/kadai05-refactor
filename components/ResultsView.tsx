"use client";

import { LayoutGrid, ListOrdered, MapPinOff, Pencil, SearchX, Table2, WifiOff } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { budgetLabel, getPreference, timeSlotLabel } from "@/data/options";
import { getScene } from "@/data/scenes";
import { ApiRequestError, errorMessageOf, requestSearch } from "@/lib/apiClient";
import { fromSearchParams, toSearchParams } from "@/lib/validation";
import type { ApiMode, QuerySummary, SearchResponse } from "@/types/api";
import type { SearchInput } from "@/types/search";
import { ComparisonTable } from "./ComparisonTable";
import { EmptyState, primaryButtonClass, secondaryButtonClass } from "./EmptyState";
import { LoadingState } from "./LoadingState";
import { RestaurantCard } from "./RestaurantCard";
import { RetryButton } from "./RetryButton";
import { ServiceNotice } from "./ServiceNotice";

type FetchState =
  | { key: string; status: "done"; data: SearchResponse }
  | { key: string; status: "error"; message: string; retryAt?: number };

/** 秒数から「再試行できる時刻」を作る */
const retryAtFrom = (sec?: number) => (sec ? Date.now() + sec * 1000 : undefined);

/** 入力された検索条件を、短いラベルの列として表示する */
function ConditionSummary({ input, editHref }: { input: SearchInput; editHref: string }) {
  const items = [
    getScene(input.scene)?.label,
    input.area,
    input.date?.replaceAll("-", "/"),
    timeSlotLabel(input.timeSlot),
    `${input.people}名`,
    input.budgetMax ? budgetLabel(input.budgetMax) : "予算指定なし",
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-4 border-y border-line py-4 sm:flex-row sm:items-center sm:justify-between">
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink">
        {items.map((item, i) => (
          <li key={`${item}-${i}`} className="flex items-center gap-3">
            {i > 0 && <span className="h-3 w-px bg-line" aria-hidden />}
            {item}
          </li>
        ))}
      </ul>
      <Link href={editHref} className="inline-flex shrink-0 items-center gap-1.5 self-start text-sm text-forest underline-offset-4 hover:text-gold hover:underline sm:self-auto">
        <Pencil className="size-3.5" strokeWidth={1.6} aria-hidden />
        条件を編集
      </Link>
    </div>
  );
}

/** 今回の選定基準（シーンの重み・重視条件・自由記述の解釈） */
function CriteriaPanel({ query }: { query: QuerySummary }) {
  return (
    <aside className="space-y-6 rounded-sm border border-line bg-surface p-6 lg:sticky lg:top-28">
      <div className="space-y-2">
        <p className="font-display text-sm tracking-[0.2em] text-gold uppercase">Criteria</p>
        <h2 className="font-serif text-base font-medium text-forest">今回の選定基準</h2>
        <p className="text-[13px] leading-relaxed text-ink/90">{query.criteriaSummary}</p>
      </div>

      <div className="space-y-3">
        <p className="text-[11px] tracking-[0.15em] text-muted">重視する観点と比重</p>
        <ul className="space-y-2.5">
          {query.weights.slice(0, 6).map((w) => (
            <li key={w.axis} className="text-[13px]">
              <div className="mb-1 flex justify-between">
                <span>{w.label}</span>
                <span className="font-display text-sm text-muted">{Math.round(w.weight * 100)}%</span>
              </div>
              <div className="h-1 rounded-full bg-mist" aria-hidden>
                <div className="h-full rounded-full bg-forest" style={{ width: `${Math.round(w.weight * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>

      {query.preferences.length > 0 && (
        <div className="space-y-2">
          <p className="text-[11px] tracking-[0.15em] text-muted">ご希望の条件</p>
          <ul className="flex flex-wrap gap-1.5">
            {query.preferences.map((p) => (
              <li key={p.id} className={`rounded-full px-2.5 py-0.5 text-xs ${p.level === "must" ? "bg-forest text-ivory" : "bg-mist text-ink"}`}>
                {getPreference(p.id).label}
                {p.level === "must" && "（必須）"}
              </li>
            ))}
          </ul>
        </div>
      )}

      {query.interpretedNotes.length > 0 && (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-[11px] tracking-[0.15em] text-muted">
            ご希望の文章から読み取ったこと
            <span className="ml-1 text-[10px]">（{query.interpretedBy.label}）</span>
          </p>
          <ul className="space-y-1 text-[13px] text-ink/90">
            {query.interpretedNotes.map((n) => (
              <li key={n}>・{n}</li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

/** 並び順の理由（どういう基準で順位を付けたか） */
function SortExplanation({ mode }: { mode: ApiMode }) {
  const items =
    mode === "live"
      ? [
          "「必須」にした条件を満たしていると確認できたお店を最優先にしています。",
          "次に、こだわり条件・ご予算・時間帯・人数などのうち、満たしていると確認できた項目の多い順に並べています。",
          "ジャンルなど、ご希望のキーワードに合うお店を少し優先しています。",
          "確認できた項目の数が同じ場合は、店舗情報の取得元（ホットペッパーグルメなど）の検索結果の順番のままです。",
        ]
      : [
          "「今回の選定基準」に表示している、シーンごとに重視する観点の比重と、各店舗の特徴から計算した「シーン適合度」の高い順に並べています。",
          "ご希望の条件やキーワードに合うと確認できたお店は加点し、合わないと確認できたお店は減点しています。",
        ];
  return (
    <section aria-labelledby="sort-explanation" className="rounded-sm border border-line bg-surface px-5 py-4">
      <h2 id="sort-explanation" className="flex items-center gap-2 font-serif text-sm font-medium text-forest">
        <ListOrdered className="size-4" strokeWidth={1.6} aria-hidden />
        並び順について
      </h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-ink/90">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
      {mode === "live" && (
        <p className="mt-2 text-xs leading-relaxed text-caution">
          口コミ評価の高さや人気は並び順に使っていません。そのため、口コミが少ないお店や、口コミ評価が未確認のお店が上位になることがあります。
        </p>
      )}
    </section>
  );
}

export function ResultsView() {
  const params = useSearchParams();
  const paramsKey = params.toString();
  // URLの検索条件を検証して、検索に使う値にする
  const parsed = useMemo(() => fromSearchParams(new URLSearchParams(paramsKey)), [paramsKey]);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [state, setState] = useState<FetchState | null>(null);

  const requestKey = `${paramsKey}#${attempt}`;

  useEffect(() => {
    if (!parsed.ok) return;
    // 画面を離れたら結果を反映しない。
    // リクエスト自体は中断しない（同じ条件で戻ってきたとき、その結果を使い回せるようにするため）
    let active = true;
    // 「再検索する」を押したとき（attempt > 0）だけ、保存済みの結果を使わずに取り直す
    requestSearch(parsed.value, { force: attempt > 0 }).then(
      (data) => active && setState({ key: requestKey, status: "done", data }),
      (error: unknown) => {
        if (!active) return;
        const message = errorMessageOf(error);
        const retryAt = retryAtFrom(error instanceof ApiRequestError ? error.retryAfterSec : undefined);
        setState({ key: requestKey, status: "error", message, retryAt });
      },
    );
    return () => {
      active = false;
    };
  }, [parsed, requestKey, attempt]);

  // URLの条件が不正な場合
  if (!parsed.ok) {
    return (
      <EmptyState
        icon={SearchX}
        title="検索条件を読み取れませんでした。"
        actions={
          <Link href="/#search" className={primaryButtonClass}>
            条件を入力する
          </Link>
        }
      >
        <ul>
          {parsed.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </EmptyState>
    );
  }

  const input = parsed.value;
  const editHref = `/?${toSearchParams(input).toString()}#search`;
  const current = state?.key === requestKey ? state : null;
  const retry = () => setAttempt((n) => n + 1);

  return (
    <div className="space-y-10">
      <div className="space-y-6">
        <div className="space-y-3">
          <p className="font-display text-base tracking-[0.2em] text-gold uppercase">Your Selection</p>
          <h1 className="font-serif text-2xl leading-snug font-medium text-forest sm:text-[2rem]">
            あなたの目的に合わせて、
            <br className="sm:hidden" />
            候補を厳選しました。
          </h1>
        </div>
        <ConditionSummary input={input} editHref={editHref} />
      </div>

      {!current && <LoadingState />}

      {current?.status === "error" && (
        <EmptyState
          icon={WifiOff}
          title="現在、一部の店舗情報を取得できません。"
          actions={
            <>
              <RetryButton onRetry={retry} retryAt={current.retryAt} label="もう一度探す" className={primaryButtonClass} />
              <Link href={editHref} className={secondaryButtonClass}>
                条件を変更する
              </Link>
            </>
          }
        >
          <p className="whitespace-pre-line">{current.message}</p>
        </EmptyState>
      )}

      {current?.status === "done" && <ResultBody data={current.data} input={current.data.query.input} view={view} setView={setView} editHref={editHref} retry={retry} />}
    </div>
  );
}

function ResultBody({
  data,
  input,
  view,
  setView,
  editHref,
  retry,
}: {
  data: SearchResponse;
  input: SearchInput;
  view: "cards" | "table";
  setView: (v: "cards" | "table") => void;
  editHref: string;
  retry: () => void;
}) {
  const editActions = (
    <>
      <Link href={editHref} className={primaryButtonClass}>
        <Pencil className="size-4" strokeWidth={1.6} aria-hidden />
        条件を見直す
      </Link>
      <RetryButton onRetry={retry} retryAt={retryAtFrom(data.retryAfterSec)} label="再検索する" className={secondaryButtonClass} />
    </>
  );

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="space-y-6 lg:order-1">
        <ServiceNotice
          services={data.services}
          note={data.status === "unavailable" ? "店舗情報を取得できなかったため、候補は表示していません。" : undefined}
        />
        {data.message && data.status === "ok" && <p className="text-sm text-caution">{data.message}</p>}

        {data.status === "unsupported-area" && (
          <EmptyState icon={MapPinOff} title="このエリアのデモデータはご用意していません。" actions={editActions}>
            <p>{data.message}</p>
            <p>
              デモモードでは、
              <strong className="font-medium text-ink">{data.supportedAreas?.join("・")}</strong>
              エリアの架空の店舗をご案内できます。駅名や地区名（例：銀座、すすきの、梅田）でもお探しいただけます。
            </p>
          </EmptyState>
        )}

        {data.status === "unavailable" && (
          <EmptyState icon={WifiOff} title="現在、店舗情報を取得できません。" actions={editActions}>
            <p>{data.message}</p>
            <p>実在の店舗を検索できていないため、候補は表示していません。</p>
          </EmptyState>
        )}

        {data.status === "no-results" && (
          <EmptyState icon={SearchX} title="ご希望の条件にぴったり合うお店が見つかりませんでした。" actions={editActions}>
            <p>無理に候補を増やすことはせず、条件に合うお店だけをご案内しています。</p>
            <ul className="space-y-1 text-left">
              <li>・ご予算の上限を一段階広げてみる</li>
              <li>・「必須」にした条件を「できれば」に変えてみる</li>
              <li>・エリアを駅名から市区町村名など、少し広く指定してみる</li>
              <li>・時間帯を「指定なし」にしてみる</li>
            </ul>
            {data.message && <p className="text-caution">{data.message}</p>}
          </EmptyState>
        )}

        {data.status === "ok" && (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <p className="font-serif text-[15px] text-ink">
                {data.results.length < 3
                  ? `条件に合うお店は ${data.results.length} 軒でした。`
                  : `${data.results.length} 軒をご提案します。`}
              </p>
              <div role="tablist" aria-label="表示の切り替え" className="inline-flex rounded-full border border-line bg-surface p-0.5 text-sm">
                {(
                  [
                    ["cards", "カードで見る", LayoutGrid],
                    ["table", "比較する", Table2],
                  ] as const
                ).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={view === key}
                    onClick={() => setView(key)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-colors ${
                      view === key ? "bg-forest text-ivory" : "text-muted hover:text-ink"
                    }`}
                  >
                    <Icon className="size-3.5" strokeWidth={1.6} aria-hidden />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <SortExplanation mode={data.mode} />

            {view === "cards" ? (
              <div className="space-y-8">
                {data.results.map((rec) => (
                  <RestaurantCard key={rec.restaurant.id} recommendation={rec} input={input} />
                ))}
              </div>
            ) : (
              <ComparisonTable results={data.results} input={input} />
            )}

            <div className="space-y-1.5 text-xs leading-relaxed text-muted">
              <p>※ 順位は Scene. がシーンとの相性から選んだ順番で、一般的な人気ランキングではありません。</p>
              <p>※ 空席状況は確認していません。ご予約の可否は各店舗にお問い合わせください。</p>
              {data.mode === "mock" && <p>※ デモモードのため、店舗・評価・写真はすべて架空のサンプルです。</p>}
              {data.mode === "live" && <p>※ シーン適合度の数値は、根拠となるデータが確認できるまで表示していません。</p>}
            </div>
            <p className="pt-6 text-center font-serif text-forest">素敵な時間になりますように。</p>
          </>
        )}
      </div>

      <div className="lg:order-2">
        <CriteriaPanel query={data.query} />
      </div>
    </div>
  );
}
