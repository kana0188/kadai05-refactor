/**
 * かんたんなレート制限（サーバー専用）
 *
 * 同じ利用者から短時間に大量のリクエストが来ると、外部APIの料金が増えたり上限に達したりします。
 * そこで「1分間に◯回まで」という制限を、メモリ上で簡易的に行います。
 *
 * ⚠️ サーバーのメモリに保存するため、サーバーを再起動するとリセットされます。
 *    Vercel のように複数のインスタンスで動く環境では厳密な制限にはなりません（学習用の簡易実装）。
 */

const WINDOW_MS = 60_000;
const buckets = new Map<string, number[]>();

/**
 * 制限を超えていれば「あと何秒待てばよいか」を、超えていなければ false を返す
 * （if (isRateLimited(...)) のように、そのまま条件として使えます）
 */
export function isRateLimited(key: string, limitPerMinute: number): number | false {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limitPerMinute) {
    buckets.set(key, recent);
    return Math.max(1, Math.ceil((WINDOW_MS - (now - recent[0])) / 1000));
  }
  recent.push(now);
  buckets.set(key, recent);

  // メモリが増え続けないよう、古いキーをときどき掃除する
  if (buckets.size > 1000) {
    for (const [k, times] of buckets) {
      if (times.every((t) => now - t >= WINDOW_MS)) buckets.delete(k);
    }
  }
  return false;
}

/** 429 を返すときのレスポンス（何秒後に再試行できるかを Retry-After ヘッダーで伝える） */
export function tooManyRequests(message: string, retryAfterSec: number): Response {
  return Response.json(
    { error: message, retryAfterSec },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
  );
}

/** 1分あたりの上限回数（Route Handler とページの両方で同じ値を使う） */
export const RATE_LIMITS = { search: 20, detail: 60, photo: 60 } as const;

/** ヘッダーから利用者を識別するキー（IPアドレス）を取り出す */
export function clientKeyFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || headers.get("x-real-ip") || "local";
}

/** リクエストから利用者を識別するキー（IPアドレス）を取り出す */
export function clientKey(request: Request): string {
  return clientKeyFromHeaders(request.headers);
}
