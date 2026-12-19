/**
 * 店舗検索・詳細取得の「窓口」となるサービス（サーバー専用）
 *
 * Route Handler（app/api/...）はこのファイルの関数だけを呼び出します。
 * モックモードとライブモードの切り替えは、すべてこのファイルの中で行います。
 * そのため、画面（UI）側はどちらのモードで動いているかを気にする必要がありません。
 *
 *   ブラウザ ──fetch──▶ /api/search（Route Handler）
 *                         └▶ searchRestaurants()  ← このファイル
 *                               ├ mock：mock.ts の架空データ＋ルールベース解釈
 *                               └ live：gemini.ts / hotpepper.ts / googlePlaces.ts
 *                         ◀── 整形済みの SearchResponse（JSON）
 */
import { getServerConfig, type ServerConfig } from "@/lib/config";
import { buildStructuredQuery, toQuerySummary } from "@/lib/matching/buildQuery";
import { mergeCandidates, mergePair } from "@/lib/matching/deduplicate";
import { normalizeGooglePlace, normalizeHotpepperShop } from "@/lib/matching/normalize";
import { evaluateRestaurant, recommend } from "@/lib/matching/recommend";
import type { RestaurantDetailResponse, SearchResponse, ServiceStatus } from "@/types/api";
import type { Restaurant } from "@/types/restaurant";
import type { FreeTextInterpretation, SearchInput, StructuredQuery } from "@/types/search";
import { interpretWithGemini } from "./gemini";
import { getPlaceDetails, searchPlacesByText } from "./googlePlaces";
import { getHotpepperShopById, isValidHotpepperId, searchHotpepperShops } from "./hotpepper";
import { describeError, ExternalApiError } from "./http";
import {
  findMockRestaurantsByArea,
  getMockRestaurantById,
  getMockSupportedAreas,
  interpretFreeTextWithRules,
} from "./mock";

const LABELS = { google: "Google Places", hotpepper: "ホットペッパーグルメ", gemini: "Gemini" } as const;

function mockStatuses(): ServiceStatus[] {
  return (["google", "hotpepper", "gemini"] as const).map((service) => ({
    service,
    label: LABELS[service],
    state: "mock",
    message: "デモモードのため通信していません",
  }));
}

function missingKey(service: ServiceStatus["service"]): ServiceStatus {
  return { service, label: LABELS[service], state: "missing-key", message: "APIキーが設定されていません" };
}

function errorStatus(service: ServiceStatus["service"], error: unknown): ServiceStatus {
  // サーバーのログには原因を残す（APIキーやURLは含めない）
  console.error(`[scene] external api error: ${describeError(error)}`);
  if (isRateLimit(error)) {
    return {
      service,
      label: LABELS[service],
      state: "error",
      message: "利用回数の上限に達したため、一時的に使用を控えています",
      retryAfterSec: retryAfterOf(error),
    };
  }
  return { service, label: LABELS[service], state: "error", message: "現在、情報を取得できません" };
}

/** 外部APIの回数上限（429）によるエラーかどうか */
function isRateLimit(error: unknown): error is ExternalApiError {
  return error instanceof ExternalApiError && error.status === 429;
}

function retryAfterOf(error: ExternalApiError): number {
  return error.retryAfterSec ?? 60;
}

// ─────────────────────────────────────────────
// 自由記述の解釈
// ─────────────────────────────────────────────

async function interpret(
  input: SearchInput,
  config: ServerConfig,
): Promise<{ query: StructuredQuery; status: ServiceStatus | null }> {
  const rules = (): FreeTextInterpretation => interpretFreeTextWithRules(input.freeText);

  if (config.mode === "mock") {
    return { query: buildStructuredQuery(input, rules(), "rules"), status: null };
  }
  // 自由記述がなければ Gemini を呼ばない（不要なリクエストを減らす）
  if (!input.freeText) {
    return {
      query: buildStructuredQuery(input, rules(), "rules"),
      status: { service: "gemini", label: LABELS.gemini, state: "skipped", message: "自由記述がないため使用していません" },
    };
  }
  if (!config.geminiApiKey) {
    return { query: buildStructuredQuery(input, rules(), "rules"), status: missingKey("gemini") };
  }
  try {
    const result = await interpretWithGemini(config.geminiApiKey, config.geminiModel, input);
    return { query: buildStructuredQuery(input, result, "gemini"), status: { service: "gemini", label: LABELS.gemini, state: "ok" } };
  } catch (error) {
    // Gemini が使えなくても、ルールベースの解釈で検索を続ける
    return { query: buildStructuredQuery(input, rules(), "rules"), status: errorStatus("gemini", error) };
  }
}

// ─────────────────────────────────────────────
// 検索
// ─────────────────────────────────────────────

export async function searchRestaurants(input: SearchInput): Promise<SearchResponse> {
  const config = getServerConfig();
  return config.mode === "mock" ? searchMock(input, config) : searchLive(input, config);
}

async function searchMock(input: SearchInput, config: ServerConfig): Promise<SearchResponse> {
  const { query } = await interpret(input, config);
  const base = { mode: "mock" as const, query: toQuerySummary(query), services: mockStatuses() };

  const candidates = findMockRestaurantsByArea(input.area);
  if (candidates.length === 0) {
    // デモデータのないエリアでは、無関係な店舗を表示しない
    return {
      ...base,
      status: "unsupported-area",
      results: [],
      supportedAreas: getMockSupportedAreas(),
      message: `「${input.area}」のデモデータはご用意していません。`,
    };
  }
  const results = recommend(candidates, query, "mock");
  return { ...base, status: results.length > 0 ? "ok" : "no-results", results };
}

async function searchLive(input: SearchInput, config: ServerConfig): Promise<SearchResponse> {
  const { query, status: geminiStatus } = await interpret(input, config);
  const services: ServiceStatus[] = [];
  const must = (id: string) => query.preferences.some((p) => p.id === id && p.level === "must");
  const keyword = query.keywords[0] ?? (input.timeSlot === "cafe" ? "カフェ" : "");

  // ホットペッパーと Google を「同時に」問い合わせる（待ち時間を短くするため）
  const [hp, gp] = await Promise.allSettled([
    config.hotpepperApiKey
      ? searchHotpepperShops(config.hotpepperApiKey, {
          keyword: [input.area, keyword].filter(Boolean).join(" "),
          privateRoom: must("private-room"),
          nonSmoking: must("non-smoking"),
          lunch: input.timeSlot === "lunch",
          count: 20,
        })
      : Promise.resolve(null),
    config.googlePlacesApiKey
      ? searchPlacesByText(
          config.googlePlacesApiKey,
          [input.area, ...query.keywords, input.timeSlot === "cafe" ? "カフェ" : "レストラン"].join(" "),
        )
      : Promise.resolve(null),
  ]);

  let hpRestaurants: Restaurant[] = [];
  if (!config.hotpepperApiKey) services.push(missingKey("hotpepper"));
  else if (hp.status === "rejected") services.push(errorStatus("hotpepper", hp.reason));
  else {
    hpRestaurants = (hp.value ?? []).map(normalizeHotpepperShop);
    services.push({ service: "hotpepper", label: LABELS.hotpepper, state: "ok" });
  }

  let gpRestaurants: Restaurant[] = [];
  if (!config.googlePlacesApiKey) services.push(missingKey("google"));
  else if (gp.status === "rejected") services.push(errorStatus("google", gp.reason));
  else {
    gpRestaurants = (gp.value ?? []).map(normalizeGooglePlace);
    services.push({ service: "google", label: LABELS.google, state: "ok" });
  }
  if (geminiStatus) services.push(geminiStatus);

  const base = { mode: "live" as const, query: toQuerySummary(query), services };
  const anyStoreApiWorked = services.some((s) => (s.service === "google" || s.service === "hotpepper") && s.state === "ok");

  if (!anyStoreApiWorked) {
    const noKeys = !config.hotpepperApiKey && !config.googlePlacesApiKey;
    // 回数の上限で止まっている場合は、何秒後に再開できるかを伝える
    const waits = services.filter((s) => s.retryAfterSec).map((s) => s.retryAfterSec as number);
    const retryAfterSec = waits.length > 0 ? Math.min(...waits) : undefined;
    return {
      ...base,
      status: "unavailable",
      results: [],
      retryAfterSec,
      message: noKeys
        ? "店舗情報APIのキーが設定されていないため、実在店舗を検索できません。"
        : retryAfterSec
          ? `アクセスが集中しているため、店舗情報の取得を一時的に控えています。${retryAfterSec}秒ほど待ってからお試しください。`
          : "現在、店舗情報を取得できません。時間をおいて再度お試しください。",
    };
  }

  const candidates = mergeCandidates(hpRestaurants, gpRestaurants);
  const results = recommend(candidates, query, "live");
  const partialError = services.some((s) => s.state === "error");
  return {
    ...base,
    status: results.length > 0 ? "ok" : "no-results",
    results,
    message: partialError ? "現在、一部の店舗情報を取得できません。取得できた情報のみ表示しています。" : undefined,
  };
}

// ─────────────────────────────────────────────
// 詳細
// ─────────────────────────────────────────────

export type DetailResult =
  | { ok: true; data: RestaurantDetailResponse }
  | { ok: false; status: number; error: string };

/** アプリ内IDを、サービスごとのIDに分解する（例：hp-J000~gp-ChIJ → { hp: "J000", gp: "ChIJ" }） */
export function parseRestaurantId(id: string): { mock?: string; hp?: string; gp?: string } | null {
  if (/^mock-\d{3}$/.test(id)) return { mock: id };
  const parts = id.split("~");
  const result: { hp?: string; gp?: string } = {};
  for (const part of parts) {
    if (part.startsWith("hp-") && isValidHotpepperId(part.slice(3))) result.hp = part.slice(3);
    else if (part.startsWith("gp-") && /^[A-Za-z0-9_-]{10,300}$/.test(part.slice(3))) result.gp = part.slice(3);
    else return null;
  }
  return result.hp || result.gp ? result : null;
}

export async function getRestaurantDetail(id: string, input: SearchInput | null): Promise<DetailResult> {
  const config = getServerConfig();
  const parsed = parseRestaurantId(id);
  if (!parsed) return { ok: false, status: 400, error: "店舗IDの形式が正しくありません。" };

  const evaluate = async (r: Restaurant) => {
    if (!input) return null;
    // 詳細ページでは Gemini を呼ばず、ルールベースで条件を構造化する（リクエスト数を抑える）
    const query = buildStructuredQuery(input, interpretFreeTextWithRules(input.freeText), "rules");
    const ev = evaluateRestaurant(r, query, config.mode);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { excluded, sortKey, ...rest } = ev;
    return { ...rest, rank: 0 };
  };

  // ── モック ──
  if (parsed.mock) {
    if (config.mode !== "mock") {
      return { ok: false, status: 404, error: "デモ用の架空店舗は、ライブモードでは表示できません。" };
    }
    const r = getMockRestaurantById(parsed.mock);
    if (!r) return { ok: false, status: 404, error: "店舗が見つかりませんでした。" };
    return { ok: true, data: { mode: "mock", restaurant: r, evaluation: await evaluate(r), services: mockStatuses() } };
  }

  // ── ライブ ──
  if (config.mode !== "live") {
    return { ok: false, status: 404, error: "この店舗はライブモードでのみ表示できます（現在はデモモードです）。" };
  }

  const services: ServiceStatus[] = [];
  const [hp, gp] = await Promise.allSettled([
    parsed.hp && config.hotpepperApiKey ? getHotpepperShopById(config.hotpepperApiKey, parsed.hp) : Promise.resolve(null),
    parsed.gp && config.googlePlacesApiKey ? getPlaceDetails(config.googlePlacesApiKey, parsed.gp) : Promise.resolve(null),
  ]);

  let hpR: Restaurant | null = null;
  if (parsed.hp) {
    if (!config.hotpepperApiKey) services.push(missingKey("hotpepper"));
    else if (hp.status === "rejected") services.push(errorStatus("hotpepper", hp.reason));
    else {
      hpR = hp.value ? normalizeHotpepperShop(hp.value) : null;
      services.push({ service: "hotpepper", label: LABELS.hotpepper, state: "ok" });
    }
  }
  let gpR: Restaurant | null = null;
  if (parsed.gp) {
    if (!config.googlePlacesApiKey) services.push(missingKey("google"));
    else if (gp.status === "rejected") services.push(errorStatus("google", gp.reason));
    else {
      gpR = gp.value ? normalizeGooglePlace(gp.value) : null;
      services.push({ service: "google", label: LABELS.google, state: "ok" });
    }
  }

  // 検索時に照合済みの組なので、両方取得できた場合はそのまま統合する
  const restaurant = hpR && gpR ? mergePair(hpR, gpR) : (hpR ?? gpR);
  if (!restaurant) {
    const failed = services.some((s) => s.state !== "ok");
    return failed
      ? { ok: false, status: 503, error: "現在、店舗情報を取得できません。" }
      : { ok: false, status: 404, error: "店舗が見つかりませんでした。" };
  }
  return { ok: true, data: { mode: "live", restaurant, evaluation: await evaluate(restaurant), services } };
}

/** 画面上部のモード表示用 */
export function getModeInfo(): { mode: ServerConfig["mode"]; missing: string[] } {
  const config = getServerConfig();
  const missing: string[] = [];
  if (config.mode === "live") {
    if (!config.googlePlacesApiKey) missing.push(LABELS.google);
    if (!config.hotpepperApiKey) missing.push(LABELS.hotpepper);
    if (!config.geminiApiKey) missing.push(LABELS.gemini);
  }
  return { mode: config.mode, missing };
}
