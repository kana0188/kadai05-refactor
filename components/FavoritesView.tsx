"use client";

import { ArrowRight, Check, Heart, HeartOff, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { getScene } from "@/data/scenes";
import { ApiRequestError, requestRestaurant } from "@/lib/apiClient";
import { formatDate, restaurantHref } from "@/lib/display";
import { useFavorites, useFeedbacks, useIsClient } from "@/lib/hooks/useStorage";
import { removeFavorite, updateFavoriteMemo, type FavoriteEntry, type FeedbackEntry } from "@/lib/storage";
import type { Restaurant } from "@/types/restaurant";
import { EmptyState, primaryButtonClass } from "./EmptyState";
import { Photo } from "./Photo";

type Loaded = { id: string; restaurant: Restaurant | null; error?: string };

const REVISIT_LABEL = { yes: "また行きたい", maybe: "機会があれば", no: "今回限り" } as const;

/** あなた自身の評価のまとめ */
function FeedbackSummary({ feedback }: { feedback: FeedbackEntry }) {
  const items = [
    ["料理", feedback.food],
    ["雰囲気", feedback.atmosphere],
    ["接客", feedback.service],
    ["会話", feedback.conversation],
  ] as const;
  return (
    <div className="space-y-2 rounded-sm bg-ivory px-4 py-3">
      <p className="text-[11px] tracking-[0.15em] text-muted">
        あなたの評価{feedback.visitDate && `（利用日：${feedback.visitDate.replaceAll("-", "/")}）`}
      </p>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {items.map(([label, value]) => (
          <li key={label} className="flex items-center gap-1">
            {label}
            <span className="flex text-gold" aria-label={value ? `${value}点` : "未評価"}>
              {value === 0 ? (
                <span className="text-muted">—</span>
              ) : (
                Array.from({ length: value }, (_, i) => <Star key={i} className="size-3" fill="currentColor" strokeWidth={1} />)
              )}
            </span>
          </li>
        ))}
        {feedback.revisit && <li className="text-forest">{REVISIT_LABEL[feedback.revisit]}</li>}
      </ul>
    </div>
  );
}

function MemoEditor({ entry }: { entry: FavoriteEntry }) {
  const [memo, setMemo] = useState(entry.memo);
  const [saved, setSaved] = useState(false);
  const changed = memo !== entry.memo;
  return (
    <div className="space-y-2">
      <label htmlFor={`memo-${entry.restaurantId}`} className="text-[11px] tracking-[0.15em] text-muted">
        メモ
      </label>
      <textarea
        id={`memo-${entry.restaurantId}`}
        value={memo}
        onChange={(e) => {
          setMemo(e.target.value);
          setSaved(false);
        }}
        maxLength={500}
        rows={2}
        placeholder="例：次は記念日に。窓際の席をお願いしたい。"
        className="w-full resize-y rounded-sm border border-line bg-surface px-3 py-2 text-sm leading-relaxed focus:border-forest focus:outline-none"
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={!changed}
          onClick={() => {
            updateFavoriteMemo(entry.restaurantId, memo);
            setSaved(true);
          }}
          className="rounded-sm border border-line px-4 py-1.5 text-xs transition-colors hover:border-gold disabled:opacity-40"
        >
          メモを保存
        </button>
        <span aria-live="polite" className="text-xs text-forest">
          {saved && !changed && (
            <span className="inline-flex items-center gap-1">
              <Check className="size-3.5" aria-hidden />
              保存しました
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

function FavoriteItem({ entry, loaded, feedback }: { entry: FavoriteEntry; loaded?: Loaded; feedback?: FeedbackEntry }) {
  const r = loaded?.restaurant;
  const scene = entry.scene ? getScene(entry.scene) : null;
  const name = r?.name ?? entry.mockName ?? "店舗情報を取得できませんでした";

  return (
    <li className="fade-in grid gap-5 rounded-sm border border-line bg-surface p-5 shadow-soft sm:grid-cols-[12rem_1fr] sm:p-6">
      {loaded ? (
        <Photo photo={r?.photos[0]} sizes="sm" className="aspect-[4/3] rounded-sm" />
      ) : (
        <div className="skeleton aspect-[4/3]" />
      )}
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="flex flex-wrap gap-x-3 text-xs text-muted">
              {scene && <span className="text-gold">登録時のシーン：{scene.label}</span>}
              <span>登録日：{formatDate(entry.savedAt)}</span>
            </p>
            {loaded ? (
              <h2 className="font-serif text-lg font-medium text-forest">
                {r ? (
                  <Link href={restaurantHref(entry.restaurantId)} className="hover:underline">
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </h2>
            ) : (
              <div className="skeleton h-6 w-48" />
            )}
            {r && <p className="text-xs text-muted">{[r.area, r.genre?.value].filter(Boolean).join("｜")}</p>}
            {loaded?.error && <p className="text-xs text-caution">{loaded.error}</p>}
          </div>
          <button
            type="button"
            onClick={() => removeFavorite(entry.restaurantId)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-line px-3 py-1.5 text-xs text-muted transition-colors hover:border-danger/40 hover:text-danger"
          >
            <HeartOff className="size-3.5" strokeWidth={1.6} aria-hidden />
            お気に入りを解除
          </button>
        </div>

        <MemoEditor entry={entry} />

        {feedback ? (
          <FeedbackSummary feedback={feedback} />
        ) : (
          <p className="text-xs text-muted">利用後の評価はまだありません。</p>
        )}

        {r && (
          <Link href={restaurantHref(entry.restaurantId)} className="inline-flex items-center gap-1.5 text-sm text-forest hover:text-gold">
            {feedback ? "詳細・評価を編集する" : "詳細を見る・評価を記録する"}
            <ArrowRight className="size-3.5" strokeWidth={1.6} aria-hidden />
          </Link>
        )}
      </div>
    </li>
  );
}

export function FavoritesView() {
  const isClient = useIsClient();
  const favorites = useFavorites();
  const feedbacks = useFeedbacks();
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({});

  const entries = Object.values(favorites).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const idsKey = entries.map((e) => e.restaurantId).join(",");

  // LocalStorage には店舗IDしか保存していないため、店舗名や写真はサーバーから取得し直す
  useEffect(() => {
    if (!idsKey) return;
    let active = true;
    // 同時に取りに行く数は apiClient 側で制限している。取得済みの店舗は保存済みの結果が使われる
    for (const id of idsKey.split(",")) {
      requestRestaurant(id, null).then(
        (data) => active && setLoaded((prev) => ({ ...prev, [id]: { id, restaurant: data.restaurant } })),
        (error: unknown) => {
          if (!active) return;
          const message = error instanceof ApiRequestError ? error.message : "店舗情報を取得できませんでした。";
          setLoaded((prev) => ({ ...prev, [id]: { id, restaurant: null, error: message } }));
        },
      );
    }
    return () => {
      active = false;
    };
  }, [idsKey]);

  if (!isClient) {
    return (
      <div className="space-y-4" role="status" aria-label="読み込み中">
        <div className="skeleton h-40" />
        <div className="skeleton h-40" />
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <EmptyState
        icon={Heart}
        title="まだお気に入りはありません。"
        actions={
          <Link href="/#search" className={primaryButtonClass}>
            シーンから探す
            <ArrowRight className="size-4" strokeWidth={1.6} aria-hidden />
          </Link>
        }
      >
        <p>気になるお店は、ハートのボタンで保存できます。保存した内容はこのブラウザに残ります。</p>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">{entries.length} 軒を保存しています。</p>
      <ul className="space-y-5">
        {entries.map((entry) => (
          <FavoriteItem key={entry.restaurantId} entry={entry} loaded={loaded[entry.restaurantId]} feedback={feedbacks[entry.restaurantId]} />
        ))}
      </ul>
    </div>
  );
}
