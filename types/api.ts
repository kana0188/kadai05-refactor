/**
 * Route Handler（/api/...）とフロントエンドの間でやり取りするデータの型
 *
 * フロントエンドは外部APIのレスポンスを直接受け取りません。
 * サーバー側で整形したこの型のデータだけを受け取ります。
 */
import type { Restaurant } from "./restaurant";
import type { Axis, PreferenceSelection, SearchInput } from "./search";

/** 動作モード */
export type ApiMode = "mock" | "live";

/** 外部サービスの状態（画面上部で「どのサービスが使えたか」を表示する） */
export interface ServiceStatus {
  /** サービスの識別子（例："hotpepper"）。外部APIが増えても型を変えずに済むよう文字列にしている */
  service: string;
  label: string;
  state: "mock" | "ok" | "missing-key" | "error" | "skipped";
  message?: string;
  /** 回数の上限で一時停止しているとき、再開までのおおよその秒数 */
  retryAfterSec?: number;
}

/** 条件の確認結果 */
export type ConditionStatus = "met" | "unmet" | "unknown";

export interface ConditionCheck {
  key: string;
  label: string;
  status: ConditionStatus;
  /** must＝必須条件 / want＝できれば / basic＝予算や時間帯などの基本条件 */
  level: "must" | "want" | "basic";
  detail?: string;
}

/** 評価軸ごとのスコア内訳（モックモードのみ） */
export interface ScoreBreakdown {
  axis: Axis;
  label: string;
  weight: number; // 0〜1
  score: number; // 0〜100
}

/** 1店舗分の推薦結果 */
export interface Recommendation {
  rank: number;
  restaurant: Restaurant;
  /** シーン適合度（0〜100）。ライブモードでは常に null（根拠のない数値を出さないため） */
  matchScore: number | null;
  breakdown: ScoreBreakdown[] | null;
  conditions: ConditionCheck[];
  reasons: string[];
  cautions: string[];
  /** 確認できなかった項目の一覧 */
  unverified: string[];
}

/** 解釈済みの検索条件のうち、画面表示に必要な部分 */
export interface QuerySummary {
  input: SearchInput;
  preferences: PreferenceSelection[];
  keywords: string[];
  criteriaSummary: string;
  interpretedNotes: string[];
  interpretedBy: { id: string; label: string };
  weights: { axis: Axis; label: string; weight: number }[];
}

export type SearchStatus =
  | "ok" // 結果あり
  | "no-results" // 条件に合う店舗なし
  | "unsupported-area" // モック：デモデータのないエリア
  | "unavailable"; // ライブ：利用できる店舗APIがない

export interface SearchResponse {
  mode: ApiMode;
  status: SearchStatus;
  message?: string;
  query: QuerySummary;
  results: Recommendation[];
  services: ServiceStatus[];
  /** モックモードで検索できるエリア（unsupported-area のときの案内用） */
  supportedAreas?: string[];
  /** 回数の上限で検索できなかったとき、再試行できるまでのおおよその秒数 */
  retryAfterSec?: number;
}

export interface RestaurantDetailResponse {
  mode: ApiMode;
  restaurant: Restaurant;
  /** 検索条件付きで開いた場合のみ、その条件での評価が入る */
  evaluation: Recommendation | null;
  services: ServiceStatus[];
}

export interface ApiErrorResponse {
  error: string;
  details?: string[];
  /** 429 のとき、再試行できるまでの秒数 */
  retryAfterSec?: number;
}
