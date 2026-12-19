import { CircleAlert } from "lucide-react";
import type { ServiceStatus } from "@/types/api";

/**
 * 外部サービスの利用状況
 * キーが未設定・エラーのサービスがある場合に、何が使えなかったか（理由も含めて）を必ず表示します。
 */
export function ServiceNotice({
  services,
  note = "利用できた情報だけで検索しています。",
}: {
  services: ServiceStatus[];
  note?: string;
}) {
  const problems = services.filter((s) => s.state === "missing-key" || s.state === "error");
  if (problems.length === 0) return null;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-sm border border-caution/30 bg-gold-soft/50 px-4 py-3 text-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-caution" strokeWidth={1.6} aria-hidden />
      <div className="space-y-1">
        <p className="font-medium text-ink">一部のサービスを利用できませんでした</p>
        <ul className="text-xs text-ink/80">
          {problems.map((s) => (
            <li key={s.service}>
              {s.label}：{s.message}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">{note}</p>
      </div>
    </div>
  );
}
