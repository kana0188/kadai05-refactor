/**
 * 組み立て役（コンポジションルート。サーバー専用）
 *
 * 環境変数を読み、「どの外部APIのアダプターを使うか」を決めて、
 * ビジネスロジック（lib/core/restaurantService.ts）に渡します。
 * モックモードとライブモードの切り替えも、ここで渡すものを変えるだけです。
 *
 * 外部APIを変更・追加するときに修正するのは、
 *   1. lib/adapters/ に、インターフェイス（lib/core/ports.ts）を実装したアダプターを作る
 *   2. このファイルで、そのアダプターを渡す
 * の2か所だけで、ビジネスロジックと画面の修正は不要です。
 */
import { createGooglePhotoResolver, createGooglePlacesSource } from "@/lib/adapters/googlePlacesSource";
import { createHotpepperSource } from "@/lib/adapters/hotpepperSource";
import { createGeminiInterpreter, createRuleInterpreter } from "@/lib/adapters/interpreters";
import { createMockSource } from "@/lib/adapters/mockSource";
import { getServerConfig, type ServerConfig } from "@/lib/config";
import type { PhotoResolver, RestaurantServiceDeps, RestaurantSource } from "@/lib/core/ports";
import { createRestaurantService, type RestaurantService } from "@/lib/core/restaurantService";
import { describeError } from "@/lib/services/http";
import type { ServiceStatus } from "@/types/api";

/** 画面の状態表示に使う、外部サービスの一覧 */
const SERVICES = [
  { id: "google", label: "Google Places" },
  { id: "hotpepper", label: "ホットペッパーグルメ" },
  { id: "gemini", label: "Gemini" },
] as const;
type ServiceId = (typeof SERVICES)[number]["id"];

const labelOf = (id: ServiceId) => SERVICES.find((s) => s.id === id)!.label;

/** ログにはサービス名とメッセージだけを出す（APIキーやURLを出さない） */
const logError = (serviceId: string, error: unknown) =>
  console.error(`[scene] external api error (${serviceId}): ${describeError(error)}`);

/** 設定から、ビジネスロジックに渡すもの一式を作る */
export function buildDeps(config: ServerConfig): RestaurantServiceDeps {
  const fallbackInterpreter = createRuleInterpreter();

  if (config.mode === "mock") {
    return {
      mode: "mock",
      sources: [createMockSource()],
      interpreter: null,
      fallbackInterpreter,
      staticStatuses: SERVICES.map((s) => ({
        service: s.id,
        label: s.label,
        state: "mock",
        message: "デモモードのため通信していません",
      })),
      logError,
    };
  }

  // ライブモード：APIキーが設定されているものだけを使う（並び順 = 統合時に優先する順）
  const sources: RestaurantSource[] = [];
  const staticStatuses: ServiceStatus[] = [];
  const missing = (id: ServiceId): ServiceStatus => ({
    service: id,
    label: labelOf(id),
    state: "missing-key",
    message: "APIキーが設定されていません",
  });

  if (config.hotpepperApiKey) sources.push(createHotpepperSource(config.hotpepperApiKey));
  else staticStatuses.push(missing("hotpepper"));
  if (config.googlePlacesApiKey) sources.push(createGooglePlacesSource(config.googlePlacesApiKey));
  else staticStatuses.push(missing("google"));
  if (!config.geminiApiKey) staticStatuses.push(missing("gemini"));

  return {
    mode: "live",
    sources,
    interpreter: config.geminiApiKey ? createGeminiInterpreter(config.geminiApiKey, config.geminiModel) : null,
    fallbackInterpreter,
    staticStatuses,
    logError,
  };
}

/** Route Handler から使う：設定に合わせて組み立てた店舗サービス */
export function getRestaurantService(): RestaurantService {
  // 環境変数はリクエストごとに読む（Vercel で設定を変えたときに反映されるように）
  return createRestaurantService(buildDeps(getServerConfig()));
}

/** 写真の中継（/api/photos）用。使えない設定なら null */
export function getPhotoResolver(): PhotoResolver | null {
  const config = getServerConfig();
  return config.mode === "live" && config.googlePlacesApiKey ? createGooglePhotoResolver(config.googlePlacesApiKey) : null;
}

/** 画面上部のモード表示用 */
export function getModeInfo(): { mode: ServerConfig["mode"]; missing: string[] } {
  const config = getServerConfig();
  const missing: string[] = [];
  if (config.mode === "live") {
    if (!config.googlePlacesApiKey) missing.push(labelOf("google"));
    if (!config.hotpepperApiKey) missing.push(labelOf("hotpepper"));
    if (!config.geminiApiKey) missing.push(labelOf("gemini"));
  }
  return { mode: config.mode, missing };
}
