"use client";

/**
 * 画面全体（共通レイアウト）で予期しないエラーが起きたときの画面
 * このときは通常のレイアウトやスタイルが読み込まれないため、最低限のスタイルを直接書いています。
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: unknown }).digest ?? "") : "";
  return (
    <html lang="ja">
      <body style={{ fontFamily: "sans-serif", background: "#f7f5f0", color: "#1f2a24", padding: "4rem 1.5rem", textAlign: "center" }}>
        <title>エラーが発生しました｜Scene.</title>
        <h1 style={{ fontSize: "1.25rem", marginBottom: "1rem" }}>エラーが発生したため、ページを表示できませんでした。</h1>
        <p style={{ marginBottom: "1.5rem" }}>時間をおいて、もう一度お試しください。</p>
        {digest && <p style={{ fontSize: "0.75rem", color: "#6b6b6b", marginBottom: "1.5rem" }}>エラー番号：{digest}</p>}
        <button
          type="button"
          onClick={() => retry()}
          style={{ background: "#24392f", color: "#f7f5f0", border: 0, padding: "0.75rem 1.5rem", borderRadius: 2, cursor: "pointer" }}
        >
          もう一度読み込む
        </button>
      </body>
    </html>
  );
}
