import { connection } from "next/server";
import { getModeInfo } from "@/lib/container";

/**
 * 画面上部のモード表示（サーバーコンポーネント）
 *
 * 環境変数（API_MODE やキーの有無）はサーバーでしか読めないため、サーバーコンポーネントで表示します。
 * `await connection()` で「リクエストのたびに評価する」ことを Next.js に伝えています
 * （ビルド時の値で固定されないようにするため）。
 * APIキーの値そのものは扱わず、「設定されているかどうか」だけを使います。
 */
export async function ModeBanner() {
  await connection();
  const { mode, missing } = getModeInfo();

  if (mode === "mock") {
    return (
      <div className="bg-forest-deep px-4 py-2 text-center text-[11px] tracking-[0.18em] text-ivory/90 sm:text-xs">
        <span className="font-medium text-gold">DEMO MODE｜サンプルデータ</span>
        <span className="mx-2 text-ivory/40">—</span>
        <span className="tracking-[0.08em]">表示される店舗はすべて架空です</span>
      </div>
    );
  }

  if (missing.length === 0) return null;
  return (
    <div className="bg-gold-soft px-4 py-2 text-center text-xs tracking-wide text-ink">
      <span className="font-medium">LIVE MODE</span>
      <span className="mx-2 text-muted">｜</span>
      APIキー未設定のため利用できないサービス：{missing.join("、")}
    </div>
  );
}
