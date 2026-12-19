import type { Metadata } from "next";
import { Suspense } from "react";
import { DetailError, DetailSkeleton, RestaurantDetailView } from "@/components/RestaurantDetailView";
import { getRestaurantService } from "@/lib/container";
import { checkPageRateLimit, toURLSearchParams } from "@/lib/server/pageRequest";
import { fromSearchParams } from "@/lib/validation";

export const metadata: Metadata = { title: "店舗詳細" };

/**
 * 店舗詳細ページ（/restaurants/[id]）
 *
 * サーバーコンポーネントで店舗情報を取得し、そのまま描画します。
 * ブラウザから API を呼ぶ必要がないため、APIキーは引き続きサーバーの中だけで使われます。
 * 取得中は Suspense の fallback（DetailSkeleton）を先に表示します（ストリーミング）。
 */
export default function RestaurantPage({ params, searchParams }: PageProps<"/restaurants/[id]">) {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-10 sm:px-8">
      <Suspense fallback={<DetailSkeleton />}>
        <RestaurantDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function RestaurantDetail({ params, searchParams }: Pick<PageProps<"/restaurants/[id]">, "params" | "searchParams">) {
  const { id } = await params;
  const query = toURLSearchParams(await searchParams);

  // 検索条件付きで開かれた場合は、その条件での評価も表示する
  const parsed = query.has("scene") ? fromSearchParams(query) : null;
  const input = parsed?.ok ? parsed.value : null;
  const back = input
    ? { href: `/results?${query.toString()}`, label: "検索結果に戻る" }
    : { href: "/", label: "トップページへ" };

  const wait = await checkPageRateLimit("detail");
  if (wait) {
    return (
      <DetailError
        status={429}
        message={`短時間に多くのリクエストが行われました。${wait}秒ほど待ってからお試しください。`}
        retryAfterSec={wait}
        back={back}
      />
    );
  }

  let result;
  try {
    result = await getRestaurantService().getDetail(decodeURIComponent(id), input);
  } catch (error) {
    console.error("[scene] detail failed:", error instanceof Error ? error.name : "UnknownError");
    return <DetailError status={500} message="店舗情報の取得中に問題が発生しました。もう一度お試しください。" back={back} />;
  }

  if (!result.ok) return <DetailError status={result.status} message={result.error} back={back} />;
  return <RestaurantDetailView data={result.data} input={input} back={back} />;
}
