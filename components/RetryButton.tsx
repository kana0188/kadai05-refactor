"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/** 連打を防ぐため、一度押したら次に押せるまでの最短間隔 */
const MIN_INTERVAL_MS = 3000;

/**
 * 「もう一度探す」などの再試行ボタン
 *
 * - 押すと router.refresh() で、サーバー側でページを描画し直す（サーバーコンポーネントがもう一度データを取得する）
 * - retryAfterSec（429 のときの待ち秒数）が経つまでは押せず、残り秒数を表示する
 * - 押した直後の数秒間は押せない（連打で何度もリクエストを送らないため）
 */
export function RetryButton({
  retryAfterSec,
  label,
  className,
}: {
  retryAfterSec?: number;
  label: string;
  className: string;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  // 表示した時点から数える（サーバーとブラウザで同じ表示になるよう、秒数で受け取る）
  const [retryAt] = useState(() => (retryAfterSec ? Date.now() + retryAfterSec * 1000 : 0));
  const [remainingSec, setRemainingSec] = useState(retryAfterSec ?? 0);
  const lastClick = useRef(0);
  const [cooling, setCooling] = useState(false);

  // 残り時間があるあいだだけ、1秒ごとに表示を更新する
  useEffect(() => {
    if (!retryAt) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemainingSec(left);
      if (left === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);

  const disabled = remainingSec > 0 || cooling || refreshing;

  const handleClick = () => {
    const t = Date.now();
    if (disabled || t - lastClick.current < MIN_INTERVAL_MS) return;
    lastClick.current = t;
    setCooling(true);
    setTimeout(() => setCooling(false), MIN_INTERVAL_MS);
    startTransition(() => router.refresh());
  };

  return (
    <button type="button" onClick={handleClick} disabled={disabled} className={`${className} disabled:cursor-not-allowed disabled:opacity-60`}>
      <RotateCcw className={`size-4 ${refreshing ? "animate-spin" : ""}`} strokeWidth={1.6} aria-hidden />
      {refreshing ? "読み込み中…" : remainingSec > 0 ? `${label}（あと${remainingSec}秒）` : label}
    </button>
  );
}
