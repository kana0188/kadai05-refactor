/**
 * ホットペッパーグルメ用のアダプター（RestaurantSource インターフェイスの実装）
 *
 * ホットペッパーAPIのレスポンスを、アプリ共通の Restaurant 型にそろえて返します。
 * ビジネスロジックはこのファイルを直接 import せず、lib/container.ts から
 * RestaurantSource として受け取ります。
 */
import type { RestaurantSource } from "@/lib/core/ports";
import {
  getHotpepperShopById,
  isValidHotpepperId,
  searchHotpepperShops,
  type HotpepperShop,
} from "@/lib/services/hotpepper";
import type { Budget, Fact, Restaurant } from "@/types/restaurant";
import type { StructuredQuery } from "@/types/search";
import { areaFromAddress, fact, parseYesNo } from "./normalizeHelpers";

const ID_PREFIX = "hp";

// ─────────────────────────────────────────────
// ホットペッパー
// ─────────────────────────────────────────────

/** 「3001～4000円」「～1000円」「30001円～」などの予算表記を数値に変換する */
export function parseHotpepperBudget(name: string | undefined): Budget | null {
  if (!name) return null;
  const numbers = (name.match(/\d+/g) ?? []).map(Number);
  if (numbers.length === 0) return null;
  const startsWithTilde = /^[～~]/u.test(name);
  const endsWithTilde = /[～~]$/u.test(name);
  if (numbers.length >= 2) return { label: name, min: numbers[0], max: numbers[1] };
  if (startsWithTilde) return { label: name, min: 0, max: numbers[0] };
  if (endsWithTilde) return { label: name, min: numbers[0] };
  return { label: name, min: numbers[0], max: numbers[0] };
}

/** 禁煙情報：「全面禁煙」のみ true。「一部禁煙」「禁煙席なし」は false（全席禁煙ではない） */
function parseNonSmoking(value: string | undefined): Fact<boolean> | null {
  if (!value || value.includes("未確認")) return null;
  if (value.includes("全面禁煙")) return { value: true, source: "hotpepper", note: value };
  if (value.includes("一部禁煙") || value.includes("禁煙席なし") || value.includes("喫煙")) {
    return { value: false, source: "hotpepper", note: value };
  }
  return null;
}

/** 設備・サービス情報のうち「あり」「利用可」のものを一覧にする */
function hotpepperFeatures(shop: HotpepperShop): string[] {
  const candidates: [string | undefined, string][] = [
    [shop.card, "カード利用可"],
    [shop.course, "コースあり"],
    [shop.free_drink, "飲み放題あり"],
    [shop.wifi, "Wi-Fiあり"],
    [shop.parking, "駐車場あり"],
    [shop.barrier_free, "バリアフリー"],
    [shop.child, "お子さま連れ可"],
  ];
  return candidates
    .filter(([value]) => value !== undefined && (value.startsWith("あり") || value.startsWith("利用可") || value.startsWith("お子様連れ歓迎")))
    .map(([, label]) => label);
}

function normalizeHotpepperShop(shop: HotpepperShop): Restaurant {
  const src = "hotpepper" as const;
  const privateRoom = parseYesNo(shop.private_room);
  const lat = Number(shop.lat);
  const lng = Number(shop.lng);
  const features = hotpepperFeatures(shop);
  const photoUrl = shop.photo?.pc?.l ?? shop.photo?.pc?.m;

  return {
    id: `${ID_PREFIX}-${shop.id}`,
    kind: "live",
    name: shop.name,
    area: areaFromAddress(shop.address),
    genre: fact(shop.genre?.name, src),
    address: fact(shop.address, src),
    budget: fact(parseHotpepperBudget(shop.budget?.name), src, shop.budget?.average || undefined),
    lunchBudget: null,
    privateRoom: fact(privateRoom, src, shop.private_room),
    nonSmoking: parseNonSmoking(shop.non_smoking),
    lunch: fact(parseYesNo(shop.lunch), src),
    access: fact(shop.access, src),
    openingHours: fact(shop.open ? [shop.open] : null, src),
    holidays: fact(shop.close, src),
    features: fact(features.length ? features : null, src),
    catchCopy: fact(shop.genre?.catch || shop.catch, src),
    rating: null, // ホットペッパーからは口コミ評価を取得しない
    photos: photoUrl ? [{ url: photoUrl, alt: `${shop.name}の写真`, source: src }] : [],
    links: { hotpepper: shop.urls?.pc },
    location: Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined,
    sources: [src],
  };
}

/** 検索条件 → ホットペッパーAPIの問い合わせ内容 */
function toHotpepperQuery(query: StructuredQuery) {
  const { input } = query;
  const must = (id: string) => query.preferences.some((p) => p.id === id && p.level === "must");
  const keyword = query.keywords[0] ?? (input.timeSlot === "cafe" ? "カフェ" : "");
  return {
    keyword: [input.area, keyword].filter(Boolean).join(" "),
    // 必須条件は検索の段階で絞り込む
    privateRoom: must("private-room"),
    nonSmoking: must("non-smoking"),
    lunch: input.timeSlot === "lunch",
    count: 20,
  };
}

export function createHotpepperSource(apiKey: string): RestaurantSource {
  return {
    id: "hotpepper",
    label: "ホットペッパーグルメ",
    idPrefix: ID_PREFIX,
    async search(query) {
      const shops = await searchHotpepperShops(apiKey, toHotpepperQuery(query));
      return shops.map(normalizeHotpepperShop);
    },
    async getById(externalId) {
      const shop = await getHotpepperShopById(apiKey, externalId);
      return shop ? normalizeHotpepperShop(shop) : null;
    },
    isValidId: isValidHotpepperId,
  };
}
