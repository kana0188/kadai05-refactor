/**
 * LocalStorage への保存（ブラウザ専用）
 *
 * お気に入りと利用後の評価を、ブラウザの LocalStorage に保存します。
 * データベースやログインがなくても、同じブラウザなら再読み込み後も情報が残ります。
 *
 * 保存する内容は「店舗ID」と「ユーザー自身が入力した情報」が中心です。
 * 外部API（Google / ホットペッパー）から取得した店舗情報そのものは保存しません
 * （各サービスの利用規約で、データの保存に制限があるため）。
 * 店舗名などは、お気に入りページを開いたときに改めてサーバーから取得します。
 *
 * React からは lib/hooks/useStorage.ts のフックを通して使います。
 */
import type { SceneId } from "@/types/search";

const FAVORITES_KEY = "scene:favorites:v1";
const FEEDBACK_KEY = "scene:feedback:v1";
/** 同じタブ内で変更を通知するためのイベント名（storage イベントは他のタブにしか届かないため） */
export const STORAGE_EVENT = "scene-storage";

export interface FavoriteEntry {
  restaurantId: string;
  savedAt: string; // ISO 8601
  /** 登録したときの利用シーン */
  scene: SceneId | null;
  memo: string;
  /** 架空店舗（モック）の場合のみ、表示用に店名を控えておく */
  mockName?: string;
}

export type Rating = 0 | 1 | 2 | 3 | 4 | 5; // 0 は未評価

export interface FeedbackEntry {
  restaurantId: string;
  visitDate: string; // YYYY-MM-DD または空文字
  food: Rating;
  atmosphere: Rating;
  service: Rating;
  conversation: Rating;
  revisit: "yes" | "maybe" | "no" | null;
  updatedAt: string;
}

type Store<T> = Record<string, T>;

// ─────────────────────────────────────────────
// 読み書きの基本
// ─────────────────────────────────────────────

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

/**
 * 読み書きで起きた問題（画面に必ず表示するため、ここに記録しておく）
 * キーごとに1件だけ持ち、問題が解消したら消す
 */
const problems = new Map<string, string>();
let problemSnapshot: string | null = null;

function setProblem(key: string, message: string | null): void {
  const before = problems.get(key) ?? null;
  if (before === message) return;
  if (message) problems.set(key, message);
  else problems.delete(key);
  problemSnapshot = problems.size > 0 ? [...new Set(problems.values())].join("\n") : null;
}

/** 保存データの問題（なければ null）。画面の通知に使う */
export function getStorageProblem(): string | null {
  // 読み込み時の問題を検出するため、先に両方のデータを読んでおく
  read(FAVORITES_KEY);
  read(FEEDBACK_KEY);
  return problemSnapshot;
}

/** useSyncExternalStore 用に、文字列が同じなら同じオブジェクトを返すキャッシュ */
const cache = new Map<string, { raw: string | null; value: unknown }>();

function read<T>(key: string): Store<T> {
  if (!isBrowser()) return {};
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(key);
  } catch {
    setProblem(key, "ブラウザの保存領域を読み込めませんでした。プライベートブラウズや、Cookie・サイトデータを禁止する設定になっていないかご確認ください。");
    return {};
  }
  const cached = cache.get(key);
  if (cached && cached.raw === raw) return cached.value as Store<T>;

  let value: Store<T> = {};
  let broken = false;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    // 壊れたデータが入っていてもアプリが止まらないように、オブジェクト以外は無視する
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) value = parsed as Store<T>;
    else broken = true;
  } catch {
    broken = true;
  }
  // 無視したことは黙っておかず、画面で知らせる
  const what = key === FAVORITES_KEY ? "お気に入り" : "利用後の記録";
  setProblem(key, broken ? `保存されていた${what}のデータが壊れていたため、読み込めませんでした。` : null);
  cache.set(key, { raw, value });
  return value;
}

function write<T>(key: string, value: Store<T>): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    setProblem(`write:${key}`, null);
  } catch {
    // 容量オーバーやプライベートモードなどで保存できない場合
    const message = "ブラウザに保存できませんでした。保存領域の空き容量や、プライベートブラウズの設定をご確認ください。";
    setProblem(`write:${key}`, message);
    window.alert(message);
  }
  window.dispatchEvent(new Event(STORAGE_EVENT));
}

// ─────────────────────────────────────────────
// お気に入り
// ─────────────────────────────────────────────

export function getFavorites(): Store<FavoriteEntry> {
  return read<FavoriteEntry>(FAVORITES_KEY);
}

export function addFavorite(entry: Omit<FavoriteEntry, "savedAt" | "memo">): void {
  const favorites = { ...getFavorites() };
  favorites[entry.restaurantId] = { ...entry, memo: "", savedAt: new Date().toISOString() };
  write(FAVORITES_KEY, favorites);
}

export function removeFavorite(restaurantId: string): void {
  const favorites = { ...getFavorites() };
  delete favorites[restaurantId];
  write(FAVORITES_KEY, favorites);
}

export function updateFavoriteMemo(restaurantId: string, memo: string): void {
  const favorites = { ...getFavorites() };
  const current = favorites[restaurantId];
  if (!current) return;
  favorites[restaurantId] = { ...current, memo: memo.slice(0, 500) };
  write(FAVORITES_KEY, favorites);
}

// ─────────────────────────────────────────────
// 利用後の評価
// ─────────────────────────────────────────────

export function getFeedbacks(): Store<FeedbackEntry> {
  return read<FeedbackEntry>(FEEDBACK_KEY);
}

export function saveFeedback(entry: Omit<FeedbackEntry, "updatedAt">): void {
  const feedbacks = { ...getFeedbacks() };
  feedbacks[entry.restaurantId] = { ...entry, updatedAt: new Date().toISOString() };
  write(FEEDBACK_KEY, feedbacks);
}

export function deleteFeedback(restaurantId: string): void {
  const feedbacks = { ...getFeedbacks() };
  delete feedbacks[restaurantId];
  write(FEEDBACK_KEY, feedbacks);
}

/** 変更を購読する（他のタブでの変更＋同じタブでの変更） */
export function subscribeStorage(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(STORAGE_EVENT, callback);
  };
}
