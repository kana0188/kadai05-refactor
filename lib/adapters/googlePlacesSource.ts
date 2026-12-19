/**
 * Google Places API（New）用のアダプター（RestaurantSource / PhotoResolver の実装）
 *
 * Google のレスポンスを、アプリ共通の Restaurant 型にそろえて返します。
 * ビジネスロジックはこのファイルを直接 import せず、lib/container.ts から受け取ります。
 */
import type { PhotoResolver, RestaurantSource } from "@/lib/core/ports";
import { getPhotoUri, getPlaceDetails, isValidPhotoName, searchPlacesByText, type GooglePlace } from "@/lib/services/googlePlaces";
import type { Budget, Restaurant } from "@/types/restaurant";
import type { StructuredQuery } from "@/types/search";
import { areaFromAddress, fact } from "./normalizeHelpers";

const ID_PREFIX = "gp";

// ─────────────────────────────────────────────
// Google Places
// ─────────────────────────────────────────────

const PRICE_LEVEL_LABELS: Record<string, string> = {
  PRICE_LEVEL_FREE: "無料",
  PRICE_LEVEL_INEXPENSIVE: "お手頃（Google の価格帯）",
  PRICE_LEVEL_MODERATE: "普通（Google の価格帯）",
  PRICE_LEVEL_EXPENSIVE: "やや高め（Google の価格帯）",
  PRICE_LEVEL_VERY_EXPENSIVE: "高め（Google の価格帯）",
};

function googleBudget(place: GooglePlace): Budget | null {
  const start = Number(place.priceRange?.startPrice?.units);
  const end = Number(place.priceRange?.endPrice?.units);
  if (Number.isFinite(start) && start > 0) {
    const hasEnd = Number.isFinite(end) && end > 0;
    return {
      label: hasEnd ? `${start.toLocaleString("ja-JP")}〜${end.toLocaleString("ja-JP")}円` : `${start.toLocaleString("ja-JP")}円〜`,
      min: start,
      max: hasEnd ? end : undefined,
    };
  }
  // 価格帯（$〜$$$$）しかない場合は、金額での比較はできないので label だけ持つ
  const label = place.priceLevel ? PRICE_LEVEL_LABELS[place.priceLevel] : undefined;
  return label ? { label } : null;
}

function normalizeGooglePlace(place: GooglePlace): Restaurant {
  const src = "google" as const;
  const name = place.displayName?.text ?? "名称未確認";
  const rating =
    typeof place.rating === "number" ? { rating: place.rating, count: place.userRatingCount ?? 0 } : null;

  return {
    id: `${ID_PREFIX}-${place.id}`,
    kind: "live",
    name,
    area: areaFromAddress(place.formattedAddress),
    genre: fact(place.primaryTypeDisplayName?.text, src),
    address: fact(place.formattedAddress?.replace(/^日本、?\s*/u, ""), src),
    budget: fact(googleBudget(place), src),
    lunchBudget: null,
    privateRoom: null, // Google Places からは個室の有無を取得できない
    nonSmoking: null,
    lunch: null,
    access: null,
    openingHours: fact(place.regularOpeningHours?.weekdayDescriptions, src),
    holidays: null,
    features: null,
    catchCopy: null,
    rating: fact(rating, src),
    // 写真は最大3枚。APIキーを隠すため、自前の /api/photos を経由して表示する
    photos: (place.photos ?? []).slice(0, 3).map((photo) => ({
      url: `/api/photos?name=${encodeURIComponent(photo.name)}`,
      alt: `${name}の写真`,
      source: src,
      attributions: (photo.authorAttributions ?? [])
        .filter((a) => a.displayName)
        .map((a) => ({ name: a.displayName!, uri: a.uri })),
    })),
    links: { googleMaps: place.googleMapsUri, website: place.websiteUri },
    location: place.location ? { lat: place.location.latitude, lng: place.location.longitude } : undefined,
    phone: place.nationalPhoneNumber,
    sources: [src],
  };
}

/** 検索条件 → Google の検索文（例：「札幌 個室 レストラン」） */
function toTextQuery(query: StructuredQuery): string {
  const { input } = query;
  return [input.area, ...query.keywords, input.timeSlot === "cafe" ? "カフェ" : "レストラン"].join(" ");
}

export function createGooglePlacesSource(apiKey: string): RestaurantSource {
  return {
    id: "google",
    label: "Google Places",
    idPrefix: ID_PREFIX,
    async search(query) {
      const places = await searchPlacesByText(apiKey, toTextQuery(query));
      return places.map(normalizeGooglePlace);
    },
    async getById(externalId) {
      const place = await getPlaceDetails(apiKey, externalId);
      return place ? normalizeGooglePlace(place) : null;
    },
    isValidId: (externalId) => /^[A-Za-z0-9_-]{10,300}$/.test(externalId),
  };
}

export function createGooglePhotoResolver(apiKey: string): PhotoResolver {
  return {
    isValidName: isValidPhotoName,
    resolve: (name) => getPhotoUri(apiKey, name),
  };
}
