"use client";

import { ArrowRight, Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { BUDGET_OPTIONS, TIME_SLOTS } from "@/data/options";
import { LIMITS, toSearchParams, validateSearchInput } from "@/lib/validation";
import type { BudgetMax, PreferenceSelection, SceneId, SearchInput, TimeSlot } from "@/types/search";
import { PreferenceSelector } from "./PreferenceSelector";
import { SceneSelector } from "./SceneSelector";

/** 検索ボタンを続けて押したときに、次の送信を受け付けるまでの間隔 */
const SUBMIT_INTERVAL_MS = 2000;

const AREA_EXAMPLES = ["札幌", "銀座", "表参道", "梅田"];

const FREE_TEXT_PLACEHOLDER =
  "大切な取引先との会食なので、落ち着いて話せるお店がいい。高級感は欲しいけれど、堅苦しすぎない雰囲気が理想。";

/** 各ステップの見出し */
function Step({ no, title, note, children }: { no: string; title: string; note?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-5 border-t border-line pt-8 first:border-t-0 first:pt-0">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-baseline gap-4">
        <span className="font-display text-2xl text-gold italic" aria-hidden>
          {no}
        </span>
        <div>
          <h3 className="font-serif text-lg font-medium text-forest">{title}</h3>
          {note && <p className="mt-0.5 text-xs text-muted">{note}</p>}
        </div>
      </div>
      {children}
    </fieldset>
  );
}

const labelClass = "mb-2 block text-xs tracking-wider text-muted";
const fieldClass =
  "w-full rounded-sm border border-line bg-surface px-4 py-3 text-[15px] text-ink transition-colors placeholder:text-muted/60 hover:border-gold/60 focus:border-forest focus:outline-none";

export function SearchForm({ initial }: { initial?: SearchInput }) {
  const router = useRouter();
  const [scene, setScene] = useState<SceneId | null>(initial?.scene ?? null);
  const [area, setArea] = useState(initial?.area ?? "");
  const [date, setDate] = useState(initial?.date ?? "");
  const [timeSlot, setTimeSlot] = useState<TimeSlot>(initial?.timeSlot ?? "dinner");
  const [people, setPeople] = useState(initial?.people ?? 2);
  const [budgetMax, setBudgetMax] = useState<BudgetMax>(initial?.budgetMax ?? null);
  const [preferences, setPreferences] = useState<PreferenceSelection[]>(initial?.preferences ?? []);
  const [freeText, setFreeText] = useState(initial?.freeText ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  // 画面遷移が終わるまで true になる（ボタンの二重押しを防ぐ）
  const [submitting, startTransition] = useTransition();
  // 連打を防ぐ：前回の送信から少し経つまでは、次の送信を受け付けない
  const lastSubmitAt = useRef(0);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (submitting || Date.now() - lastSubmitAt.current < SUBMIT_INTERVAL_MS) return;
    // サーバーと同じ検証関数で、送信前にもチェックする
    const result = validateSearchInput({ scene, area, date, timeSlot, people, budgetMax, preferences, freeText });
    if (!result.ok) {
      setErrors(result.errors);
      document.getElementById("search-errors")?.focus();
      return;
    }
    setErrors([]);
    lastSubmitAt.current = Date.now();
    // 検索条件はURLに載せて結果ページへ（再読み込みしても同じ結果を表示できる）
    startTransition(() => router.push(`/results?${toSearchParams(result.value).toString()}`));
  };

  const sceneMissing = errors.some((e) => e.includes("シーン"));
  const areaMissing = errors.some((e) => e.includes("エリア"));

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-10">
      <Step no="01" title="利用シーン" note="どなたと、どんな時間を過ごしますか？">
        <SceneSelector value={scene} onChange={setScene} invalid={sceneMissing} />
      </Step>

      <Step no="02" title="基本条件" note="料理のジャンルは選ばなくても大丈夫です。">
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="area" className={labelClass}>
              エリア（駅名・市区町村名など）<span className="ml-1 text-gold">*</span>
            </label>
            <input
              id="area"
              type="text"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              maxLength={LIMITS.areaMaxLength}
              placeholder="例：銀座、札幌駅、梅田"
              autoComplete="off"
              aria-invalid={areaMissing || undefined}
              className={`${fieldClass} ${areaMissing ? "border-danger" : ""}`}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>例：</span>
              {AREA_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setArea(ex)}
                  className="rounded-full border border-line px-3 py-1 transition-colors hover:border-gold hover:text-forest"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="date" className={labelClass}>
              日付（任意）
            </label>
            <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className={fieldClass} />
          </div>

          <div>
            <span className={labelClass} id="time-label">
              時間帯
            </span>
            <div role="radiogroup" aria-labelledby="time-label" className="grid grid-cols-4 rounded-sm border border-line bg-surface p-1">
              {TIME_SLOTS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={timeSlot === t.value}
                  onClick={() => setTimeSlot(t.value)}
                  className={`rounded-[3px] py-2 text-sm transition-colors ${
                    timeSlot === t.value ? "bg-forest text-ivory" : "text-muted hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className={labelClass} id="people-label">
              人数
            </span>
            <div className="flex items-center rounded-sm border border-line bg-surface" aria-labelledby="people-label">
              <button
                type="button"
                onClick={() => setPeople((n) => Math.max(LIMITS.peopleMin, n - 1))}
                disabled={people <= LIMITS.peopleMin}
                aria-label="人数を減らす"
                className="p-3.5 text-forest transition-colors hover:text-gold disabled:opacity-30"
              >
                <Minus className="size-4" strokeWidth={1.6} />
              </button>
              <output className="flex-1 text-center text-[15px]" aria-live="polite">
                {people}名
              </output>
              <button
                type="button"
                onClick={() => setPeople((n) => Math.min(LIMITS.peopleMax, n + 1))}
                disabled={people >= LIMITS.peopleMax}
                aria-label="人数を増やす"
                className="p-3.5 text-forest transition-colors hover:text-gold disabled:opacity-30"
              >
                <Plus className="size-4" strokeWidth={1.6} />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="budget" className={labelClass}>
              一人あたりの予算
            </label>
            <select
              id="budget"
              value={budgetMax ?? ""}
              onChange={(e) => setBudgetMax(e.target.value === "" ? null : (Number(e.target.value) as BudgetMax))}
              className={`${fieldClass} appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%2377776e%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[position:right_1rem_center] bg-no-repeat pr-10`}
            >
              {BUDGET_OPTIONS.map((b) => (
                <option key={b.label} value={b.value ?? ""}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Step>

      <Step no="03" title="重視したいこと" note="いくつでも選べます。個室と禁煙は「必須」にもできます。">
        <PreferenceSelector value={preferences} onChange={setPreferences} />
      </Step>

      <Step no="04" title="ご希望を、言葉で（任意）" note="書かなくても検索できます。書いていただくと、条件の解釈に使います。">
        <div>
          <label htmlFor="freeText" className="sr-only">
            自由記述
          </label>
          <textarea
            id="freeText"
            value={freeText}
            onChange={(e) => setFreeText(e.target.value)}
            maxLength={LIMITS.freeTextMaxLength}
            rows={4}
            placeholder={FREE_TEXT_PLACEHOLDER}
            className={`${fieldClass} resize-y leading-relaxed`}
          />
          <p className="mt-1.5 text-right text-xs text-muted">
            {freeText.length} / {LIMITS.freeTextMaxLength}
          </p>
        </div>
      </Step>

      <div className="space-y-4 border-t border-line pt-8">
        {errors.length > 0 && (
          <div id="search-errors" tabIndex={-1} role="alert" className="rounded-sm border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            <ul className="list-inside list-disc space-y-0.5">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="group flex w-full items-center justify-center gap-3 rounded-sm bg-forest px-8 py-4.5 font-serif text-base tracking-wider text-ivory transition-colors hover:bg-forest-deep disabled:opacity-70 sm:text-lg"
        >
          {submitting ? "お店を探しています…" : "私にぴったりのお店を探す"}
          <ArrowRight className="size-5 text-gold transition-transform group-hover:translate-x-1" strokeWidth={1.5} aria-hidden />
        </button>
        <p className="text-center text-xs text-muted">ご提案は最大3軒まで。数を絞って、選びやすくお届けします。</p>
      </div>
    </form>
  );
}
