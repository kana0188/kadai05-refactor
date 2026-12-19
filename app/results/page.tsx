import type { Metadata } from "next";
import { Suspense } from "react";
import { LoadingState } from "@/components/LoadingState";
import { InvalidQuery, ResultBody, ResultsHeader, SearchFailed } from "@/components/ResultsView";
import { getRestaurantService } from "@/lib/container";
import { checkPageRateLimit, toURLSearchParams } from "@/lib/server/pageRequest";
import { fromSearchParams } from "@/lib/validation";
import type { SearchInput } from "@/types/search";

export const metadata: Metadata = { title: "検索結果" };

/**
 * 検索結果ページ（/results?scene=...&area=...）
 *
 * サーバーコンポーネントで検索し、結果をそのまま描画します（ブラウザから API を呼びません）。
 *   1. URLの検索条件を検証する
 *   2. 見出しと検索条件を先に表示し、検索中は LoadingState を表示する（Suspense によるストリーミング）
 *   3. サーバー側で店舗サービス（lib/container.ts → lib/core）を呼び、結果を描画する
 */
export default function ResultsPage({ searchParams }: PageProps<"/results">) {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-10 sm:px-8 sm:pt-14">
      <Suspense fallback={<LoadingState />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: Pick<PageProps<"/results">, "searchParams">) {
  const parsed = fromSearchParams(toURLSearchParams(await searchParams));
  if (!parsed.ok) return <InvalidQuery errors={parsed.errors} />;

  return (
    <div className="space-y-10">
      <ResultsHeader input={parsed.value} />
      <Suspense fallback={<LoadingState />}>
        <SearchResults input={parsed.value} />
      </Suspense>
    </div>
  );
}

async function SearchResults({ input }: { input: SearchInput }) {
  // ページにも API と同じ回数制限をかける
  const wait = await checkPageRateLimit("search");
  if (wait) {
    return (
      <SearchFailed
        input={input}
        message={`短時間に多くの検索が行われました。${wait}秒ほど待ってからお試しください。`}
        retryAfterSec={wait}
      />
    );
  }

  let data;
  try {
    data = await getRestaurantService().search(input);
  } catch (error) {
    console.error("[scene] search failed:", error instanceof Error ? error.name : "UnknownError");
  }
  if (!data) return <SearchFailed input={input} message="検索中に問題が発生しました。もう一度お試しください。" />;
  return <ResultBody data={data} />;
}
