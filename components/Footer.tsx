import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getModeInfo } from "@/lib/container";
import { Logo } from "./Logo";

/**
 * データの出典・クレジット表示
 * - ライブモード：ホットペッパーグルメ Webサービスの指定クレジットと、Google の情報についての表記
 * - モックモード：架空データであることの表記
 */
async function DataCredits() {
  await connection();
  const { mode } = getModeInfo();

  if (mode === "mock") {
    return (
      <p className="text-xs leading-relaxed text-ivory/60">
        現在はデモモードです。掲載している店舗・口コミ評価・写真はすべて架空のサンプルであり、実在の店舗とは関係ありません。
      </p>
    );
  }
  return (
    <div className="space-y-2 text-xs leading-relaxed text-ivory/70">
      <p>
        {/* ホットペッパーグルメ Webサービスの利用規約で求められているクレジット表示 */}
        <a href="http://webservice.recruit.co.jp/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-ivory">
          Powered by ホットペッパーグルメ Webサービス
        </a>
      </p>
      <p>店舗の評価・写真・地図リンクの一部は Google マップ（Google Places API）から取得しています。</p>
      <p>空席状況は取得していません。ご予約の可否は各店舗にご確認ください。</p>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="mt-24 bg-forest text-ivory">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.2fr_1fr]">
        <div className="space-y-4">
          <div className="[&_a]:text-ivory">
            <Logo />
          </div>
          <p className="font-display text-lg italic text-gold">Find the right place for the right moment.</p>
          <p className="font-serif text-sm text-ivory/80">素敵な時間になりますように。</p>
        </div>
        <div className="space-y-5">
          <nav className="flex gap-6 text-sm" aria-label="フッターナビゲーション">
            <Link href="/#search" className="text-ivory/80 hover:text-ivory">
              お店を探す
            </Link>
            <Link href="/favorites" className="text-ivory/80 hover:text-ivory">
              お気に入り
            </Link>
          </nav>
          <Suspense fallback={null}>
            <DataCredits />
          </Suspense>
        </div>
      </div>
      <div className="border-t border-ivory/10 py-5 text-center text-[11px] tracking-[0.2em] text-ivory/40">© Scene.</div>
    </footer>
  );
}
