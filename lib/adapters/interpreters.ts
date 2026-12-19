/**
 * 自由記述の解釈エンジン用のアダプター（FreeTextInterpreter インターフェイスの実装）
 *
 * - Gemini 版：AIで文章を解釈する
 * - ルールベース版：キーワードで簡易的に解釈する（外部APIを呼ばない。AIが使えないときの代わり）
 *
 * 別のAIに切り替えるときは、FreeTextInterpreter を実装したものを作り、
 * lib/container.ts で渡すものを差し替えるだけで済みます。
 */
import type { FreeTextInterpreter } from "@/lib/core/ports";
import { interpretWithGemini } from "@/lib/services/gemini";
import { interpretFreeTextWithRules } from "@/lib/services/mock";

export function createGeminiInterpreter(apiKey: string, model: string): FreeTextInterpreter {
  return {
    id: "gemini",
    label: "Gemini",
    interpret: (input) => interpretWithGemini(apiKey, model, input),
  };
}

export function createRuleInterpreter(): FreeTextInterpreter {
  return {
    id: "rules",
    label: "キーワードによる簡易解釈",
    interpret: async (input) => interpretFreeTextWithRules(input.freeText),
  };
}
