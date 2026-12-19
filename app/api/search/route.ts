/**
 * POST /api/search
 *
 * ブラウザから検索条件（JSON）を受け取り、推薦結果（JSON）を返す Route Handler です。
 * 外部APIとの通信はすべてサーバー側（このハンドラから呼ばれるサービス層）で行うため、
 * APIキーがブラウザに渡ることはありません。
 *
 * リクエスト例：
 *   POST /api/search
 *   { "scene": "business", "area": "銀座", "timeSlot": "dinner", "people": 2,
 *     "budgetMax": 20000, "preferences": [{ "id": "private-room", "level": "must" }] }
 */
import { NextResponse } from "next/server";
import { clientKey, isRateLimited, tooManyRequests } from "@/lib/rateLimit";
import { searchRestaurants } from "@/lib/services/restaurantService";
import { validateSearchInput } from "@/lib/validation";
import type { ApiErrorResponse, SearchResponse } from "@/types/api";

const SEARCH_LIMIT_PER_MINUTE = 20;

export async function POST(request: Request): Promise<NextResponse<SearchResponse | ApiErrorResponse>> {
  // 1. 過剰なリクエストを防ぐ
  const wait = isRateLimited(`search:${clientKey(request)}`, SEARCH_LIMIT_PER_MINUTE);
  if (wait) {
    return tooManyRequests(`短時間に多くの検索が行われました。${wait}秒ほど待ってからお試しください。`, wait) as NextResponse<ApiErrorResponse>;
  }

  // 2. JSONとして読み取る
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "リクエストの形式が正しくありません。" }, { status: 400 });
  }

  // 3. 入力値を検証する
  const validation = validateSearchInput(body);
  if (!validation.ok) {
    return NextResponse.json({ error: "検索条件をご確認ください。", details: validation.errors }, { status: 400 });
  }

  // 4. サービス層で検索する（モード切り替えはサービス層の中で行われる）
  try {
    const result = await searchRestaurants(validation.value);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[scene] search failed:", error instanceof Error ? error.name : "UnknownError");
    return NextResponse.json({ error: "検索中に問題が発生しました。もう一度お試しください。" }, { status: 500 });
  }
}
