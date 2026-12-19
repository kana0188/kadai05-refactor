/**
 * ビジネスロジック（lib/core/restaurantService.ts）のテスト
 *
 * 外部APIの代わりに、インターフェイスを実装した「偽物の取得元」を外から渡しています。
 * 本物のAPIやAPIキーがなくても、ビジネスロジックだけを確かめられるのが、
 * インターフェイスを外から受け取る設計の利点です。
 *
 * 実行：npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FreeTextInterpreter, RestaurantServiceDeps, RestaurantSource } from "@/lib/core/ports";
import { createRestaurantService } from "@/lib/core/restaurantService";
import type { Restaurant } from "@/types/restaurant";
import type { SearchInput } from "@/types/search";

const input: SearchInput = {
  scene: "friends",
  area: "テスト町",
  date: "",
  timeSlot: "dinner",
  people: 2,
  budgetMax: null,
  preferences: [],
  freeText: "",
};

function shop(prefix: string, id: string, name: string, extra: Partial<Restaurant> = {}): Restaurant {
  return {
    id: `${prefix}-${id}`,
    kind: "live",
    name,
    area: "テスト町",
    genre: null,
    address: null,
    budget: null,
    lunchBudget: null,
    privateRoom: null,
    nonSmoking: null,
    lunch: null,
    access: null,
    openingHours: null,
    holidays: null,
    features: null,
    catchCopy: null,
    rating: null,
    photos: [],
    links: {},
    location: { lat: 35, lng: 139 },
    sources: ["hotpepper"],
    ...extra,
  };
}

/** 決まった店舗を返すだけの偽物の取得元 */
function fakeSource(id: string, prefix: string, shops: Restaurant[], options: { fail?: unknown } = {}): RestaurantSource {
  return {
    id,
    label: `${id} のラベル`,
    idPrefix: prefix,
    search: async () => {
      if (options.fail) throw options.fail;
      return shops;
    },
    getById: async (externalId) => shops.find((s) => s.id === `${prefix}-${externalId}`) ?? null,
    isValidId: (externalId) => /^\w+$/.test(externalId),
  };
}

const rules: FreeTextInterpreter = {
  id: "rules",
  label: "簡易解釈",
  interpret: async () => ({ preferences: [], keywords: [], budgetMax: null, notes: [] }),
};

function deps(overrides: Partial<RestaurantServiceDeps>): RestaurantServiceDeps {
  return {
    mode: "live",
    sources: [],
    interpreter: null,
    fallbackInterpreter: rules,
    staticStatuses: [],
    logError: () => {},
    ...overrides,
  };
}

test("どんな取得元でも、同じ店舗は1件にまとめられる", async () => {
  const a = fakeSource("alpha", "aa", [shop("aa", "1", "テスト食堂", { phone: "03-1234-5678" })]);
  const b = fakeSource("beta", "bb", [
    shop("bb", "9", "テスト食堂", { phone: "0312345678", rating: { value: { rating: 4.2, count: 30 }, source: "google" } }),
  ]);
  const res = await createRestaurantService(deps({ sources: [a, b] })).search(input);
  assert.equal(res.status, "ok");
  assert.equal(res.results.length, 1);
  assert.equal(res.results[0].restaurant.id, "aa-1~bb-9");
  assert.equal(res.results[0].restaurant.rating?.value.rating, 4.2); // 先頭にない項目は2つ目で補う
  assert.deepEqual(res.services.map((s) => [s.service, s.state]), [["alpha", "ok"], ["beta", "ok"]]);
});

test("一部の取得元が失敗しても、残りの結果で検索を続ける", async () => {
  const ok = fakeSource("alpha", "aa", [shop("aa", "1", "A店")]);
  const broken = fakeSource("beta", "bb", [], { fail: new Error("down") });
  const res = await createRestaurantService(deps({ sources: [ok, broken] })).search(input);
  assert.equal(res.status, "ok");
  assert.equal(res.services.find((s) => s.service === "beta")?.state, "error");
  assert.ok(res.message?.includes("一部"));
});

test("429 で止まった取得元は、待ち秒数を画面に伝える", async () => {
  const limited = fakeSource("alpha", "aa", [], { fail: { status: 429, retryAfterSec: 42 } });
  const res = await createRestaurantService(deps({ sources: [limited] })).search(input);
  assert.equal(res.status, "unavailable");
  assert.equal(res.retryAfterSec, 42);
});

test("AIの解釈が失敗したら、代わりの解釈で続ける", async () => {
  const ai: FreeTextInterpreter = { id: "some-ai", label: "AI", interpret: async () => Promise.reject(new Error("x")) };
  const res = await createRestaurantService(
    deps({ sources: [fakeSource("alpha", "aa", [shop("aa", "1", "A店")])], interpreter: ai }),
  ).search({ ...input, freeText: "静かなお店" });
  assert.equal(res.query.interpretedBy.id, "rules");
  assert.equal(res.services.find((s) => s.service === "some-ai")?.state, "error");
});

test("詳細：IDの接頭辞で取得元を選び、知らない接頭辞は 404", async () => {
  const service = createRestaurantService(deps({ sources: [fakeSource("alpha", "aa", [shop("aa", "1", "A店")])] }));
  const found = await service.getDetail("aa-1", null);
  assert.ok(found.ok && found.data.restaurant.name === "A店");
  const unknown = await service.getDetail("zz-1", null);
  assert.ok(!unknown.ok && unknown.status === 404);
  const broken = await service.getDetail("not an id", null);
  assert.ok(!broken.ok && broken.status === 400);
});

test("取得元がひとつもなければ unavailable", async () => {
  const res = await createRestaurantService(deps({ sources: [] })).search(input);
  assert.equal(res.status, "unavailable");
});

test("エラーは理由つきで必ず状態に入る（デモ用の取得元でも隠さない）", async () => {
  const safe = Object.assign(new Error("APIキーが無効です。"), { userMessage: "APIキーが無効です。" });
  const demo: RestaurantSource = { ...fakeSource("demo", "dm", [], { fail: safe }), isDemo: true };
  const res = await createRestaurantService(deps({ sources: [demo] })).search(input);
  const status = res.services.find((s) => s.service === "demo");
  assert.equal(status?.state, "error");
  assert.ok(status?.message?.includes("APIキーが無効です。"));
});

test("表示してよい理由がないエラーは、中身を出さずに「原因不明」とする", async () => {
  const secret = new Error("https://example.com/?key=SECRET");
  const res = await createRestaurantService(deps({ sources: [fakeSource("alpha", "aa", [], { fail: secret })] })).search(input);
  const message = res.services.find((s) => s.service === "alpha")?.message ?? "";
  assert.ok(message.includes("原因不明"));
  assert.ok(!message.includes("SECRET"));
});
