"use client";

import { useState } from "react";
import type { RestaurantPhoto } from "@/types/restaurant";

const PLACEHOLDER = "/images/placeholder.svg";

/**
 * 店舗写真
 * - 架空店舗のイラストには「ILLUSTRATION」と明示し、実在店舗の写真と誤認されないようにする
 * - Google の写真には、規約で必要な撮影者のクレジット（帰属表示）を表示する
 * - 読み込みに失敗したら、ローカルのプレースホルダー画像に切り替える
 *
 * 外部の画像ホスト（Google・ホットペッパー）を扱うため、next/image ではなく <img> を使っています。
 */
export function Photo({ photo, className = "", sizes = "md" }: { photo?: RestaurantPhoto; className?: string; sizes?: "sm" | "md" }) {
  const [failed, setFailed] = useState(false);
  const src = !photo || failed ? PLACEHOLDER : photo.url;

  return (
    <figure className={`relative overflow-hidden bg-mist ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={photo?.alt ?? "写真はありません"}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.02]"
      />
      {photo?.isIllustration && (
        <span className="absolute top-3 left-3 rounded-full bg-ink/55 px-2.5 py-0.5 text-[10px] tracking-[0.15em] text-ivory backdrop-blur-sm">
          ILLUSTRATION｜架空店舗
        </span>
      )}
      {/* 写真がない・読み込めなかったことは、小さい表示でも必ず伝える */}
      {(failed || !photo) && (
        <span className={`absolute inset-x-0 text-center text-muted ${sizes === "md" ? "bottom-3 text-xs" : "bottom-1 text-[10px]"}`}>
          {failed ? "写真を読み込めませんでした" : "写真はありません"}
        </span>
      )}
      {photo?.attributions && photo.attributions.length > 0 && !failed && (
        <figcaption className="absolute right-0 bottom-0 left-0 bg-gradient-to-t from-ink/60 to-transparent px-3 pt-6 pb-1.5 text-right text-[10px] text-ivory/90">
          Photo:{" "}
          {photo.attributions.map((a, i) => (
            <span key={`${a.name}-${i}`}>
              {i > 0 && ", "}
              {a.uri ? (
                <a href={a.uri} target="_blank" rel="noopener noreferrer" className="underline">
                  {a.name}
                </a>
              ) : (
                a.name
              )}
            </span>
          ))}{" "}
          / Google
        </figcaption>
      )}
    </figure>
  );
}
