/**
 * GET /api/photos?name=places/xxx/photos/yyy
 *
 * Google Places の写真を表示するための中継（プロキシ）です。ライブモードでのみ動作します。
 *
 * なぜ中継が必要？
 *   Place Photos API の URL には APIキーが必要です。ブラウザから直接呼ぶとキーが見えてしまうため、
 *   サーバーでキーを付けて「画像のURL（photoUri）」を取得し、そこへリダイレクトします。
 *   photoUri にはAPIキーが含まれません。
 */
import { connection, NextResponse, type NextRequest } from "next/server";
import { getServerConfig } from "@/lib/config";
import { clientKey, isRateLimited, tooManyRequests } from "@/lib/rateLimit";
import { getPhotoUri, isValidPhotoName } from "@/lib/services/googlePlaces";
import { describeError, ExternalApiError } from "@/lib/services/http";

const PHOTO_LIMIT_PER_MINUTE = 60;

export async function GET(request: NextRequest) {
  // ビルド時に結果が固定されないよう、「リクエストのたびに実行する」ことを明示する
  await connection();
  const config = getServerConfig();
  if (config.mode !== "live" || !config.googlePlacesApiKey) {
    return NextResponse.json({ error: "写真を取得できません。" }, { status: 404 });
  }
  const wait = isRateLimited(`photo:${clientKey(request)}`, PHOTO_LIMIT_PER_MINUTE);
  if (wait) return tooManyRequests("リクエストが多すぎます。", wait);

  const name = request.nextUrl.searchParams.get("name") ?? "";
  // 決まった形式の写真名だけを受け付ける（任意のURLへのアクセスに悪用されないように）
  if (!isValidPhotoName(name)) {
    return NextResponse.json({ error: "写真の指定が正しくありません。" }, { status: 400 });
  }

  try {
    const uri = await getPhotoUri(config.googlePlacesApiKey, name);
    if (!uri) return NextResponse.json({ error: "写真が見つかりません。" }, { status: 404 });
    return NextResponse.redirect(uri, 302);
  } catch (error) {
    console.error(`[scene] photo failed: ${describeError(error)}`);
    if (error instanceof ExternalApiError && error.status === 429) {
      return tooManyRequests("写真を一時的に取得できません。", error.retryAfterSec ?? 60);
    }
    return NextResponse.json({ error: "写真を取得できません。" }, { status: 502 });
  }
}
