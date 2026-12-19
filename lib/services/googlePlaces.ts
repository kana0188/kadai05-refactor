/**
 * Google Places API（New）との通信（サーバー専用）
 *
 * 公式ドキュメント：https://developers.google.com/maps/documentation/places/web-service/overview
 *
 * ポイント
 * - APIキーはリクエストヘッダー「X-Goog-Api-Key」で送ります（URLに含めないのでログに残りにくい）
 * - 「X-Goog-FieldMask」で必要な項目だけを指定します。
 *   指定した項目によって料金（SKU）が変わるため、使わない項目は取得しません。
 * - 写真は、APIキーをブラウザに渡さないよう /api/photos 経由で表示します。
 */
// Google の結果は利用規約上キャッシュしない（ttl = 0）。同時に来た同じ問い合わせの統合と、回数の上限だけを行う
import { guardedCall, parseRetryAfter } from "./guard";
import { ExternalApiError, fetchWithTimeout } from "./http";

const BASE_URL = "https://places.googleapis.com/v1";

/** 検索・詳細で共通して取得する項目（Text Search では先頭に "places." を付ける） */
const PLACE_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
  "rating",
  "userRatingCount",
  "priceLevel",
  "priceRange",
  "googleMapsUri",
  "websiteUri",
  "photos",
  "regularOpeningHours.weekdayDescriptions",
  "primaryTypeDisplayName",
  "nationalPhoneNumber",
];

// ── レスポンスの型（使う項目だけを定義） ──

export interface GoogleMoney {
  currencyCode?: string;
  units?: string;
}

export interface GooglePhoto {
  name: string; // 例：places/ChIJ.../photos/AUc...
  widthPx?: number;
  heightPx?: number;
  authorAttributions?: { displayName?: string; uri?: string }[];
}

export interface GooglePlace {
  id: string;
  displayName?: { text: string; languageCode?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string; // 例：PRICE_LEVEL_EXPENSIVE
  priceRange?: { startPrice?: GoogleMoney; endPrice?: GoogleMoney };
  googleMapsUri?: string;
  websiteUri?: string;
  photos?: GooglePhoto[];
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  primaryTypeDisplayName?: { text: string };
  nationalPhoneNumber?: string;
}

interface TextSearchResponse {
  places?: GooglePlace[];
}

async function handleError(res: Response): Promise<never> {
  // エラー本文にはキーは含まれないが、念のため status のみを利用する
  const reason =
    res.status === 400 || res.status === 401 || res.status === 403
      ? "APIキーが無効か、Places API（New）が有効になっていない可能性があります。"
      : res.status === 429
        ? "リクエスト数の上限に達しました。"
        : "リクエストに失敗しました。";
  throw new ExternalApiError("google", reason, res.status, res.status === 429 ? parseRetryAfter(res) : undefined);
}

/**
 * Text Search：「札幌 個室 和食」のような文章で店舗を検索する
 * https://developers.google.com/maps/documentation/places/web-service/text-search
 */
export async function searchPlacesByText(apiKey: string, textQuery: string): Promise<GooglePlace[]> {
  return guardedCall("google", `search:${textQuery}`, 0, () => fetchTextSearch(apiKey, textQuery));
}

async function fetchTextSearch(apiKey: string, textQuery: string): Promise<GooglePlace[]> {
  const res = await fetchWithTimeout(`${BASE_URL}/places:searchText`, {
    service: "google",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": PLACE_FIELDS.map((f) => `places.${f}`).join(","),
    },
    body: JSON.stringify({
      textQuery,
      languageCode: "ja",
      regionCode: "JP",
      pageSize: 10, // 最終的に3店舗まで絞るため、候補は10件で十分
    }),
  });
  if (!res.ok) await handleError(res);
  const data = (await res.json()) as TextSearchResponse;
  return data.places ?? [];
}

/**
 * Place Details：店舗IDから詳細情報を取得する
 * https://developers.google.com/maps/documentation/places/web-service/place-details
 */
export async function getPlaceDetails(apiKey: string, placeId: string): Promise<GooglePlace | null> {
  return guardedCall("google", `details:${placeId}`, 0, () => fetchPlaceDetails(apiKey, placeId));
}

async function fetchPlaceDetails(apiKey: string, placeId: string): Promise<GooglePlace | null> {
  const res = await fetchWithTimeout(`${BASE_URL}/places/${encodeURIComponent(placeId)}?languageCode=ja`, {
    service: "google",
    headers: {
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": PLACE_FIELDS.join(","),
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) await handleError(res);
  return (await res.json()) as GooglePlace;
}

/**
 * Place Photos：写真の名前から、表示用の画像URLを取得する
 * skipHttpRedirect=true を付けると、画像そのものではなく画像URL（photoUri）がJSONで返ります。
 * photoUri にはAPIキーが含まれないため、ブラウザに渡しても安全です。
 * https://developers.google.com/maps/documentation/places/web-service/place-photos
 */
export async function getPhotoUri(apiKey: string, photoName: string, maxWidthPx = 1200): Promise<string | null> {
  return guardedCall("google", `photo:${photoName}:${maxWidthPx}`, 0, () => fetchPhotoUri(apiKey, photoName, maxWidthPx));
}

async function fetchPhotoUri(apiKey: string, photoName: string, maxWidthPx: number): Promise<string | null> {
  const url = `${BASE_URL}/${photoName}/media?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true`;
  const res = await fetchWithTimeout(url, {
    service: "google",
    headers: { "X-Goog-Api-Key": apiKey },
  });
  if (!res.ok) await handleError(res);
  const data = (await res.json()) as { photoUri?: string };
  return data.photoUri ?? null;
}

/** /api/photos に渡される写真名が正しい形式か確認する（任意のURLへアクセスさせないため） */
export function isValidPhotoName(name: string): boolean {
  return /^places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+$/.test(name);
}
