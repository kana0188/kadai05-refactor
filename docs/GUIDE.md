# Scene. 開発ガイド（技術ドキュメント）

> 課題提出用の概要は [README.md](../README.md) をご覧ください。このドキュメントでは、構成・処理の流れ・API の設定方法などを学習者向けに詳しく説明します。

APIキーがなくても、**モックモード（架空の店舗データ）** でアプリ全体が動きます。
後から APIキーを環境変数に設定し、`API_MODE=live` に切り替えると、実際の Web API（Google Places・ホットペッパーグルメ・Gemini）を使う構成になっています。

---

## 目次

1. [アプリの概要](#1-アプリの概要)
2. [解決したい課題](#2-解決したい課題)
3. [他サービスとの差別化](#3-他サービスとの差別化)
4. [使用技術](#4-使用技術)
5. [使用する Web API](#5-使用する-web-api)
6. [ディレクトリ構成](#6-ディレクトリ構成)
7. [アプリ全体の処理フロー](#7-アプリ全体の処理フロー)
8. [ローカルでの起動方法](#8-ローカルでの起動方法)
9. [モックモードの使い方](#9-モックモードの使い方)
10. [APIキーの取得方法](#10-apiキーの取得方法)
11. [ライブモードへの切り替え方法](#11-ライブモードへの切り替え方法)
12. [各 API サービスファイルの役割](#12-各-api-サービスファイルの役割)
13. [API 通信におけるセキュリティ対策](#13-api-通信におけるセキュリティ対策)
14. [実データ利用時の注意事項](#14-実データ利用時の注意事項)
15. [今後の拡張案](#15-今後の拡張案)
16. [未実装・未検証の項目](#16-未実装未検証の項目)

---

## 1. アプリの概要

**コンセプト**：何を食べるかではなく、誰と、どんな時間を過ごしたいか。

| 画面 | パス | 内容 |
|---|---|---|
| トップ | `/` | シーン選択（12種類）、エリア・日付・時間帯・人数・予算、重視する条件（必須／できれば）、自由記述 |
| 検索結果 | `/results` | 選定基準、最大3軒の店舗カード（推薦理由・注意点・条件の確認結果）、比較表 |
| 店舗詳細 | `/restaurants/[id]` | 写真、店舗情報（項目ごとに取得元を表示）、シーンとの適合性、理由・注意点、利用後の評価 |
| お気に入り | `/favorites` | 保存した店舗、登録時のシーン、メモ、自分の評価、解除 |

基本の使い方：

1. トップページで「利用シーン」を選ぶ（例：ビジネス会食）
2. エリア・人数・予算などを入力し、重視したいことを選ぶ
3. 必要なら自由記述でご希望を書く
4. 「私にぴったりのお店を探す」を押す
5. 厳選された最大3軒を、カードまたは比較表で見比べる
6. 気になるお店は詳細を見たり、お気に入りに保存したりする

## 2. 解決したい課題

- お店を探すことに時間がかかる
- 候補が多すぎて決められない
- 口コミ評価が高くても、利用目的に適しているとは限らない
- 相手に失礼のないお店を選びたい
- 複数のグルメサイトを行き来することが面倒
- 料理だけでなく、空間や会話のしやすさも重視したい

一般的な検索サービスが**選択肢を増やす**のに対して、Scene. は**選択肢を減らし、意思決定を支援する**ことを目指しています。

## 3. 他サービスとの差別化

| 観点 | Scene. のアプローチ |
|---|---|
| 入力の手軽さ | 長い文章を書かなくても、カードとチップを選ぶだけで検索できる（自由記述は任意） |
| 評価の軸 | 口コミの高さではなく、**シーンごとの重み付け**（例：ビジネス会食は「会話のしやすさ30%・空間25%・接客20%…」）で評価 |
| 結果の数 | 原則として**最大3軒**。条件に合う店が少なければ、無理に補完しない |
| 説明 | **おすすめする理由と注意点をセット**で提示。確認できていない情報は「未確認」と明示 |
| 比較 | 同じ評価軸（予算・個室・禁煙・アクセス・会話のしやすさ…）で比較表を表示 |
| 誠実さ | 実データを根拠とし、存在しない店舗や未確認の情報を生成しない |
| 振り返り | お気に入り・メモ・利用後の評価をブラウザに保存 |

## 4. 使用技術

| 分類 | 技術 |
|---|---|
| フレームワーク | Next.js 16（App Router） |
| 言語 | TypeScript |
| UI | React 19 |
| スタイリング | Tailwind CSS v4 |
| アイコン | Lucide React |
| バックエンド | Next.js Route Handlers（`app/api/**/route.ts`） |
| 保存 | LocalStorage（ブラウザ） |
| 外部 API | Google Places API（New）、ホットペッパーグルメ API、Gemini API |
| パッケージ管理 | npm |
| フォント | Cormorant Garamond（英字見出し）、Noto Serif JP（日本語見出し）、Noto Sans JP（本文）※ `next/font` でビルド時に取り込み |

追加したライブラリは `lucide-react` だけです。入力値の検証（バリデーション）も、学習のためにライブラリを使わず手書きしています。

> **補足（Next.js 16 について）**
> このプロジェクトは `create-next-app` の既定設定のため **Cache Components（`cacheComponents: true`）** が有効です。
> そのため、URL のクエリを読むクライアントコンポーネントは `<Suspense>` で囲み、環境変数を読むサーバーコンポーネントでは `await connection()` を呼んで「リクエストごとに評価する」ことを明示しています。

## 5. 使用する Web API

### Google Places API（New）
- 役割：店舗の基本情報・口コミ評価・写真・営業時間・Google マップへのリンク・公式サイト URL
- 使用機能：Text Search / Place Details / Place Photos
- `X-Goog-FieldMask` で必要な項目だけを取得（項目によって料金が変わるため）
- ドキュメント：https://developers.google.com/maps/documentation/places/web-service/overview

### ホットペッパーグルメ API（グルメサーチ API）
- 役割：日本国内の飲食店情報、ジャンル・予算・個室・禁煙・営業時間・定休日・アクセス・設備・店舗ページ URL
- ドキュメント：https://webservice.recruit.co.jp/doc/hotpepper/reference.html

### Gemini API
- 役割：自由記述の解釈 → 構造化された検索条件（重視する条件・キーワード・予算・推薦文用のフレーズ）
- `responseMimeType: "application/json"` と `responseJsonSchema` で JSON を指定し、受け取った後に必ず検証
- 送信するのは**ユーザーの入力とアプリ独自の条件リストだけ**。店舗データは送りません
- モデルは環境変数 `GEMINI_MODEL` で変更可能。未指定時は `lib/config.ts` の既定値（`gemini-3.5-flash-lite`。開発時点で公式のモデル一覧に掲載されていた一般提供の軽量モデル）を使います
- ドキュメント：https://ai.google.dev/gemini-api/docs

## 6. ディレクトリ構成

```
kadai04-weather/              ← リポジトリのルート（= Scene. のプロジェクト）
├── app/                      … 画面（ページ）と API（Route Handler）
│   ├── layout.tsx            … 全ページ共通のレイアウト（フォント・ヘッダー・フッター）
│   ├── globals.css           … デザイントークン（色・フォント）とスケルトンUI
│   ├── page.tsx              … トップページ
│   ├── results/page.tsx      … 検索結果ページ
│   ├── restaurants/[id]/page.tsx … 店舗詳細ページ
│   ├── favorites/page.tsx    … お気に入りページ
│   └── api/
│       ├── search/route.ts            … POST 検索
│       ├── restaurants/[id]/route.ts  … GET 店舗詳細
│       └── photos/route.ts            … GET Google 写真の中継（ライブのみ）
├── components/               … UI コンポーネント
│   ├── Header.tsx / Footer.tsx / ModeBanner.tsx / Logo.tsx
│   ├── Hero.tsx / SearchSection.tsx / SearchForm.tsx
│   ├── SceneSelector.tsx / PreferenceSelector.tsx
│   ├── ResultsView.tsx / RestaurantCard.tsx / ComparisonTable.tsx
│   ├── MatchScore.tsx / ConditionList.tsx / ServiceNotice.tsx
│   ├── RestaurantDetailView.tsx / Photo.tsx / ExternalLinks.tsx
│   ├── FavoriteButton.tsx / FavoritesView.tsx / FavoritesNavLink.tsx / FeedbackForm.tsx
│   └── LoadingState.tsx / EmptyState.tsx
├── lib/
│   ├── core/                 … ★ビジネスロジック（外部 API を知らない）
│   │   ├── ports.ts          … インターフェイス（RestaurantSource・FreeTextInterpreter・PhotoResolver）
│   │   └── restaurantService.ts … 検索・詳細取得。使う取得元は外から受け取る
│   ├── adapters/             … インターフェイスの実装（外部 API ごとの差を吸収する）
│   │   ├── hotpepperSource.ts / googlePlacesSource.ts … API のレスポンス → 共通の Restaurant 型
│   │   ├── interpreters.ts   … Gemini 版・ルールベース版の自由記述解釈
│   │   └── mockSource.ts     … デモ用の架空店舗
│   ├── container.ts          … ★組み立て役。環境変数を見て、どのアダプターを渡すか決める
│   ├── services/             … 外部 API との通信そのもの（サーバー専用）
│   │   ├── googlePlaces.ts / hotpepper.ts / gemini.ts
│   │   ├── mock.ts           … 架空データ検索＋ルールベースの自由記述解釈
│   │   ├── guard.ts          … 外部APIの回数上限・キャッシュ・429時の一時停止
│   │   └── http.ts           … タイムアウト付き fetch・エラー型
│   ├── matching/             … 推薦ロジック（外部 API にも UI にも依存しない）
│   │   ├── buildQuery.ts     … 入力＋解釈結果 → 構造化された検索条件
│   │   ├── deduplicate.ts    … 複数の取得元の同一店舗の照合・統合（取得元はいくつでもよい）
│   │   ├── scoring.ts        … 重み計算・条件確認・適合度
│   │   └── recommend.ts      … 除外・並べ替え・最大3軒・理由と注意点
│   ├── config.ts             … 環境変数の読み込み（サーバー専用）
│   ├── validation.ts         … 入力値の検証・URL クエリとの変換
│   ├── apiClient.ts          … お気に入り一覧で /api を呼ぶ関数（結果の一時保存・重複リクエストの統合）
│   ├── server/pageRequest.ts … ページ（サーバーコンポーネント）用のヘルパー（回数制限など）
│   ├── storage.ts            … LocalStorage の読み書き
│   ├── hooks/useStorage.ts   … LocalStorage を React で使うフック
│   ├── rateLimit.ts          … 簡易レート制限
│   └── display.ts            … 表示用ヘルパー
├── data/
│   ├── scenes.ts             … 12のシーンと評価軸の重み
│   ├── options.ts            … 予算・時間帯・重視する条件の定義
│   └── mockRestaurants.ts    … 架空の店舗 19 件（札幌・東京・大阪）
├── types/                    … 型定義（search / restaurant / api）
├── public/images/            … イラスト（架空店舗用・メインビジュアル・プレースホルダー）
├── scripts/generate-illustrations.mjs … 上記イラストを生成するスクリプト
├── .env.example              … 環境変数のサンプル
├── docs/GUIDE.md             … この開発ガイド
└── README.md                 … 課題提出用の概要
```

**責務の分け方**：「画面（components）」「ビジネスロジック（lib/core・lib/matching）」「アダプター（lib/adapters）」「API 通信（lib/services）」を分けています。
ビジネスロジックは外部 API の形式を知らず、画面はどのモードで動いているかを知りません。

### 外部 API を差し替えられる設計（依存性の注入）

```
  lib/container.ts（組み立て役）
     │ 環境変数を見て、使うアダプターを作って渡す
     ▼
  createRestaurantService(deps) ── lib/core/restaurantService.ts（ビジネスロジック）
     │ deps.sources      : RestaurantSource[]       … 店舗データの取得元（何個でもよい）
     │ deps.interpreter  : FreeTextInterpreter|null … 自由記述の解釈（AI）
     ▼
  インターフェイス（lib/core/ports.ts）だけを使って検索・照合・推薦する
```

- ビジネスロジックは `lib/services` も `lib/adapters` も import しません。外部 API を知らないので、API が変わっても修正は不要です。
- 例：別のグルメ API を追加するときは、`RestaurantSource` を実装したアダプターを `lib/adapters/` に作り、`lib/container.ts` の `sources` に加えるだけです。
- 例：Gemini を別の AI に替えるときは、`FreeTextInterpreter` を実装して `interpreter` に渡すだけです。
- モックモードも「デモ用の取得元（`mockSource.ts`）を渡す」だけで、ビジネスロジックに分岐はありません。
- テスト（`tests/restaurantService.test.ts`、`npm test`）では、偽物の取得元を渡して、本物の API やキーなしでビジネスロジックを確かめています。

## 7. アプリ全体の処理フロー

### 7-1. 全体像（フロントエンド → バックエンド → 外部 API → 画面）

検索結果と店舗詳細のページは、**サーバーコンポーネント**でデータを取得して描画します（Next.js の App Router の基本的な形）。
ブラウザから API を呼んで結果を待つ処理（`useEffect` + `fetch`）はありません。

```
┌──────── ブラウザ ────────┐      ┌──────────────── サーバー（Next.js）──────────────────┐      ┌── 外部 API ──┐
│ ① SearchForm で条件を入力 │      │                                                      │      │              │
│    ↓ URL に条件を載せて遷移│      │                                                      │      │              │
│ ② /results?scene=...  ───┼────▶ │ ③ app/results/page.tsx（サーバーコンポーネント）       │      │              │
│                          │      │    ・URL の条件を検証 → 見出しを先に表示（Suspense）   │      │              │
│                          │      │    ・回数制限を確認                                    │      │              │
│                          │      │ ④ getRestaurantService().search()（lib/container.ts）  │      │              │
│                          │      │    ├ mock：デモ用の取得元（架空データ）                 │      │              │
│                          │      │    └ live：Gemini ────────────────────────────────────┼────▶ │ Gemini       │
│                          │      │            ホットペッパー ┐ 並列（Promise.allSettled） ┼────▶ │ ホットペッパー │
│                          │      │            Google Places ┘ ───────────────────────────┼────▶ │ Google Places│
│                          │      │    ↓ ⑤ アダプターで共通の型へ → deduplicate（照合）    │ ◀─── │              │
│                          │      │    ↓ ⑥ recommend（除外・並べ替え・最大3軒・理由）      │      │              │
│ ⑧ 画面に表示 ◀────────────┼───── │ ⑦ 結果を HTML（RSC）として描画して送る（ストリーミング）│      │              │
│   操作する部分だけが       │      │   （APIキーや外部APIの生データはブラウザに渡さない）   │      │              │
│   クライアントコンポーネント│      │                                                      │      │              │
└──────────────────────────┘      └──────────────────────────────────────────────────────┘      └──────────────┘
```

**サーバーとクライアントの分担**

| 部分 | 種類 | 理由 |
|---|---|---|
| 検索結果・店舗詳細のページ（`app/results/page.tsx`、`app/restaurants/[id]/page.tsx`） | サーバー | サーバーで検索して描画する。APIキーはサーバーの中だけで使う |
| 店舗カード・比較表・詳細の本体・サービスの状態表示 | サーバー | 表示するだけなので、ブラウザに JavaScript を送らない |
| 「カード／比較表」の切り替え（`ResultsSwitcher.tsx`） | クライアント | 表示の切り替えという状態を持つ |
| 検索フォーム、お気に入りボタン、利用後の評価、再試行ボタン | クライアント | 入力やクリックなどの操作を扱う |
| お気に入り一覧（`FavoritesView.tsx`） | クライアント | ブラウザの LocalStorage に保存した店舗IDを読むため、`/api/restaurants/[id]` から店舗情報を取得する |

**ポイント**
- ブラウザは外部 API に**直接アクセスしません**。検索と詳細はサーバーコンポーネントの中で、お気に入り一覧は自分のサーバー（`/api/...`）を経由して取得します。だから APIキーがブラウザに漏れません。
- `app/api/search/route.ts` は、同じ検索を JSON で受け取れる API として残しています（画面からは使っていません）。
- 「モックかライブか」の切り替えは `lib/container.ts` で渡すアダプターを変えるだけです。ビジネスロジックと画面のコードはどちらでも同じです。
- 検索条件は URL に載せているので、再読み込み・ブラウザの「戻る」・URL の共有でも同じ結果を再現できます。
- 「再検索する」ボタンは `router.refresh()` で、サーバー側でページを描画し直します。

### 7-2. 推薦ロジックの流れ（`lib/matching/`）

1. **条件の構造化**（`buildQuery.ts`）：フォームの入力＋自由記述の解釈結果を統合し、シーンの重みに「重視する条件」の分（+10%ずつ）を足して正規化
2. **候補の取得**：渡されたすべての取得元（`RestaurantSource`）に並列で問い合わせる（モックはデモ用の取得元が1つだけ）
3. **正規化**（各アダプター）：API ごとに違う形式を共通の `Restaurant` 型へ。取得元は `Fact { value, source }` で保持
4. **照合**（`deduplicate.ts`）：店名の類似度（bigram）0.6以上かつ距離 80m 以内、または電話番号の一致で同一店舗と判定。候補が複数あるなど確信がない場合は統合しない
5. **条件の確認**（`scoring.ts`）：予算・時間帯・人数・重視する条件を「満たす／満たさない／未確認」に分類
6. **除外**：必須条件・基本条件を「満たさない」と**確認できた**店舗だけを除外（未確認は除外せず、注意点に記載）
7. **並べ替え**：モックはシーン適合度（60点未満は除外）、ライブは確認できた条件の数（口コミ評価の順ではない）
8. **最大3軒**を選び、確認できた事実だけから推薦理由・注意点・未確認事項を組み立てる

### 7-3. シーン別の重み付け（抜粋）

| シーン | 重み |
|---|---|
| ビジネス会食 | 会話のしやすさ 30% / 空間・雰囲気 25% / 接客 20% / 料理 15% / アクセス 10% |
| デート | 空間・雰囲気 35% / 料理 25% / 特別感 20% / 会話のしやすさ 15% / アクセス 5% |
| 一人時間 | 入りやすさ 35% / 居心地 25% / 料理 20% / 予算 15% / アクセス 5% |

その他 9 シーンの重みは `data/scenes.ts` を参照してください。

## 8. ローカルでの起動方法

必要なもの：Node.js 20 以上（開発時は v22 で確認）、npm

```bash
git clone https://github.com/kana0188/kadai04-weather.git
```

```bash
cd kadai04-weather
```

```bash
npm install
```

```bash
npm run dev
```

ブラウザで http://localhost:3000 を開きます。APIキーや `.env.local` がなくても、モックモードで起動します。

その他のコマンド：

| コマンド | 内容 |
|---|---|
| `npm run build` | 本番用ビルド（型チェックを含む） |
| `npm run start` | ビルド結果で起動 |
| `npm run lint` | ESLint によるチェック |
| `npm test` | ビジネスロジックのテスト（偽物の取得元を渡して確認） |
| `node scripts/generate-illustrations.mjs` | 架空店舗用イラストの再生成 |

> 初回の `npm run dev` / `npm run build` では、`next/font` が Google Fonts からフォントを取得します（インターネット接続が必要）。

## 9. モックモードの使い方

`API_MODE` が未設定、または `mock` のときはモックモードです。

- 外部 API には**一切通信しません**（APIキー不要）
- 画面上部に「**DEMO MODE｜サンプルデータ**」と表示されます
- 店舗はすべて架空です（`data/mockRestaurants.ts` の 19 件）。写真の代わりに「ILLUSTRATION｜架空店舗」と表示されたイラストを使い、予約 URL・公式サイト URL は設定していません
- 自由記述は Gemini の代わりに、キーワード辞書によるルールベースで解釈します（`lib/services/mock.ts`）

**検索できるエリア**：札幌・東京・大阪（例：`札幌`、`すすきの`、`銀座`、`表参道`、`恵比寿`、`新宿`、`梅田`、`なんば`、`北浜`）
それ以外のエリア（例：`福岡`）を入力すると、無関係な店舗を出さずに「デモデータはご用意していません」と案内します。

試してみると違いが分かる例：

| 入力 | 結果の例 |
|---|---|
| ビジネス会食・札幌・4名・20,000円・個室（必須） | 完全個室の和食店、ホテルレストラン（居酒屋は除外） |
| デート・東京・ディナー | 創作フレンチ・寿司・鉄板焼き |
| 一人時間・神田駅・ランチ・3,000円 | そばのカウンター店 1軒だけ（無理に3軒にしない） |
| 記念日・梅田・3,000円 | 該当なし → 条件の見直しを提案 |
| 自由記述「個室は絶対。予算は2万円」 | 個室が必須に、予算が 20,000円以内 に自動設定 |

## 10. APIキーの取得方法

> ⚠️ どの API も、取得前に**利用規約と料金**を必ず確認してください。

### Google Places API（New）
1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクトを作成
2. 「API とサービス」→「ライブラリ」で **Places API (New)** を有効化（請求先アカウントの設定が必要）
3. 「認証情報」→「認証情報を作成」→「API キー」
4. キーの制限で、利用できる API を **Places API (New)** のみに制限することを推奨
5. 料金：https://developers.google.com/maps/documentation/places/web-service/usage-and-billing/

### ホットペッパーグルメ API
1. [リクルート WEBサービス](https://webservice.recruit.co.jp/) で新規登録（メールアドレス）
2. 届いたメールに記載された API キーを控える

### Gemini API
1. [Google AI Studio](https://aistudio.google.com/) にログイン
2. 「Get API key」から API キーを作成
3. 利用するモデル名を[モデル一覧](https://ai.google.dev/gemini-api/docs/models)で確認（モデルは頻繁に更新されます）

## 11. ライブモードへの切り替え方法

1. `.env.example` をコピーして `.env.local` を作成します（`.env.local` は Git の管理対象外です）

   ```bash
   cp .env.example .env.local
   ```

2. `.env.local` を編集します

   ```
   API_MODE=live
   GOOGLE_PLACES_API_KEY=取得したキー
   HOTPEPPER_API_KEY=取得したキー
   GEMINI_API_KEY=取得したキー
   GEMINI_MODEL=
   ```

3. 開発サーバーを再起動します（環境変数は起動時に読み込まれます）

**一部のキーだけでも動きます**
- ホットペッパーのキーだけ → ホットペッパーの情報で検索（個室・禁煙・予算を確認できる）
- Google のキーだけ → Google の情報で検索（個室・禁煙は「未確認」になる）
- Gemini のキーがない → 自由記述はルールベースで解釈
- 店舗 API のキーが1つもない → 「実在店舗を検索できません」と表示し、架空店舗は出しません

キーが未設定・エラーのサービスは、画面上部と検索結果に表示されます。

**Vercel にデプロイする場合**：「Project Settings → Environment Variables」に同じ変数を登録します（`NEXT_PUBLIC_` は付けない）。

## 12. 各 API サービスファイルの役割

| ファイル | 役割 | 外部への通信 |
|---|---|---|
| `lib/container.ts` | 組み立て役。`API_MODE` と APIキーを見て、使うアダプターを作り、ビジネスロジックに渡す | なし |
| `lib/core/restaurantService.ts` | 検索・詳細取得のビジネスロジック。渡された取得元の成功・失敗をまとめて `ServiceStatus` にする | アダプター経由 |
| `lib/adapters/*.ts` | インターフェイスの実装。検索条件を各 API の問い合わせに変換し、レスポンスを共通の `Restaurant` 型にそろえる | 下記ファイル経由 |
| `lib/services/googlePlaces.ts` | Text Search（`POST /v1/places:searchText`）、Place Details（`GET /v1/places/{id}`）、Place Photos（`GET /v1/{photo}/media?skipHttpRedirect=true`） | places.googleapis.com |
| `lib/services/hotpepper.ts` | グルメサーチ API（キーワード・個室・禁煙・ランチで絞り込み、ID 指定で1件取得）。エラーが 200 で返る仕様にも対応 | webservice.recruit.co.jp |
| `lib/services/gemini.ts` | `generateContent` に JSON Schema を渡して構造化 JSON を受け取り、`validateInterpretation()` で検証 | generativelanguage.googleapis.com |
| `lib/services/mock.ts` | 架空データのエリア検索、ルールベースの自由記述解釈 | **なし** |
| `lib/services/http.ts` | タイムアウト（8秒）付き fetch、キーを含まないエラーメッセージ | — |

**リクエストとレスポンスの読み方（例：Google Text Search）**

```ts
// リクエスト：キーはヘッダー、取得項目は FieldMask で指定
await fetch("https://places.googleapis.com/v1/places:searchText", {
  method: "POST",
  headers: {
    "X-Goog-Api-Key": apiKey,
    "X-Goog-FieldMask": "places.id,places.displayName,places.rating,...",
  },
  body: JSON.stringify({ textQuery: "銀座 和食 レストラン", languageCode: "ja", pageSize: 10 }),
});
// レスポンス：{ places: [{ id, displayName: { text }, rating, ... }] }
// → lib/adapters/googlePlacesSource.ts で共通の Restaurant 型へ変換
```

## 13. API 通信におけるセキュリティ対策

| 対策 | 実装箇所 |
|---|---|
| APIキーはサーバーの環境変数でのみ扱い、`NEXT_PUBLIC_` を付けない | `lib/config.ts` |
| 外部 API への通信はすべてサーバー側（Route Handler → サービス層） | `app/api/**`、`lib/services/**` |
| Google の写真はサーバーで `photoUri`（キーを含まない URL）を取得してリダイレクト | `app/api/photos/route.ts` |
| Google / Gemini のキーは URL ではなくヘッダーで送る | `googlePlaces.ts`、`gemini.ts` |
| ログにキーや URL を出さない（サービス名・メッセージ・ステータスのみ） | `http.ts` の `describeError()` |
| 入力値の検証（シーン・人数・予算は許可リスト、文字数制限、制御文字除去） | `lib/validation.ts` |
| 店舗 ID・写真名・モデル名の形式チェック（任意の URL へのアクセスを防ぐ） | 各アダプターの `isValidId()`、`googlePlaces.ts`、`gemini.ts` |
| タイムアウト（8秒） | `lib/services/http.ts` |
| 簡易レート制限（検索 20回/分、詳細・写真 60回/分）。超えたら 429 と `Retry-After`（待ち秒数）を返す | `lib/rateLimit.ts` |
| 不要なリクエストの削減（自由記述がなければ AI を呼ばない、詳細ページでは AI を呼ばない、FieldMask） | `lib/core/restaurantService.ts` |
| 外部 API のレスポンスを Next.js のキャッシュに保存しない（`cache: "no-store"`） | `lib/services/http.ts` |
| 外部 API ごとの呼び出し回数の上限（ホットペッパー 30回/分、Google 30回/分、Gemini 8回/分） | `lib/services/guard.ts` |
| 外部 API から 429 が返ったら、指定された時間（なければ60秒）そのサービスを呼ばない | `lib/services/guard.ts` |
| 短時間のキャッシュ（ホットペッパー10分、Gemini の解釈30分）。Google の結果は規約に配慮してキャッシュせず、同時に来た同じ問い合わせの統合のみ | `lib/services/guard.ts` |
| 検索結果・店舗詳細はサーバーコンポーネントで取得するため、ブラウザの動き（再表示など）でAPIが何度も呼ばれない。ページにも API と同じ回数制限をかける | `app/results/page.tsx`、`lib/server/pageRequest.ts` |
| お気に入り一覧：結果の一時保存（5分）、同じリクエストの統合、店舗詳細の同時取得は2件まで、429 の待ち時間中は送信しない | `lib/apiClient.ts` |
| ブラウザ側：検索ボタン・再試行ボタンの連打防止、429 のときは残り秒数を表示してボタンを押せなくする | `SearchForm.tsx`、`RetryButton.tsx` |
| エラーは必ず画面に表示する：外部 API ごとの失敗理由（キーや URL を含まない文だけ）、通信失敗・HTTP エラー、保存データの破損・保存失敗、予期しない例外（`error.tsx`）、存在しないページ（`not-found.tsx`） | `ServiceNotice.tsx`、`StorageNotice.tsx`、`app/error.tsx` ほか |
| 一部の API が失敗しても、利用できる情報で検索を継続 | `Promise.allSettled` |

**確認済み**：ダミーのキーを設定してビルドし、ビルド成果物（`.next/`）にキーの値が含まれないことを確認しています。

## 14. 実データ利用時の注意事項

ライブモードを公開する前に、各サービスの最新の規約を必ず再確認してください。

- **Google Maps Platform**
  - [Places API ポリシー](https://developers.google.com/maps/documentation/places/web-service/policies)：Google マップ以外の地図上に表示しない、帰属表示を行う、などの条件があります
  - 写真の撮影者クレジット（`authorAttributions`）は写真の上に表示しています
  - Place ID 以外のデータは長期保存しない前提で、お気に入りには**店舗 ID とユーザー自身の入力だけ**を保存しています
- **ホットペッパーグルメ**
  - [利用ガイドライン](https://webservice.recruit.co.jp/doc/hotpepper/guideline.html)に従い、ライブモードではフッターに「Powered by ホットペッパーグルメ Webサービス」を表示しています
- **データの統合・加工・AI への送信**
  - 2つのサービスの情報を統合する場合も、項目ごとに取得元を表示しています（詳細ページの「店舗情報」）
  - 統合や加工の可否が不明な場合は、取得元ごとに分けて表示する方針です
  - **店舗データを Gemini に送る処理は実装していません**（規約上の許容範囲が確認できるまで）
- **独自評価の数値**
  - ライブモードでは「シーン適合度」の数値を**表示しません**。確認できた条件と未確認の条件だけを表示します
  - 雰囲気・会話のしやすさなどは推測で補わず「未確認」と表示します
- **空席**：空席状況は取得していないため、予約可能とは断定しません
- **料金**：Google Places は取得する項目（FieldMask）によって料金区分が変わります。`rating` や `websiteUri`、`regularOpeningHours` などは上位の区分になる場合があるため、利用前に料金ページで確認してください

## 15. 今後の拡張案

- 「おすすめ理由」の文章テンプレート自体を Gemini で生成する（現在はコード内のテンプレート＋Gemini が生成するシーンのフレーズ）
- 自分の評価（料理・雰囲気・接客・会話）を次回の重み付けに反映するパーソナライズ
- 予算コード（ホットペッパーの `budget`）を使った検索段階での絞り込み
- 結果の共有（URL を相手に送る）・候補を相手と一緒に選ぶ機能
- 地図表示（Google マップ埋め込み）、移動時間（Routes API）
- Vitest などによる単体テスト・Playwright による E2E テストの自動化
- Vercel でのレート制限を Upstash Redis などで厳密に行う

## 16. 未実装・未検証の項目

**今回の範囲外として実装していないもの**：ログイン、データベース、アプリ内決済・予約、空席確認、カレンダー連携、Routes API、地図の埋め込み、相手のプロフィール管理、高度なパーソナライズ、SNS、管理画面、課金

**未検証**
- ライブ API との疎通（APIキー未取得のため）。確認できているのは次の2点です
  - キー未設定時：外部へ通信せず「利用できないサービス」を表示する
  - 無効なキー（ダミー）：Google・Gemini がエラーを返しても止まらず、ルールベースの解釈に切り替えて「取得できません」と表示する
- 実データでの店舗照合（`deduplicate.ts`）の精度と、ホットペッパーの各項目の表記ゆれ
- Gemini の `responseJsonSchema` を使った応答の実際の形（受け取り後の検証と、失敗時のルールベースへの切り替えは実装済み）
- ホットペッパーのキーワード検索で、エリア＋ジャンルの組み合わせがどの程度ヒットするか
- 各規約の最終確認（データの保存期間、加工・統合の可否、AI への送信可否）

**既知の制約**
- レート制限はサーバーのメモリ上の簡易実装のため、再起動でリセットされ、複数インスタンスでは厳密ではありません
- LocalStorage はブラウザごとの保存のため、別の端末・ブラウザとは共有されません
- `AGENTS.md` は Next.js 16 が自動生成するファイルです（AI コーディングツール向けの案内）
