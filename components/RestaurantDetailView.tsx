"use client";

import { ArrowLeft, Info, NotebookPen, Star, Store, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getScene } from "@/data/scenes";
import { ApiRequestError, errorMessageOf, requestRestaurant } from "@/lib/apiClient";
import { UNVERIFIED, describeBoolean, sourceLabel } from "@/lib/display";
import { fromSearchParams } from "@/lib/validation";
import type { RestaurantDetailResponse } from "@/types/api";
import type { Fact, Restaurant } from "@/types/restaurant";
import { ConditionList } from "./ConditionList";
import { EmptyState, primaryButtonClass, secondaryButtonClass } from "./EmptyState";
import { RetryButton } from "./RetryButton";
import { ServiceNotice } from "./ServiceNotice";
import { ExternalLinks } from "./ExternalLinks";
import { FavoriteButton } from "./FavoriteButton";
import { FeedbackForm } from "./FeedbackForm";
import { MatchScore, ScoreBreakdownList } from "./MatchScore";
import { Photo } from "./Photo";

type FetchState =
  | { key: string; status: "done"; data: RestaurantDetailResponse }
  | { key: string; status: "error"; message: string; code: number; retryAt?: number };

function Section({ title, english, children }: { title: string; english: string; children: ReactNode }) {
  return (
    <section className="space-y-4 border-t border-line pt-8">
      <div>
        <p className="font-display text-sm tracking-[0.2em] text-gold uppercase">{english}</p>
        <h2 className="font-serif text-lg font-medium text-forest">{title}</h2>
      </div>
      {children}
    </section>
  );
}

/** 店舗情報の表。項目ごとに「どこから取得した情報か」を表示する */
function InfoTable({ r }: { r: Restaurant }) {
  const text = (f: Fact<string> | null) => f?.value;
  const rows: { label: string; value?: ReactNode; fact: Fact<unknown> | null }[] = [
    { label: "料理ジャンル", value: text(r.genre), fact: r.genre },
    { label: "住所", value: text(r.address), fact: r.address },
    { label: "予算", value: r.budget?.value.label, fact: r.budget },
    ...(r.lunchBudget ? [{ label: "ランチ予算", value: r.lunchBudget.value.label, fact: r.lunchBudget }] : []),
    { label: "営業時間", value: r.openingHours?.value.join(" / "), fact: r.openingHours },
    { label: "定休日", value: text(r.holidays), fact: r.holidays },
    { label: "アクセス", value: text(r.access), fact: r.access },
    {
      label: "個室",
      value: r.privateRoom ? `${describeBoolean(r.privateRoom).text}${r.privateRoom.note ? `（${r.privateRoom.note}）` : ""}` : undefined,
      fact: r.privateRoom,
    },
    {
      label: "禁煙・喫煙",
      value: r.nonSmoking ? r.nonSmoking.note ?? describeBoolean(r.nonSmoking, "全席禁煙", "喫煙可の席あり").text : undefined,
      fact: r.nonSmoking,
    },
    { label: "設備・サービス", value: r.features?.value.join("、"), fact: r.features },
    {
      label: "Google 口コミ評価",
      value: r.rating
        ? `${r.rating.value.rating.toFixed(1)}（${r.rating.value.count.toLocaleString("ja-JP")}件）${r.rating.source === "mock" ? " ※サンプル値" : ""}`
        : undefined,
      fact: r.rating,
    },
  ];

  return (
    <dl className="divide-y divide-line border-y border-line text-sm">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[7rem_1fr] gap-3 py-3 sm:grid-cols-[9rem_1fr_6rem]">
          <dt className="text-xs text-muted">{row.label}</dt>
          <dd className={row.value ? "leading-relaxed" : "text-caution"}>{row.value ?? UNVERIFIED}</dd>
          <dd className="col-start-2 text-[11px] text-muted sm:col-start-3 sm:text-right">{row.fact ? sourceLabel(row.fact.source) : "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function RestaurantDetailView() {
  const { id: rawId } = useParams<{ id: string }>();
  const id = decodeURIComponent(rawId);
  const params = useSearchParams();
  const paramsKey = params.toString();
  // 検索条件付きで開かれた場合は、その条件での評価も表示する
  const input = useMemo(() => {
    const p = new URLSearchParams(paramsKey);
    if (!p.has("scene")) return null;
    const parsed = fromSearchParams(p);
    return parsed.ok ? parsed.value : null;
  }, [paramsKey]);

  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<FetchState | null>(null);
  const requestKey = `${id}?${paramsKey}#${attempt}`;

  useEffect(() => {
    // 画面を離れたら結果を反映しない（リクエストは中断せず、戻ってきたときに使い回す）
    let active = true;
    requestRestaurant(id, input, { force: attempt > 0 }).then(
      (data) => active && setState({ key: requestKey, status: "done", data }),
      (error: unknown) => {
        if (!active) return;
        const retryAfterSec = error instanceof ApiRequestError ? error.retryAfterSec : undefined;
        setState({
          key: requestKey,
          status: "error",
          message: errorMessageOf(error),
          code: error instanceof ApiRequestError ? error.status : 0,
          retryAt: retryAfterSec ? Date.now() + retryAfterSec * 1000 : undefined,
        });
      },
    );
    return () => {
      active = false;
    };
  }, [id, input, requestKey, attempt]);

  const backHref = input ? `/results?${paramsKey}` : "/";
  const backLabel = input ? "検索結果に戻る" : "トップページへ";
  const current = state?.key === requestKey ? state : null;

  const backLink = (
    <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-forest">
      <ArrowLeft className="size-4" strokeWidth={1.6} aria-hidden />
      {backLabel}
    </Link>
  );

  if (!current) {
    return (
      <div className="space-y-8" role="status" aria-label="読み込み中">
        {backLink}
        <div className="skeleton aspect-[16/9] w-full" />
        <div className="skeleton h-8 w-1/2" />
        <div className="skeleton h-4 w-1/3" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="skeleton h-40" />
          <div className="skeleton h-40" />
        </div>
      </div>
    );
  }

  if (current.status === "error") {
    const title = current.code === 404 ? "店舗が見つかりませんでした。" : "現在、店舗情報を取得できません。";
    return (
      <div className="space-y-8">
        {backLink}
        <EmptyState
          icon={Store}
          title={title}
          actions={
            <>
              {current.code !== 404 && current.code !== 400 && (
                <RetryButton
                  onRetry={() => setAttempt((n) => n + 1)}
                  retryAt={current.retryAt}
                  label="再読み込み"
                  className={primaryButtonClass}
                />
              )}
              <Link href={backHref} className={secondaryButtonClass}>
                {backLabel}
              </Link>
            </>
          }
        >
          {current.message !== title && <p className="whitespace-pre-line">{current.message}</p>}
        </EmptyState>
      </div>
    );
  }

  const { restaurant: r, evaluation } = current.data;
  const scene = input ? getScene(input.scene) : null;
  const points = r.mock?.highlights ?? r.features?.value ?? [];

  return (
    <article className="fade-in space-y-10">
      {backLink}

      <ServiceNotice services={current.data.services} note="取得できた情報だけを表示しています。" />

      {r.kind === "mock" && (
        <div className="flex items-start gap-3 rounded-sm border border-gold/40 bg-gold-soft/50 px-4 py-3 text-sm">
          <Info className="mt-0.5 size-4 shrink-0 text-gold" strokeWidth={1.6} aria-hidden />
          <p>
            このお店は<strong className="font-medium">デモ用の架空の店舗</strong>
            です。店名・住所・評価・写真（イラスト）はすべてサンプルであり、実在の店舗とは関係ありません。
          </p>
        </div>
      )}

      {/* 写真 */}
      <div className="space-y-3">
        <Photo photo={r.photos[0]} className="aspect-[4/3] w-full rounded-sm sm:aspect-[16/8]" />
        {r.photos.length > 1 && (
          <div className="grid grid-cols-3 gap-3">
            {r.photos.slice(1, 4).map((p) => (
              <Photo key={p.url} photo={p} sizes="sm" className="aspect-[4/3] rounded-sm" />
            ))}
          </div>
        )}
      </div>

      {/* 店名 */}
      <header className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-3">
          <p className="text-xs tracking-[0.15em] text-muted">
            {r.area}
            <span className="mx-2 text-line">|</span>
            {r.genre?.value ?? "ジャンル未確認"}
          </p>
          <h1 className="font-serif text-3xl leading-snug font-medium text-forest sm:text-4xl">{r.name}</h1>
          {r.catchCopy && <p className="font-serif text-base text-ink/80">{r.catchCopy.value}</p>}
        </div>
        <div className="flex items-center gap-4">
          {evaluation?.matchScore != null && <MatchScore score={evaluation.matchScore} size="lg" />}
          <FavoriteButton restaurant={r} scene={input?.scene ?? null} />
        </div>
      </header>

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-10">
          {r.mock && <p className="leading-loose text-ink/90">{r.mock.description}</p>}

          <Section title={scene ? `「${scene.label}」との適合性` : "シーンとの適合性"} english="Scene Fit">
            {evaluation ? (
              <div className="space-y-6">
                {evaluation.breakdown && (
                  <div className="rounded-sm border border-line bg-surface p-5">
                    <p className="mb-4 text-[11px] tracking-[0.15em] text-muted">観点ごとの評価（架空データによる参考値）</p>
                    <ScoreBreakdownList breakdown={evaluation.breakdown} />
                  </div>
                )}
                {!evaluation.breakdown && (
                  <p className="text-sm text-muted">
                    実在店舗のデータでは、雰囲気などを数値化できる根拠がないため、適合度の数値は表示していません。確認できた条件と未確認の条件をご覧ください。
                  </p>
                )}
                <div>
                  <p className="mb-3 text-[11px] tracking-[0.15em] text-muted">ご希望の条件</p>
                  <ConditionList conditions={evaluation.conditions} />
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted">
                検索結果から開くと、そのときの利用シーンや条件に照らした適合性を表示します。
                <Link href="/#search" className="ml-1 text-forest underline underline-offset-4">
                  シーンから探す
                </Link>
              </p>
            )}
          </Section>

          <Section title="おすすめする理由" english="Why this place">
            {evaluation && (
              <div className="space-y-2 border-l-2 border-gold pl-4 font-serif leading-relaxed">
                {evaluation.reasons.map((reason) => (
                  <p key={reason}>{reason}</p>
                ))}
              </div>
            )}
            {points.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {points.map((p) => (
                  <li key={p} className="rounded-sm bg-surface px-4 py-3 text-sm shadow-soft">
                    {p}
                  </li>
                ))}
              </ul>
            ) : (
              !evaluation && <p className="text-sm text-muted">おすすめポイントの情報はありません。</p>
            )}
          </Section>

          <Section title="選ぶ前に知っておきたいこと" english="Before you go">
            <ul className="space-y-2 text-sm leading-relaxed">
              {(evaluation?.cautions ?? r.mock?.cautions ?? []).map((c) => (
                <li key={c} className="flex gap-2">
                  <TriangleAlert className="mt-1 size-3.5 shrink-0 text-caution" strokeWidth={1.6} aria-hidden />
                  {c}
                </li>
              ))}
              <li className="flex gap-2">
                <TriangleAlert className="mt-1 size-3.5 shrink-0 text-caution" strokeWidth={1.6} aria-hidden />
                空席状況は確認していません。ご予約の可否は店舗にお問い合わせください。
              </li>
            </ul>
            {evaluation && evaluation.unverified.length > 0 && (
              <p className="text-xs text-muted">未確認の項目：{evaluation.unverified.join("、")}</p>
            )}
          </Section>

          <Section title="店舗情報" english="Information">
            <InfoTable r={r} />
            <p className="text-[11px] text-muted">右端は情報の取得元です。取得できなかった項目は「未確認」と表示しています。</p>
          </Section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-28 lg:self-start">
          <div className="space-y-4 rounded-sm border border-line bg-surface p-6">
            <h2 className="font-serif text-base font-medium text-forest">予約・詳しい情報</h2>
            <ExternalLinks restaurant={r} layout="stack" />
            {r.rating && (
              <p className="flex items-center gap-1.5 border-t border-line pt-4 text-xs text-muted">
                <Star className="size-3.5 text-gold" fill="currentColor" strokeWidth={1.6} aria-hidden />
                Google 口コミ {r.rating.value.rating.toFixed(1)}（{r.rating.value.count.toLocaleString("ja-JP")}件）
                {r.rating.source === "mock" && " ※サンプル値"}
              </p>
            )}
          </div>

          <div className="space-y-4 rounded-sm border border-line bg-surface p-6">
            <div>
              <h2 className="flex items-center gap-2 font-serif text-base font-medium text-forest">
                <NotebookPen className="size-4 text-gold" strokeWidth={1.6} aria-hidden />
                利用後の評価
              </h2>
              <p className="mt-1 text-xs text-muted">あなた自身の記録です。外部サービスの口コミとは別に、このブラウザにだけ保存されます。</p>
            </div>
            <FeedbackForm restaurantId={r.id} />
          </div>
        </aside>
      </div>
    </article>
  );
}
