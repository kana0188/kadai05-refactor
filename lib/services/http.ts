/**
 * 外部APIへの通信で共通して使うヘルパー（サーバー専用）
 *
 * - タイムアウト：外部APIが応答しないとき、画面がずっと待たされないように一定時間で打ち切る
 * - エラー：どのサービスで何が起きたかを分かる形で投げる（APIキーはメッセージに含めない）
 */

export const DEFAULT_TIMEOUT_MS = 8000;

export class ExternalApiError extends Error {
  constructor(
    public readonly service: "google" | "hotpepper" | "gemini",
    message: string,
    public readonly status?: number,
    /** 429 のとき、外部APIが指定した待ち時間（秒） */
    public readonly retryAfterSec?: number,
  ) {
    super(message);
    this.name = "ExternalApiError";
  }

  /** 画面に表示してよい理由（メッセージはこのファイルで決めた文だけなので、キーやURLは含まれない） */
  get userMessage(): string {
    return this.message;
  }
}

/**
 * タイムアウト付きの fetch
 * AbortSignal.timeout() を使うと、指定時間を過ぎたリクエストを自動的に中断できます。
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit & { service: ExternalApiError["service"]; timeoutMs?: number },
): Promise<Response> {
  const { service, timeoutMs = DEFAULT_TIMEOUT_MS, ...rest } = init;
  try {
    // cache: "no-store" … 外部APIのレスポンスをNext.jsのキャッシュに保存しない（規約上、無制限に保存しないため）
    return await fetch(url, { ...rest, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw new ExternalApiError(service, "応答がタイムアウトしました。");
    }
    throw new ExternalApiError(service, "通信に失敗しました。");
  }
}

/** ログ出力用：エラーから安全なメッセージだけを取り出す（URLやキーを出さない） */
export function describeError(error: unknown): string {
  if (error instanceof ExternalApiError) {
    return `[${error.service}] ${error.message}${error.status ? ` (status ${error.status})` : ""}`;
  }
  if (error instanceof Error) return error.name;
  return "UnknownError";
}
