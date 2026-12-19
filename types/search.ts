/**
 * 検索条件に関する型定義
 *
 * 「ユーザーが画面で入力した値（SearchInput）」と
 * 「それを解釈して検索・評価に使える形にした値（StructuredQuery）」を分けて定義しています。
 */

/** 利用シーンのID（data/scenes.ts で表示名や説明を定義） */
export type SceneId =
  | "business"
  | "gratitude"
  | "first-meeting"
  | "date"
  | "friends"
  | "girls"
  | "anniversary"
  | "family"
  | "solo"
  | "travel"
  | "meeting"
  | "other";

/** 時間帯 */
export type TimeSlot = "lunch" | "dinner" | "cafe" | "any";

/** 一人あたりの予算の上限（円）。null は「指定なし」 */
export type BudgetMax = 3000 | 5000 | 8000 | 10000 | 15000 | 20000 | 30000 | null;

/** 重視する条件のID（data/preferences.ts で表示名を定義） */
export type PreferenceId =
  | "calm"
  | "conversation"
  | "food"
  | "service"
  | "private-room"
  | "luxury"
  | "stylish"
  | "special"
  | "casual"
  | "access"
  | "local"
  | "solo-friendly"
  | "non-smoking"
  | "view"
  | "relaxed";

/** 条件の重要度：必須（must）か、できれば（want）か */
export type PreferenceLevel = "must" | "want";

export interface PreferenceSelection {
  id: PreferenceId;
  level: PreferenceLevel;
}

/** 画面のフォームから送られてくる検索条件 */
export interface SearchInput {
  scene: SceneId;
  area: string;
  date?: string; // YYYY-MM-DD（任意）
  timeSlot: TimeSlot;
  people: number;
  budgetMax: BudgetMax;
  preferences: PreferenceSelection[];
  freeText?: string;
}

/**
 * 評価軸（アプリ独自の評価観点）
 * モックデータでは各店舗がこの軸ごとに 1〜5 の架空の値を持ちます。
 */
export type Axis =
  | "conversation" // 会話のしやすさ
  | "atmosphere" // 空間・雰囲気
  | "service" // 接客
  | "food" // 料理
  | "access" // アクセス
  | "special" // 特別感・非日常感
  | "ease" // 入りやすさ・気軽さ
  | "comfort" // 居心地・ゆっくり過ごせる
  | "value"; // 予算に対する満足度

/** 評価軸ごとの重み（合計 1.0 になるように正規化して使う） */
export type AxisWeights = Partial<Record<Axis, number>>;

/**
 * 解釈済みの検索条件
 * Gemini（ライブモード）またはルールベース関数（モックモード）が生成します。
 */
export interface StructuredQuery {
  input: SearchInput;
  /** 必須条件・希望条件（フォーム入力＋自由記述の解釈結果を統合したもの） */
  preferences: PreferenceSelection[];
  /** 料理ジャンルなどの検索キーワード（例：「和食」「寿司」） */
  keywords: string[];
  /** シーン＋希望条件から算出した評価軸の重み */
  weights: AxisWeights;
  /** 画面に表示する「今回の選定基準」の説明文 */
  criteriaSummary: string;
  /** 自由記述から読み取れた内容（画面で「こう解釈しました」と表示する） */
  interpretedNotes: string[];
  /** 推薦理由の文中に入れる、今回のシーンを表すフレーズ */
  scenePhrase: string;
  /** 解釈を行ったもの（例：{ id: "gemini", label: "Gemini による解釈" }） */
  interpretedBy: { id: string; label: string };
}

/**
 * 自由記述の解釈結果
 * Gemini（ライブ）とルールベース関数（モック）は、どちらもこの形で結果を返します。
 * 返す形を揃えておくことで、呼び出し側はどちらが解釈したかを気にせずに済みます。
 */
export interface FreeTextInterpretation {
  preferences: PreferenceSelection[];
  keywords: string[];
  /** 自由記述から読み取った予算の上限（読み取れなければ null） */
  budgetMax: BudgetMax;
  notes: string[];
  /** 推薦理由の文中に入れる、今回のシーンを表すフレーズ（例：「落ち着いて会話できる場所を探している今回のシーン」） */
  scenePhrase?: string;
}
