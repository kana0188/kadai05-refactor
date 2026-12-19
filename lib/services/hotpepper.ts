/**
 * ホットペッパーグルメ グルメサーチAPI との通信（サーバー専用）
 *
 * 公式リファレンス：https://webservice.recruit.co.jp/doc/hotpepper/reference.html
 *
 * ポイント
 * - APIキーはクエリパラメータ「key」で送ります（ホットペッパーの仕様）。
 *   そのため、リクエストURLをログに出力しないよう注意しています。
 * - format=json を指定するとJSONで返ります。
 * - 利用時は「Powered by ホットペッパーグルメ Webサービス」のクレジット表示が必要です（Footer で表示）。
 */
import { guardedCall, parseRetryAfter } from "./guard";
import { ExternalApiError, fetchWithTimeout } from "./http";

/** 同じ検索結果を使い回す時間（短めにしておく） */
const CACHE_TTL_MS = 10 * 60_000;

const ENDPOINT = "https://webservice.recruit.co.jp/hotpepper/gourmet/v1/";

// ── レスポンスの型（使う項目だけを定義） ──

export interface HotpepperShop {
  id: string;
  name: string;
  address?: string;
  lat?: number | string;
  lng?: number | string;
  genre?: { name?: string; catch?: string };
  sub_genre?: { name?: string };
  budget?: { code?: string; name?: string; average?: string };
  catch?: string;
  access?: string;
  urls?: { pc?: string };
  photo?: { pc?: { l?: string; m?: string } };
  open?: string;
  close?: string;
  private_room?: string; // 例：「あり」「なし」
  non_smoking?: string; // 例：「全面禁煙」「一部禁煙」「禁煙席なし」
  lunch?: string; // 例：「あり」「なし」
  card?: string;
  free_drink?: string;
  course?: string;
  wifi?: string;
  parking?: string;
  barrier_free?: string;
  child?: string;
  tel?: string;
}

interface GourmetResponse {
  results?: {
    results_available?: number;
    shop?: HotpepperShop[];
    error?: { code: number; message: string }[];
  };
}

export interface HotpepperSearchParams {
  keyword: string;
  privateRoom?: boolean;
  nonSmoking?: boolean;
  lunch?: boolean;
  count?: number;
}

async function request(params: URLSearchParams): Promise<HotpepperShop[]> {
  const res = await fetchWithTimeout(`${ENDPOINT}?${params.toString()}`, { service: "hotpepper" });
  if (res.status === 429) {
    throw new ExternalApiError("hotpepper", "リクエスト数の上限に達しました。", 429, parseRetryAfter(res));
  }
  if (!res.ok) throw new ExternalApiError("hotpepper", "リクエストに失敗しました。", res.status);

  const data = (await res.json()) as GourmetResponse;
  // ホットペッパーはエラー時も200で返し、results.error に内容が入る
  if (data.results?.error?.length) {
    const code = data.results.error[0].code;
    const reason = code === 2000 ? "APIキーが無効です。" : "検索条件が受け付けられませんでした。";
    throw new ExternalApiError("hotpepper", reason, code);
  }
  return data.results?.shop ?? [];
}

/** キーワード（エリア名＋ジャンルなど）で店舗を検索する */
export async function searchHotpepperShops(apiKey: string, query: HotpepperSearchParams): Promise<HotpepperShop[]> {
  const params = new URLSearchParams({
    key: apiKey,
    format: "json",
    keyword: query.keyword,
    count: String(query.count ?? 20),
  });
  // 必須条件は検索の段階で絞り込む（1 = 条件あり）
  if (query.privateRoom) params.set("private_room", "1");
  if (query.nonSmoking) params.set("non_smoking", "1");
  if (query.lunch) params.set("lunch", "1");
  // キャッシュのキーは検索条件だけで作る（APIキーを含めない）
  return guardedCall("hotpepper", `search:${JSON.stringify(query)}`, CACHE_TTL_MS, () => request(params));
}

/** 店舗IDで1件取得する */
export async function getHotpepperShopById(apiKey: string, id: string): Promise<HotpepperShop | null> {
  const params = new URLSearchParams({ key: apiKey, format: "json", id });
  const shops = await guardedCall("hotpepper", `id:${id}`, CACHE_TTL_MS, () => request(params));
  return shops[0] ?? null;
}

/** ホットペッパーの店舗IDの形式（例：J001234567） */
export function isValidHotpepperId(id: string): boolean {
  return /^J\d{6,12}$/.test(id);
}
