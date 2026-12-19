"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** 連打を防ぐため、一度押したら次に押せるまでの最短間隔 */
const MIN_INTERVAL_MS = 3000;

/**
 * 「もう一度探す」などの再試行ボタン
 *
 * - retryAt（再試行できる時刻）より前は押せず、残り秒数を表示する（429 のとき）
 * - 押した直後の数秒間は押せない（連打で何度もリクエストを送らないため）
 */
export function RetryButton({
  onRetry,
  retryAt,
  label,
  className,
}: {
  onRetry: () => void;
  retryAt?: number;
  label: string;
  className: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  const lastClick = useRef(0);
  const [cooling, setCooling] = useState(false);

  const remainingSec = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;

  // 残り時間があるあいだだけ、1秒ごとに表示を更新する
  useEffect(() => {
    if (!retryAt || retryAt <= Date.now()) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= retryAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);

  const disabled = remainingSec > 0 || cooling;

  const handleClick = () => {
    const t = Date.now();
    if (disabled || t - lastClick.current < MIN_INTERVAL_MS) return;
    lastClick.current = t;
    setCooling(true);
    setTimeout(() => setCooling(false), MIN_INTERVAL_MS);
    onRetry();
  };

  return (
    <button type="button" onClick={handleClick} disabled={disabled} className={`${className} disabled:cursor-not-allowed disabled:opacity-60`}>
      <RotateCcw className="size-4" strokeWidth={1.6} aria-hidden />
      {remainingSec > 0 ? `${label}（あと${remainingSec}秒）` : label}
    </button>
  );
}
