/**
 * 店舗検索・詳細取得のビジネスロジック（サーバー専用）
 *
 * このファイルは、外部APIの種類（ホットペッパー・Google・Gemini など）を一切知りません。
 * 使う取得元や解釈エンジンは、すべて引数 deps（lib/core/ports.ts のインターフェイス）として
 * 外から受け取ります。何を渡すかは組み立て役の lib/container.ts が決めます。
 *
 *   Route Handler ──▶ lib/container.ts（組み立て）
 *                        └▶ createRestaurantService(deps) ← このファイル
 *                              ├ deps.sources     … 店舗データの取得元（何個でもよい）
 *                              ├ deps.interpreter … 自由記述の解釈（AI。なくてもよい）
 *                              └ lib/matching     … 照合・評価・並べ替え（外部APIに依存しない）
 *
 * そのため、外部APIが変わっても、このファイルと lib/matching の修正は不要です。
 */
import { buildStructuredQuery, toQuerySummary } from "@/lib/matching/buildQuery";
import { mergeCandidates, mergePair } from "@/lib/matching/deduplicate";
import { evaluateRestaurant, recommend } from "@/lib/matching/recommend";
import type { RestaurantDetailResponse, SearchResponse, ServiceStatus } from "@/types/api";
import type { Restaurant } from "@/types/restaurant";
import type { SearchInput, StructuredQuery } from "@/types/search";
import { rateLimitRetryAfter, userMessageOf, type FreeTextInterpreter, type RestaurantServiceDeps, type RestaurantSource } from "./ports";

export type DetailResult =
  | { ok: true; data: RestaurantDetailResponse }
  | { ok: false; status: number; error: string };

export interface RestaurantService {
  search(input: SearchInput): Promise<SearchResponse>;
  getDetail(id: string, input: SearchInput | null): Promise<DetailResult>;
}

/** アプリ内の店舗ID（例："hp-J000~gp-ChIJ"）を、取得元ごとの [接頭辞, ID] に分解する */
export function splitRestaurantId(id: string): { prefix: string; externalId: string }[] | null {
  const parts = id.split("~").map((part) => part.match(/^([a-z]+)-(.+)$/));
  if (parts.length === 0 || parts.length > 5 || parts.some((m) => !m)) return null;
  return parts.map((m) => ({ prefix: m![1], externalId: m![2] }));
}

export function createRestaurantService(deps: RestaurantServiceDeps): RestaurantService {
  const { mode, sources, interpreter, fallbackInterpreter, staticStatuses, logError } = deps;

  /** 状態表示の対象になる取得元（デモ用は通信しないので除く） */
  const reportsStatus = (s: RestaurantSource) => !s.isDemo;

  function errorStatus(service: { id: string; label: string }, error: unknown): ServiceStatus {
    // サーバーのログには原因を残す（APIキーやURLを出さないのは logError の責任）
    logError(service.id, error);
    const retryAfterSec = rateLimitRetryAfter(error);
    if (retryAfterSec !== null) {
      return {
        service: service.id,
        label: service.label,
        state: "error",
        message: `利用回数の上限に達したため、一時的に使用を控えています（約${retryAfterSec}秒後に再開します）`,
        retryAfterSec,
      };
    }
    return { service: service.id, label: service.label, state: "error", message: `情報を取得できませんでした：${userMessageOf(error)}` };
  }

  const interpretedBy = (used: FreeTextInterpreter) =>
    used === fallbackInterpreter ? { id: used.id, label: used.label } : { id: used.id, label: `${used.label} による解釈` };

  /** 自由記述を解釈して、検索条件を組み立てる */
  async function interpret(input: SearchInput): Promise<{ query: StructuredQuery; status: ServiceStatus | null }> {
    const withFallback = async () =>
      buildStructuredQuery(input, await fallbackInterpreter.interpret(input), interpretedBy(fallbackInterpreter));

    if (!interpreter) return { query: await withFallback(), status: null };
    // 自由記述がなければAIを呼ばない（不要なリクエストを減らす）
    if (!input.freeText) {
      return {
        query: await withFallback(),
        status: { service: interpreter.id, label: interpreter.label, state: "skipped", message: "自由記述がないため使用していません" },
      };
    }
    try {
      const result = await interpreter.interpret(input);
      return {
        query: buildStructuredQuery(input, result, interpretedBy(interpreter)),
        status: { service: interpreter.id, label: interpreter.label, state: "ok" },
      };
    } catch (error) {
      // AIが使えなくても、代わりの解釈で検索を続ける
      return { query: await withFallback(), status: errorStatus(interpreter, error) };
    }
  }

  async function search(input: SearchInput): Promise<SearchResponse> {
    const { query, status: interpreterStatus } = await interpret(input);
    const services: ServiceStatus[] = [...staticStatuses];

    // 検索できるエリアが限られている取得元しかなく、どれも対象外なら案内を返す
    const covering = sources.filter((s) => !s.coversArea || s.coversArea(input.area));
    if (sources.length > 0 && covering.length === 0) {
      if (interpreterStatus) services.push(interpreterStatus);
      return {
        mode,
        query: toQuerySummary(query),
        services,
        status: "unsupported-area",
        results: [],
        supportedAreas: sources.flatMap((s) => s.supportedAreas?.() ?? []),
        message: `「${input.area}」の店舗データはご用意していません。`,
      };
    }

    // すべての取得元に「同時に」問い合わせる（待ち時間を短くするため）
    const settled = await Promise.allSettled(covering.map((s) => s.search(query)));
    const lists: Restaurant[][] = [];
    settled.forEach((result, i) => {
      const source = covering[i];
      if (result.status === "fulfilled") {
        lists.push(result.value);
        if (reportsStatus(source)) services.push({ service: source.id, label: source.label, state: "ok" });
      } else {
        // エラーは取得元の種類にかかわらず必ず画面に出す
        services.push(errorStatus(source, result.reason));
      }
    });
    if (interpreterStatus) services.push(interpreterStatus);

    const base = { mode, query: toQuerySummary(query), services };

    if (lists.length === 0) {
      // 回数の上限で止まっている場合は、何秒後に再開できるかを伝える
      const waits = services.flatMap((s) => (s.retryAfterSec ? [s.retryAfterSec] : []));
      const retryAfterSec = waits.length > 0 ? Math.min(...waits) : undefined;
      return {
        ...base,
        status: "unavailable",
        results: [],
        retryAfterSec,
        message:
          sources.length === 0
            ? "店舗情報APIのキーが設定されていないため、実在店舗を検索できません。"
            : retryAfterSec
              ? `アクセスが集中しているため、店舗情報の取得を一時的に控えています。${retryAfterSec}秒ほど待ってからお試しください。`
              : "現在、店舗情報を取得できません。時間をおいて再度お試しください。",
      };
    }

    const results = recommend(mergeCandidates(lists), query, mode);
    const partialError = services.some((s) => s.state === "error" && sources.some((src) => src.id === s.service));
    return {
      ...base,
      status: results.length > 0 ? "ok" : "no-results",
      results,
      message: partialError ? "現在、一部の店舗情報を取得できません。取得できた情報のみ表示しています。" : undefined,
    };
  }

  async function getDetail(id: string, input: SearchInput | null): Promise<DetailResult> {
    const parts = splitRestaurantId(id);
    if (!parts) return { ok: false, status: 400, error: "店舗IDの形式が正しくありません。" };

    // IDの接頭辞から、どの取得元の店舗かを判断する
    const targets: { source: RestaurantSource; externalId: string }[] = [];
    for (const { prefix, externalId } of parts) {
      const source = sources.find((s) => s.idPrefix === prefix);
      if (!source) {
        return { ok: false, status: 404, error: "この店舗は、現在の設定では表示できません。" };
      }
      if (!source.isValidId(externalId)) return { ok: false, status: 400, error: "店舗IDの形式が正しくありません。" };
      targets.push({ source, externalId });
    }

    const services: ServiceStatus[] = [];
    const settled = await Promise.allSettled(targets.map((t) => t.source.getById(t.externalId)));
    const found: Restaurant[] = [];
    let failed = false;
    settled.forEach((result, i) => {
      const { source } = targets[i];
      if (result.status === "fulfilled") {
        if (result.value) found.push(result.value);
        if (reportsStatus(source)) services.push({ service: source.id, label: source.label, state: "ok" });
      } else {
        failed = true;
        services.push(errorStatus(source, result.reason));
      }
    });

    if (found.length === 0) {
      // 失敗した理由も画面に出す
      const reasons = services.filter((s) => s.state === "error").map((s) => `${s.label}：${s.message}`);
      return failed
        ? { ok: false, status: 503, error: ["現在、店舗情報を取得できません。", ...reasons].join("\n") }
        : { ok: false, status: 404, error: "店舗が見つかりませんでした。" };
    }
    // 検索時に照合済みの組なので、取得できたものをそのまま統合する
    const restaurant = found.reduce((a, b) => mergePair(a, b));

    let evaluation: RestaurantDetailResponse["evaluation"] = null;
    if (input) {
      // 詳細ページではAIを呼ばず、代わりの解釈で条件を構造化する（リクエスト数を抑える）
      const query = buildStructuredQuery(input, await fallbackInterpreter.interpret(input), interpretedBy(fallbackInterpreter));
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { excluded, sortKey, ...rest } = evaluateRestaurant(restaurant, query, mode);
      evaluation = { ...rest, rank: 0 };
    }
    return {
      ok: true,
      data: { mode, restaurant, evaluation, services: [...staticStatuses, ...services] },
    };
  }

  return { search, getDetail };
}
