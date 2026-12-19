import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Noto_Sans_JP, Noto_Serif_JP } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { StorageNotice } from "@/components/StorageNotice";
import "./globals.css";

/*
 * フォントの読み込み（next/font）
 * ビルド時にフォントをダウンロードしてサーバーから配信するため、表示が速く、レイアウトのずれも起きにくくなります。
 * 日本語フォントはファイルが大きいため preload: false にしています。
 */
const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const notoSerif = Noto_Serif_JP({
  variable: "--font-serif-jp",
  weight: ["400", "500", "600"],
  preload: false,
  display: "swap",
});

const notoSans = Noto_Sans_JP({
  variable: "--font-sans-jp",
  weight: ["400", "500", "700"],
  preload: false,
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Scene. — Find the right place for the right moment.",
    template: "%s | Scene.",
  },
  description:
    "大切な時間に、ふさわしい一軒を。利用シーンや相手との関係性から、その時間にふさわしい飲食店を厳選して提案するパーソナルコンシェルジュ。",
};

export const viewport: Viewport = {
  themeColor: "#f8f6f0",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ja" className={`${cormorant.variable} ${notoSerif.variable} ${notoSans.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <Header />
        <main className="flex-1">
          <div className="px-5 sm:px-0">
            <StorageNotice />
          </div>
          {children}
        </main>
        <Footer />
      </body>
    </html>
  );
}
