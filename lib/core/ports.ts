/**
 * ビジネスロジックが外部サービスに求める「インターフェイス（ポート）」
 *
 * ビジネスロジック（lib/core・lib/matching）は、このファイルの型だけを知っています。
 * ホットペッパー・Google Places・Gemini などの具体的なAPIは知りません。
 *
 *   ビジネスロジック ──使う──▶ インターフェイス（このファイル）
 *                                    ▲
 *                                    │ 実装する
 *   アダプター（lib/adapters）：ホットペッパー版・Google版・Gemini版・デモ版 …
 *
 * 外部APIが変わったり増えたりしたときは、このインターフェイスを実装したアダプターを
 * 作り、組み立て役（lib/container.ts）で渡すものを差し替えるだけで済みます。
 * ビジネスロジック側の修正は不要です。
 */
import type { ApiMode, ServiceStatus } from "@/types/api";
import type { Restaurant } from "@/types/restaurant";
import type { FreeTextInterpretation, SearchInput, StructuredQuery } from "@/types/search";

/** 店舗データの取得元（例：ホットペッパー、Google Places、デモデータ） */
export interface RestaurantSource {
  /** サービスの識別子（画面の状態表示などに使う。例："hotpepper"） */
  readonly id: string;
  /** 画面に表示する名前（例："ホットペッパーグルメ"） */
  readonly label: string;
  /**
   * アプリ内の店舗IDの接頭辞（例："hp" → "hp-J000123"）。
   * 店舗の Restaurant.id は必ず `${idPrefix}-${取得元のID}` の形にすること。
   */
  readonly idPrefix: string;
  /** デモ用の取得元なら true（通信しないため、状態表示に含めない） */
  readonly isDemo?: boolean;

  /** 検索条件に合いそうな店舗を探し、アプリ共通の Restaurant 型にそろえて返す */
  search(query: StructuredQuery): Promise<Restaurant[]>;
  /** 取得元のIDで1件取得する（見つからなければ null） */
  getById(externalId: string): Promise<Restaurant | null>;
  /** 取得元のIDとして正しい形式か（不正なIDで外部APIを呼ばないため） */
  isValidId(externalId: string): boolean;

  /**
   * （任意）検索できるエリアが限られている取得元のみ実装する。
   * すべての取得元が「対象外」と答えたエリアは、unsupported-area として案内する。
   */
  coversArea?(area: string): boolean;
  supportedAreas?(): string[];
}

/** 自由記述（「静かな個室がいい」など）を検索条件に変換するもの（例：Gemini、ルールベース） */
export interface FreeTextInterpreter {
  /** 識別子（例："gemini"、"rules"）。結果画面で「何で解釈したか」の表示に使う */
  readonly id: string;
  readonly label: string;
  interpret(input: SearchInput): Promise<FreeTextInterpretation>;
}

/** 写真の名前から表示用URLを得るもの（APIキーをブラウザに出さないための中継に使う） */
export interface PhotoResolver {
  isValidName(name: string): boolean;
  resolve(name: string): Promise<string | null>;
}

/**
 * 店舗サービス（ビジネスロジック）に外から渡すもの一式
 * 「どの取得元を使うか」はここで決まり、ビジネスロジックはそれに従うだけです。
 */
export interface RestaurantServiceDeps {
  mode: ApiMode;
  /** 使える店舗データの取得元（優先する順。統合時は先頭の情報を優先する） */
  sources: RestaurantSource[];
  /** 自由記述を解釈するもの。null ならAIを使わない */
  interpreter: FreeTextInterpreter | null;
  /** interpreter が使えないときの代わり（ルールベース。外部APIを呼ばないこと） */
  fallbackInterpreter: FreeTextInterpreter;
  /** 呼び出さないサービスの状態（「APIキー未設定」「デモモード」など）。画面にそのまま表示する */
  staticStatuses: ServiceStatus[];
  /** エラーの記録方法（APIキーやURLを出力しないこと） */
  logError: (serviceId: string, error: unknown) => void;
}

/**
 * エラーから、画面に表示してよい理由を取り出す。
 * アダプターは、利用者に見せてよい理由（APIキーやURLを含まない文）を error.userMessage に入れる約束。
 * それ以外のエラーは中身を表示せず「原因不明」とする（秘密情報が漏れないようにするため）。
 */
export function userMessageOf(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const message = (error as { userMessage?: unknown }).userMessage;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "原因不明のエラーが発生しました。";
}

/**
 * 取得元が「呼び出し回数の上限（429）」で失敗したときに投げるエラーの約束事。
 * 例外オブジェクトに status: 429 があれば、retryAfterSec（待ち秒数）を読んで画面に伝える。
 */
export function rateLimitRetryAfter(error: unknown): number | null {
  if (typeof error !== "object" || error === null) return null;
  const e = error as { status?: unknown; retryAfterSec?: unknown };
  if (e.status !== 429) return null;
  return typeof e.retryAfterSec === "number" && e.retryAfterSec > 0 ? e.retryAfterSec : 60;
}
