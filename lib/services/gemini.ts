/**
 * Gemini API との通信（サーバー専用）
 *
 * 公式ドキュメント：https://ai.google.dev/gemini-api/docs
 *
 * 役割：ユーザーが自由記述した希望を読み取り、アプリが扱える「構造化された検索条件」に変換します。
 *
 * ポイント
 * - Gemini に送るのは「ユーザーの希望条件」と「アプリ独自の条件リスト」だけです。
 *   Google Places やホットペッパーから取得した店舗データは送りません
 *   （各APIの利用規約で許容されるか確認できるまで実装しないため）。
 * - responseMimeType と responseJsonSchema を指定し、JSON形式で返すよう依頼します。
 * - それでも想定外の値が返る可能性があるため、validateInterpretation() で必ず検証します。
 *   検証に失敗した場合は、呼び出し側でルールベースの解釈に切り替えます。
 */
import { ALLOWED_BUDGETS, PREFERENCES, PREFERENCE_IDS } from "@/data/options";
import { getScene } from "@/data/scenes";
import type { BudgetMax, FreeTextInterpretation, PreferenceId, SearchInput } from "@/types/search";
import { guardedCall, parseRetryAfter } from "./guard";
import { ExternalApiError, fetchWithTimeout } from "./http";

/** 同じ文章の解釈結果を使い回す時間（Gemini が生成した解釈なので、店舗データは含まれない） */
const CACHE_TTL_MS = 30 * 60_000;

const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

/** Gemini に返してほしいJSONの形（JSON Schema） */
const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    preferences: {
      type: "array",
      description: "ユーザーが重視している条件。idは指定リストの中からのみ選ぶ。",
      items: {
        type: "object",
        properties: {
          id: { type: "string", enum: PREFERENCE_IDS },
          level: { type: "string", enum: ["must", "want"] },
        },
        required: ["id", "level"],
      },
    },
    keywords: {
      type: "array",
      description: "店舗検索に使う料理ジャンルなどの短いキーワード（最大3つ）",
      items: { type: "string" },
    },
    budgetMax: {
      type: ["integer", "null"],
      description: "記述から読み取れる一人あたり予算の上限（円）。読み取れなければ null。",
    },
    notes: {
      type: "array",
      description: "解釈した内容を、ユーザーに見せる短い日本語で（最大5つ）",
      items: { type: "string" },
    },
    scenePhrase: {
      type: "string",
      description:
        "「〜今回のシーンでは」の前に入る短いフレーズ。例：「落ち着いて会話できる場所を探している」。40文字以内。",
    },
  },
  required: ["preferences", "keywords", "budgetMax", "notes", "scenePhrase"],
};

function buildPrompt(input: SearchInput): string {
  const scene = getScene(input.scene);
  const preferenceList = PREFERENCES.map(
    (p) => `- ${p.id}: ${p.label}${p.canBeRequired ? "（must 指定可）" : "（want のみ）"}`,
  ).join("\n");

  // 店舗データは含めず、ユーザーの入力とアプリの条件定義だけを渡す
  return [
    "あなたは飲食店選びを手伝うコンシェルジュです。",
    "ユーザーの希望を読み取り、指定されたJSON形式で検索条件に変換してください。",
    "店舗名を挙げたり、存在しない情報を推測したりしないでください。",
    "",
    `利用シーン: ${scene?.label ?? "その他"}`,
    `ユーザーの自由記述: ${input.freeText ?? "（なし）"}`,
    "",
    "選択できる条件ID:",
    preferenceList,
    "",
    "「必ず」「絶対」など強い表現がある場合のみ must とし、それ以外は want としてください。",
  ].join("\n");
}

interface GenerateContentResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

/**
 * Gemini が返したJSONを検証し、アプリで使える形に変換する
 * 想定外の値は捨て、使える部分だけを残します。全体が不正な場合は null を返します。
 */
export function validateInterpretation(raw: unknown): FreeTextInterpretation | null {
  if (typeof raw !== "object" || raw === null) return null;
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.preferences) || !Array.isArray(data.keywords) || !Array.isArray(data.notes)) {
    return null;
  }

  const preferences: FreeTextInterpretation["preferences"] = [];
  for (const item of data.preferences) {
    if (typeof item !== "object" || item === null) continue;
    const { id, level } = item as Record<string, unknown>;
    if (typeof id !== "string" || !(PREFERENCE_IDS as string[]).includes(id)) continue;
    const def = PREFERENCES.find((p) => p.id === id)!;
    if (preferences.some((p) => p.id === id)) continue;
    preferences.push({ id: id as PreferenceId, level: level === "must" && def.canBeRequired ? "must" : "want" });
  }

  const shortStrings = (arr: unknown[], max: number, maxLen: number) =>
    arr.filter((v): v is string => typeof v === "string" && v.trim() !== "").map((v) => v.trim().slice(0, maxLen)).slice(0, max);

  // 予算は、フォームの選択肢のうち「その金額以上で最も近いもの」に丸める
  let budgetMax: BudgetMax = null;
  if (typeof data.budgetMax === "number" && data.budgetMax > 0) {
    const amount = data.budgetMax;
    budgetMax =
      ALLOWED_BUDGETS.filter((b): b is Exclude<BudgetMax, null> => b !== null)
        .sort((a, b) => a - b)
        .find((b) => b >= amount) ?? null;
  }

  const scenePhrase =
    typeof data.scenePhrase === "string" && data.scenePhrase.trim().length > 0 && data.scenePhrase.length <= 40
      ? data.scenePhrase.trim()
      : undefined;

  return {
    preferences,
    keywords: shortStrings(data.keywords, 3, 15),
    budgetMax,
    notes: shortStrings(data.notes, 5, 40),
    scenePhrase,
  };
}

/**
 * 自由記述を Gemini で解釈する
 * 失敗時は ExternalApiError を投げます（呼び出し側でルールベースに切り替える）。
 */
export async function interpretWithGemini(
  apiKey: string,
  model: string,
  input: SearchInput,
): Promise<FreeTextInterpretation> {
  // モデル名はURLの一部になるため、想定外の文字が入らないよう検証する
  if (!/^[a-zA-Z0-9.\-]+$/.test(model)) {
    throw new ExternalApiError("gemini", "GEMINI_MODEL の形式が正しくありません。");
  }
  // 同じ文章・同じ条件なら、前回の解釈を使い回す（キャッシュのキーには APIキーを含めない）
  const prompt = buildPrompt(input);
  return guardedCall("gemini", `${model}:${prompt}`, CACHE_TTL_MS, () => requestGemini(apiKey, model, prompt));
}

async function requestGemini(apiKey: string, model: string, prompt: string): Promise<FreeTextInterpretation> {
  const res = await fetchWithTimeout(`${BASE_URL}/${model}:generateContent`, {
    service: "gemini",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey, // キーはヘッダーで送る
    },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseJsonSchema: RESPONSE_SCHEMA,
        temperature: 0.2, // 解釈のぶれを小さくする
      },
    }),
  });

  if (!res.ok) {
    const reason =
      res.status === 400 || res.status === 404
        ? "APIキー・モデル名・リクエスト形式のいずれかが正しくありません。"
        : res.status === 401 || res.status === 403
          ? "APIキーが無効です。"
          : res.status === 429
            ? "リクエスト数の上限に達しました。"
            : "リクエストに失敗しました。";
    throw new ExternalApiError("gemini", reason, res.status, res.status === 429 ? parseRetryAfter(res) : undefined);
  }

  const data = (await res.json()) as GenerateContentResponse;
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new ExternalApiError("gemini", "応答が空でした。");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ExternalApiError("gemini", "応答がJSON形式ではありませんでした。");
  }
  const validated = validateInterpretation(parsed);
  if (!validated) throw new ExternalApiError("gemini", "応答が想定した形式ではありませんでした。");
  return validated;
}
