/**
 * アダプターで共通して使う、正規化（形をそろえる処理）のヘルパー
 *
 * 外部APIごとに項目名や表記がバラバラなので、各アダプターでアプリ共通の Restaurant 型に
 * そろえます。取得できなかった項目は null にし、推測で埋めることはしません。
 */
import type { Fact } from "@/types/restaurant";

// ─────────────────────────────────────────────
// 共通ヘルパー
// ─────────────────────────────────────────────

/** 「東京都千代田区丸の内1-1」→「東京都千代田区」のように、住所からエリア名を取り出す */
export function areaFromAddress(address: string | undefined): string {
  if (!address) return "エリア未確認";
  const cleaned = address.replace(/^日本、?\s*/u, "").replace(/〒?\d{3}-\d{4}\s*/u, "");
  const match = cleaned.match(/^(.+?[都道府県])(.+?[市区町村])/u);
  return match ? `${match[1]}${match[2]}` : cleaned.slice(0, 12);
}

/** 「あり」「なし」などの表記を true / false / null（未確認）に変換する */
export function parseYesNo(value: string | undefined): boolean | null {
  if (!value) return null;
  if (value.startsWith("あり") || value.startsWith("可")) return true;
  if (value.startsWith("なし") || value.startsWith("不可")) return false;
  return null;
}

export function fact<T>(value: T | null | undefined, source: Fact<T>["source"], note?: string): Fact<T> | null {
  if (value === null || value === undefined) return null;
  return note ? { value, source, note } : { value, source };
}
