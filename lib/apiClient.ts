/**
 * ブラウザから自分のサーバー（Route Handler）を呼び出す関数
 *
 * ブラウザは Google やホットペッパーに直接アクセスしません。
 * 必ず自分のサーバーの /api/... を呼び出し、サーバーが外部APIとやり取りします。
 *
 *   ブラウザ（この関数） ──▶ /api/search ──▶ 外部API
 *                       ◀── 整形済みJSON ◀──
 *
 * ブラウザの動きが原因で同じリクエストが何度も送られないよう、次の工夫をしています。
 *   - 結果の一時保存（キャッシュ）… 「戻る」で結果ページに戻ったときなどは、保存した結果を使う
 *   - 同時リクエストの統合 … 同じリクエストが同時に起きたら、サーバーへは1回だけ送る
 *     （開発中の React Strict Mode や、画面の再表示で処理が2回走ってもリクエストは1回）
 *   - 同時に送る数の上限 … お気に入り一覧などで、店舗情報を一度に大量に取りに行かない
 *   - 待機時間の尊重 … サーバーから 429 が返ったら、指定された秒数は同じ種類のリクエストを送らない
 *
 * ⚠️ 保存先はブラウザのメモリなので、ページを再読み込みすると消えます。
 */
import { toSearchParams } from "@/lib/validation";
import type { ApiErrorResponse, RestaurantDetailResponse, SearchResponse } from "@/types/api";
import type { SearchInput } from "@/types/search";

export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: string[],
    /** 429 のとき、再試行できるまでの秒数 */
    public readonly retryAfterSec?: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

/**
 * どんなエラーでも、画面に表示する文を必ず作る
 * - サーバーが返したエラー：その内容
 * - 通信そのものの失敗（オフラインなど）：接続の確認を促す
 * - それ以外：エラーの種類を添える（中身は秘密情報を含む可能性があるので出さない）
 */
export function errorMessageOf(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  if (error instanceof TypeError) return "サーバーに接続できませんでした。インターネット接続をご確認ください。";
  const kind = error instanceof Error ? error.name : typeof error;
  return `予期しないエラーが発生しました（${kind}）。時間をおいてお試しください。`;
}

/** 結果を使い回す時間 */
const CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 50;
/** 店舗詳細を同時に取りに行く数の上限 */
const MAX_CONCURRENT_DETAILS = 2;

type Kind = "search" | "detail";

const cache = new Map<string, { data: unknown; expiresAt: number }>();
const inFlight = new Map<string, Promise<unknown>>();
const blockedUntil: Record<Kind, number> = { search: 0, detail: 0 };

/** レスポンスを確認し、エラーならサーバーが返したメッセージで例外を投げる */
async function handle<T>(res: Response): Promise<T> {
  if (res.ok) return (await res.json()) as T;
  let body: ApiErrorResponse | null = null;
  try {
    body = (await res.json()) as ApiErrorResponse;
  } catch {
    // JSON でないエラー（ネットワーク機器のエラーページなど）
  }
  const retryAfter = body?.retryAfterSec ?? (Number(res.headers.get("retry-after")) || undefined);
  // サーバーがメッセージを返さなかった場合も、HTTPステータスを添えて必ず理由を伝える
  throw new ApiRequestError(body?.error ?? `通信に失敗しました（HTTP ${res.status}）。`, res.status, body?.details, retryAfter);
}

/** 429 の待機中なら、サーバーに送らずにエラーにする */
function checkBlocked(kind: Kind): void {
  const waitMs = blockedUntil[kind] - Date.now();
  if (waitMs > 0) {
    const sec = Math.ceil(waitMs / 1000);
    throw new ApiRequestError(`アクセスが集中しています。${sec}秒ほど待ってからお試しください。`, 429, undefined, sec);
  }
}

function readCache<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.data as T;
}

function writeCache(key: string, data: unknown): void {
  if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL_MS });
}

/** 店舗詳細の同時リクエスト数を制限するための簡単な順番待ち */
let running = 0;
const queue: (() => void)[] = [];
async function withConcurrencyLimit<T>(task: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT_DETAILS) await new Promise<void>((resolve) => queue.push(resolve));
  running++;
  try {
    return await task();
  } finally {
    running--;
    queue.shift()?.();
  }
}

/**
 * キャッシュ・同時リクエストの統合・429 の待機をまとめて行う
 * @param shouldCache 成功したレスポンスを保存してよいか（一時的なエラー状態は保存しない）
 */
async function cachedRequest<T>(
  kind: Kind,
  key: string,
  force: boolean,
  send: () => Promise<Response>,
  shouldCache: (data: T) => boolean = () => true,
): Promise<T> {
  if (!force) {
    const cached = readCache<T>(key);
    if (cached !== undefined) return cached;
  }
  const pending = inFlight.get(key);
  if (pending) return pending as Promise<T>;

  checkBlocked(kind);
  const run = (async () => {
    try {
      const data = await handle<T>(await send());
      if (shouldCache(data)) writeCache(key, data);
      return data;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 429) {
        blockedUntil[kind] = Date.now() + (error.retryAfterSec ?? 30) * 1000;
      }
      throw error;
    }
  })();
  inFlight.set(key, run);
  try {
    return await run;
  } finally {
    inFlight.delete(key);
  }
}

/**
 * 検索：POST /api/search
 * @param force true のときは保存済みの結果を使わずに取り直す（「再検索する」ボタン用）
 */
export async function requestSearch(input: SearchInput, options: { force?: boolean } = {}): Promise<SearchResponse> {
  const body = JSON.stringify(input);
  return cachedRequest<SearchResponse>(
    "search",
    `search:${body}`,
    options.force ?? false,
    () => fetch("/api/search", { method: "POST", headers: { "Content-Type": "application/json" }, body }),
    // 「現在取得できません」のような一時的な結果は保存しない
    (data) => data.status !== "unavailable" && !data.services.some((s) => s.state === "error"),
  );
}

/** 店舗詳細：GET /api/restaurants/[id]（検索条件があれば評価も一緒に取得） */
export async function requestRestaurant(
  id: string,
  input: SearchInput | null,
  options: { force?: boolean } = {},
): Promise<RestaurantDetailResponse> {
  const query = input ? `?${toSearchParams(input).toString()}` : "";
  const url = `/api/restaurants/${encodeURIComponent(id)}${query}`;
  return cachedRequest<RestaurantDetailResponse>(
    "detail",
    `detail:${url}`,
    options.force ?? false,
    () => withConcurrencyLimit(() => fetch(url)),
    (data) => !data.services.some((s) => s.state === "error"),
  );
}
