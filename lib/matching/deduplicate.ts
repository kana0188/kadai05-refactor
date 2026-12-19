/**
 * 同一店舗の照合（ライブモード用）
 *
 * 取得元（ホットペッパー・Google Places など）ごとに店舗IDが異なるため、
 * 「店名が似ている」かつ「位置が十分に近い」場合のみ、同じ店舗とみなします。
 *
 * 誤って別の店舗の情報を混ぜてしまうことの方が問題が大きいため、判定は厳しめにしています。
 * - 候補が2件以上あり、どれか決められない場合は統合しない
 * - 統合しても、各項目は Fact の source で「どこから来た情報か」を区別したまま保持する
 */
import type { Restaurant } from "@/types/restaurant";

/** 店名を比較しやすくする（空白・記号・全角半角の違いを取り除く） */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s・･\-‐ー－'’"“”()（）【】「」\[\]&＆.,、。!！?？]/gu, "");
}

/** 2文字ずつの組（bigram）の一致率で、文字列の似ている度合いを 0〜1 で返す */
export function nameSimilarity(a: string, b: string): number {
  const x = normalizeName(a);
  const y = normalizeName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) return 0.9;
  const bigrams = (s: string) => {
    const set = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      set.set(bg, (set.get(bg) ?? 0) + 1);
    }
    return set;
  };
  const bx = bigrams(x);
  const by = bigrams(y);
  let overlap = 0;
  for (const [bg, count] of bx) overlap += Math.min(count, by.get(bg) ?? 0);
  const total = Math.max(x.length - 1, 0) + Math.max(y.length - 1, 0);
  return total === 0 ? 0 : (2 * overlap) / total;
}

/** 2地点間の距離（メートル）。ハバーサインの公式 */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const digits = (s?: string) => (s ?? "").replace(/\D/g, "");

/** 同一店舗とみなせるか */
export function isSameRestaurant(a: Restaurant, b: Restaurant): boolean {
  // 電話番号が両方あり一致すれば、同一店舗とみなす
  if (a.phone && b.phone && digits(a.phone).length >= 10 && digits(a.phone) === digits(b.phone)) return true;
  // 位置情報がない場合は判断できないので統合しない
  if (!a.location || !b.location) return false;
  const distance = distanceMeters(a.location, b.location);
  const similarity = nameSimilarity(a.name, b.name);
  return distance <= 80 && similarity >= 0.6;
}

/** undefined の項目を取り除く（統合時に、値のある項目を上書きしないため） */
function defined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/**
 * 同じ店舗の2件を1件にまとめる
 * - 基本は primary（優先する取得元）の情報を使い、primary にない項目だけ secondary で補う
 * - 各項目は Fact の source に取得元が残るので、どこから来た情報かは区別できる
 * - どの取得元かは見ていないため、取得元が増えても修正は不要
 */
export function mergePair(primary: Restaurant, secondary: Restaurant): Restaurant {
  const pick = <K extends keyof Restaurant>(key: K): Restaurant[K] => primary[key] ?? secondary[key];
  return {
    ...primary,
    id: `${primary.id}~${secondary.id}`,
    genre: pick("genre"),
    address: pick("address"),
    budget: pick("budget"),
    lunchBudget: pick("lunchBudget"),
    privateRoom: pick("privateRoom"),
    nonSmoking: pick("nonSmoking"),
    lunch: pick("lunch"),
    access: pick("access"),
    openingHours: pick("openingHours"),
    holidays: pick("holidays"),
    features: pick("features"),
    catchCopy: pick("catchCopy"),
    rating: pick("rating"),
    photos: [...primary.photos, ...secondary.photos],
    links: { ...defined(secondary.links), ...defined(primary.links) },
    location: pick("location"),
    phone: pick("phone"),
    sources: [...new Set([...primary.sources, ...secondary.sources])],
  };
}

/** 2つのリストを照合して1つにする（a を優先） */
function mergeTwo(a: Restaurant[], b: Restaurant[]): Restaurant[] {
  const used = new Set<string>();
  const merged: Restaurant[] = [];
  for (const x of a) {
    const matches = b.filter((y) => !used.has(y.id) && isSameRestaurant(x, y));
    if (matches.length === 1) {
      used.add(matches[0].id);
      merged.push(mergePair(x, matches[0]));
    } else {
      // 一致なし、または複数候補で決められない場合は統合しない
      merged.push(x);
    }
  }
  for (const y of b) if (!used.has(y.id)) merged.push(y);
  return merged;
}

/**
 * 複数の取得元の候補を照合して1つのリストにする（取得元はいくつでもよい）
 * - lists は優先する順に並べる（先頭の取得元の情報を優先する）
 * - 確信を持って一致した組だけを統合し、統合できなかった店舗はそれぞれ単独の候補として残す
 */
export function mergeCandidates(lists: Restaurant[][]): Restaurant[] {
  return lists.reduce<Restaurant[]>((acc, list) => mergeTwo(acc, list), []);
}
