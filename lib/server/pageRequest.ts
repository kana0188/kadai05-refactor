/**
 * サーバーコンポーネント（ページ）で使う、リクエスト関連のヘルパー（サーバー専用）
 */
import { headers } from "next/headers";
import { clientKeyFromHeaders, isRateLimited, RATE_LIMITS } from "@/lib/rateLimit";

/** Next.js のページが受け取る searchParams を、URLSearchParams に変換する */
export function toURLSearchParams(searchParams: Record<string, string | string[] | undefined>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (Array.isArray(value)) value.forEach((v) => params.append(key, v));
    else if (value !== undefined) params.append(key, value);
  }
  return params;
}

/**
 * ページの表示にも、API（Route Handler）と同じ回数制限をかける。
 * 制限を超えていれば待ち秒数、超えていなければ false を返す。
 */
export async function checkPageRateLimit(kind: keyof typeof RATE_LIMITS): Promise<number | false> {
  const key = clientKeyFromHeaders(await headers());
  return isRateLimited(`${kind}:${key}`, RATE_LIMITS[kind]);
}
