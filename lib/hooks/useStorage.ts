"use client";

/**
 * LocalStorage の内容を React コンポーネントで使うためのフック
 *
 * useSyncExternalStore は「React の外にあるデータ（ここでは LocalStorage）」を
 * 安全に読み取るための React の仕組みです。
 * - サーバー側の描画では getServerSnapshot（空のデータ）を使う
 * - ブラウザでは LocalStorage の値を使い、変更があれば自動で再描画する
 */
import { useSyncExternalStore } from "react";
import { getFavorites, getFeedbacks, getStorageProblem, subscribeStorage, type FavoriteEntry, type FeedbackEntry } from "@/lib/storage";

const EMPTY = {};

export function useFavorites(): Record<string, FavoriteEntry> {
  return useSyncExternalStore(subscribeStorage, getFavorites, () => EMPTY);
}

export function useFeedbacks(): Record<string, FeedbackEntry> {
  return useSyncExternalStore(subscribeStorage, getFeedbacks, () => EMPTY);
}

/** サーバー描画中は false、ブラウザで表示されたら true（LocalStorage の読み込み完了を判定する） */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** 保存データの読み書きで起きた問題（なければ null） */
export function useStorageProblem(): string | null {
  return useSyncExternalStore(subscribeStorage, getStorageProblem, () => null);
}
