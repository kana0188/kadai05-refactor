"use client";

/**
 * 予期しないエラーが起きたときの画面（ページ単位）
 *
 * 画面の表示中に想定外のエラーが起きても、真っ白な画面にせず、必ず内容を伝えます。
 * サーバー側のエラーは、秘密情報が漏れないよう Next.js が中身を伏せ、識別子（digest）だけを渡します。
 */
import { CircleAlert, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { EmptyState, primaryButtonClass, secondaryButtonClass } from "@/components/EmptyState";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const err = error instanceof Error ? (error as Error & { digest?: string }) : null;
  const digest = err?.digest ?? "";
  // ブラウザ側のエラーは内容を表示する（サーバー側のエラーは Next.js が中身を伏せ、digest だけが届く）
  const detail = err && !digest ? err.message : error instanceof Error ? "" : String(error);

  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <EmptyState
        icon={CircleAlert}
        title="エラーが発生したため、このページを表示できませんでした。"
        actions={
          <>
            <button type="button" onClick={() => retry()} className={primaryButtonClass}>
              <RotateCcw className="size-4" strokeWidth={1.6} aria-hidden />
              もう一度読み込む
            </button>
            <Link href="/" className={secondaryButtonClass}>
              トップページへ
            </Link>
          </>
        }
      >
        <p>時間をおいてもう一度お試しください。解決しない場合は、条件を変えて検索し直してください。</p>
        {detail && <p className="text-caution">エラー内容：{detail}</p>}
        {digest && <p className="text-xs text-muted">エラー番号：{digest}</p>}
      </EmptyState>
    </div>
  );
}
