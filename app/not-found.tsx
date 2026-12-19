import { SearchX } from "lucide-react";
import Link from "next/link";
import { EmptyState, primaryButtonClass } from "@/components/EmptyState";

/** 存在しないURLを開いたときの画面 */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-16">
      <EmptyState
        icon={SearchX}
        title="ページが見つかりませんでした。（404）"
        actions={
          <Link href="/" className={primaryButtonClass}>
            トップページへ
          </Link>
        }
      >
        <p>URLが間違っているか、ページが移動・削除された可能性があります。</p>
      </EmptyState>
    </div>
  );
}
