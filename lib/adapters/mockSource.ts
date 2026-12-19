/**
 * デモ用の架空店舗データのアダプター（RestaurantSource インターフェイスの実装）
 *
 * 外部APIを呼ばず、data/mockRestaurants.ts の架空店舗を返します。
 * 検索できるエリアが限られているため、coversArea / supportedAreas も実装しています。
 */
import type { RestaurantSource } from "@/lib/core/ports";
import { findMockRestaurantsByArea, getMockRestaurantById, getMockSupportedAreas } from "@/lib/services/mock";

export function createMockSource(): RestaurantSource {
  return {
    id: "mock",
    label: "デモデータ",
    idPrefix: "mock", // 架空店舗のIDは "mock-001" の形
    isDemo: true,
    search: async (query) => findMockRestaurantsByArea(query.input.area),
    getById: async (externalId) => getMockRestaurantById(`mock-${externalId}`),
    isValidId: (externalId) => /^\d{3}$/.test(externalId),
    coversArea: (area) => findMockRestaurantsByArea(area).length > 0,
    supportedAreas: getMockSupportedAreas,
  };
}
