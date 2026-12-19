"use client";

import { LayoutGrid, Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";

/**
 * 「カードで見る／比較する」の切り替え（クライアントコンポーネント）
 *
 * カードと比較表の中身はサーバーコンポーネントで描画したものを props で受け取り、
 * ここでは「どちらを表示するか」の状態だけを持ちます。
 * こうすると、ブラウザに送る JavaScript を最小限にできます。
 */
export function ResultsSwitcher({
  summary,
  explanation,
  cards,
  table,
}: {
  summary: ReactNode;
  explanation: ReactNode;
  cards: ReactNode;
  table: ReactNode;
}) {
  const [view, setView] = useState<"cards" | "table">("cards");

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        {summary}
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
      {explanation}
      {view === "cards" ? cards : table}
    </>
  );
}
