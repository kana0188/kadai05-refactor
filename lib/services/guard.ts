/**
 * 外部APIの呼び出しを守る仕組み（サーバー専用）
 *
 * 外部API（ホットペッパー・Google・Gemini）には「短時間に呼べる回数」の上限があり、
 * 超えると HTTP 429（Too Many Requests）が返ります。そこで次の4つを組み合わせて、
 * 外部APIを呼ぶ回数そのものを減らします。
 *
 *   1. キャッシュ        … 同じ問い合わせの結果を一定時間だけ使い回す
 *   2. 同時リクエストの統合 … 同じ問い合わせが同時に来たら、外部APIへは1回だけ送る
 *   3. 呼び出し回数の上限 … サービスごとに「1分間に◯回まで」を超えないようにする
 *   4. 一時停止（クールダウン）… 429 が返ったら、指定された時間はそのサービスを呼ばない
 *
 * ⚠️ どれもサーバーのメモリ上で行う簡易実装です。Vercel のように複数のインスタンスで
 *    動く環境では、インスタンスごとに別々に数えられます（学習用の簡易実装）。
 * ⚠️ キャッシュの保存期間は短くしています。外部APIの利用規約で長期保存が制限されている
 *    ため、Google Places の結果はキャッシュせず、2（同時リクエストの統合）だけを行います。
 */
import { ExternalApiError } from "./http";

type Service = ExternalApiError["service"];

/** サービスごとの「1分間に呼んでよい回数」（各APIの上限より十分小さくしておく） */
const CALLS_PER_MINUTE: Record<Service, number> = {
  hotpepper: 30,
  google: 30,
  gemini: 8,
};

/** 429 が返ったのに待ち時間の指定がなかったときに、そのサービスを止めておく時間 */
const DEFAULT_COOLDOWN_MS = 60_000;
const WINDOW_MS = 60_000;
const MAX_CACHE_ENTRIES = 300;

const callLog = new Map<Service, number[]>();
const cooldownUntil = new Map<Service, number>();
const cache = new Map<string, { value: unknown; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();

/** 429 などで外部APIを呼ばなかったことを表すエラー */
export class RateLimitedError extends ExternalApiError {
  constructor(
    service: Service,
    public readonly retryAfterSec: number,
  ) {
    super(service, "呼び出し回数の上限に達したため、一時的に停止しています。", 429);
    this.name = "RateLimitedError";
  }
}

/** いま呼び出してよいかを確認し、よければ呼び出し回数を1つ記録する */
function acquire(service: Service): void {
  const now = Date.now();
  const until = cooldownUntil.get(service) ?? 0;
  if (until > now) throw new RateLimitedError(service, Math.ceil((until - now) / 1000));

  const recent = (callLog.get(service) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= CALLS_PER_MINUTE[service]) {
    callLog.set(service, recent);
    const waitMs = WINDOW_MS - (now - recent[0]);
    throw new RateLimitedError(service, Math.max(1, Math.ceil(waitMs / 1000)));
  }
  recent.push(now);
  callLog.set(service, recent);
}

/** 外部APIから 429 が返ったら、そのサービスを一定時間止める */
export function startCooldown(service: Service, retryAfterSec?: number): void {
  const ms = retryAfterSec && retryAfterSec > 0 ? Math.min(retryAfterSec, 600) * 1000 : DEFAULT_COOLDOWN_MS;
  cooldownUntil.set(service, Date.now() + ms);
}

/** Retry-After ヘッダー（秒数）を読む。読めなければ undefined */
export function parseRetryAfter(res: Response): number | undefined {
  const value = Number(res.headers.get("retry-after"));
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function readCache<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value as T;
}

function writeCache(key: string, value: unknown, ttlMs: number): void {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    // 古いものから消す（Map は追加順を覚えているので、先頭が一番古い）
    const now = Date.now();
    for (const [k, v] of cache) if (v.expiresAt <= now) cache.delete(k);
    while (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

/**
 * 外部APIを守りながら呼び出す
 *
 * @param service どのAPIか
 * @param key     問い合わせ内容を表す文字列（APIキーは含めないこと）
 * @param ttlMs   結果をキャッシュする時間（0 ならキャッシュしない）
 * @param loader  実際に外部APIを呼ぶ関数
 */
export async function guardedCall<T>(service: Service, key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const cacheKey = `${service}:${key}`;

  // 1. キャッシュにあれば外部APIを呼ばない
  if (ttlMs > 0) {
    const cached = readCache<T>(cacheKey);
    if (cached !== undefined) return cached;
  }

  // 2. 同じ問い合わせが進行中なら、その結果を待つ
  const pending = inFlight.get(cacheKey);
  if (pending) return pending as Promise<T>;

  const run = (async () => {
    // 3・4. 回数の上限と一時停止を確認する
    acquire(service);
    try {
      const value = await loader();
      if (ttlMs > 0) writeCache(cacheKey, value, ttlMs);
      return value;
    } catch (error) {
      if (error instanceof ExternalApiError && error.status === 429 && !(error instanceof RateLimitedError)) {
        startCooldown(service, error.retryAfterSec);
      }
      throw error;
    }
  })();

  inFlight.set(cacheKey, run);
  try {
    return await run;
  } finally {
    inFlight.delete(cacheKey);
  }
}

/** テスト用：状態をすべて消す */
export function resetGuardForTest(): void {
  callLog.clear();
  cooldownUntil.clear();
  cache.clear();
  inFlight.clear();
}
