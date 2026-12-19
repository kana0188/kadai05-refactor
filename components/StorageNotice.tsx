"use client";

import { TriangleAlert } from "lucide-react";
import { useStorageProblem } from "@/lib/hooks/useStorage";

/**
 * お気に入り・利用後の記録（ブラウザに保存するデータ）の読み書きに問題があるときの通知
 * 黙ってデータを空にしたり、保存に失敗したりしたままにならないよう、どのページでも表示する
 */
export function StorageNotice() {
  const problem = useStorageProblem();
  if (!problem) return null;
  return (
    <div role="alert" className="mx-auto mt-6 flex max-w-5xl items-start gap-3 rounded-sm border border-caution/30 bg-gold-soft/50 px-4 py-3 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-caution" strokeWidth={1.6} aria-hidden />
      <p className="whitespace-pre-line text-ink">{problem}</p>
    </div>
  );
}
