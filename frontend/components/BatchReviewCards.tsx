"use client";

import { AlertTriangle, Check, CheckCircle2, GitMerge, RefreshCw, Scissors, Sparkles, Trash2 } from "lucide-react";
import { GrammarHelpTooltip } from "@/components/GrammarHelpTooltip";

export interface TaxonomyOption {
  id: string;
  name: string;
  is_primary_stratum?: boolean;
}

export interface GrammarSuggestionItem {
  rule_id: string;
  category: string;
  stratum_slug: string;
  secondary_slug: string | null;
  matched_cues: string[];
  explanation_bn: string;
  quality_label: string;
  confidence: number | null;
  detection_method: string;
  requires_confirmation: boolean;
}

export interface BatchReviewItem {
  index: number;
  original_index: number;
  original_extracted_text: string;
  sentence_text: string;
  word_count: number;
  char_count: number;
  length_category: string;
  is_valid: boolean;
  errors: string[];
  warnings: string[];
  exact_duplicate_id: string | null;
  intra_batch_duplicate_of: number | null;
  fuzzy_matches: { sentence_id: string; sentence_text: string; similarity_score: number }[];
  suggested_primary_stratum: {
    id: string | null;
    slug?: string;
    name: string;
    detection_method?: string;
    quality_label?: string;
    confidence?: string | null;
    matched_cues: string[];
    ruleset_version?: string;
    detected_at?: string;
  };
  suggestions?: GrammarSuggestionItem[];
  confirmation_status?: "unconfirmed" | "confirmed" | "corrected" | "stale";
  selected: boolean;
  primary_structure_id: string;
  secondary_tag_ids: string[];
  notes: string;
}

interface BatchReviewCardsProps {
  items: BatchReviewItem[];
  strata: TaxonomyOption[];
  secondaryTags: TaxonomyOption[];
  submitting: boolean;
  onChangeItems: (next: BatchReviewItem[]) => void;
  onRevalidate: () => void;
  onReextract: () => void;
  onSubmitSelected: () => void;
}

export function BatchReviewCards({
  items,
  strata,
  secondaryTags,
  submitting,
  onChangeItems,
  onRevalidate,
  onReextract,
  onSubmitSelected,
}: BatchReviewCardsProps) {
  const selectedCount = items.filter((i) => i.selected && i.is_valid).length;
  const validCount = items.filter((i) => i.is_valid).length;
  const invalidCount = items.length - validCount;
  const warningCount = items.filter((i) => i.warnings.length > 0 || i.fuzzy_matches.length > 0).length;

  function reindex(list: BatchReviewItem[]): BatchReviewItem[] {
    return list.map((it, i) => ({ ...it, index: i + 1 }));
  }

  function splitAt(idx: number) {
    const target = items[idx];
    const words = target.sentence_text.trim().split(/\s+/);
    if (words.length < 2) return;
    const mid = Math.ceil(words.length / 2);
    const firstText = words.slice(0, mid).join(" ");
    const secondText = words.slice(mid).join(" ");
    const first: BatchReviewItem = { ...target, sentence_text: firstText, confirmation_status: "stale" };
    const second: BatchReviewItem = {
      ...target,
      original_index: target.original_index,
      original_extracted_text: target.original_extracted_text,
      sentence_text: secondText,
      confirmation_status: "stale",
    };
    const next = [...items.slice(0, idx), first, second, ...items.slice(idx + 1)];
    onChangeItems(reindex(next));
  }

  function mergeWithNext(idx: number) {
    if (idx >= items.length - 1) return;
    const curr = items[idx];
    const nxt = items[idx + 1];
    const merged: BatchReviewItem = {
      ...curr,
      sentence_text: `${curr.sentence_text.trim()} ${nxt.sentence_text.trim()}`.trim(),
      confirmation_status: "stale",
    };
    const next = [...items.slice(0, idx), merged, ...items.slice(idx + 2)];
    onChangeItems(reindex(next));
  }

  function confirmSuggestion(idx: number) {
    const next = [...items];
    const suggId = next[idx].suggested_primary_stratum.id;
    if (suggId) {
      next[idx].primary_structure_id = suggId;
    }
    next[idx].confirmation_status = "confirmed";
    onChangeItems(next);
  }

  return (
    <section className="space-y-4" aria-label="Extracted sentences review">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-3 text-center">
          <p className="text-xs text-slate-500">Extracted</p>
          <p className="text-lg font-bold text-slate-900">{items.length}</p>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3 text-center">
          <p className="text-xs text-sky-700">Validation Passed</p>
          <p className="text-lg font-bold text-sky-800">{validCount}</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-center">
          <p className="text-xs text-amber-800">Warnings</p>
          <p className="text-lg font-bold text-amber-900">{warningCount}</p>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-center">
          <p className="text-xs text-rose-700">Invalid</p>
          <p className="text-lg font-bold text-rose-800">{invalidCount}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-center">
          <p className="text-xs text-indigo-700">Selected</p>
          <p className="text-lg font-bold text-indigo-800">{selectedCount}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900">
          Extracted Sentence Review Cards ({items.length})
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onChangeItems(items.map((i) => ({ ...i, selected: i.is_valid })))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Select All Valid
          </button>
          <button
            type="button"
            onClick={() => onChangeItems(items.map((i) => ({ ...i, selected: false })))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Deselect All
          </button>
          <button
            type="button"
            onClick={onReextract}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Re-extract Paragraph
          </button>
          <button
            type="button"
            onClick={onRevalidate}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-validate All
          </button>
          <button
            type="button"
            disabled={submitting || selectedCount === 0}
            onClick={onSubmitSelected}
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? "Sending..." : `Send All Selected to Admin (${selectedCount})`}
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {items.map((item, idx) => {
          const suggestions = item.suggestions && item.suggestions.length > 0
            ? item.suggestions
            : [
                {
                  rule_id: "default",
                  category: item.suggested_primary_stratum.name,
                  stratum_slug: item.suggested_primary_stratum.slug || "general-standard",
                  secondary_slug: null,
                  matched_cues: item.suggested_primary_stratum.matched_cues,
                  explanation_bn: "স্বয়ংক্রিয় ব্যাকরণগত পরামর্শ।",
                  quality_label: item.suggested_primary_stratum.quality_label || "Needs manual review",
                  confidence: null,
                  detection_method: "rule_based",
                  requires_confirmation: true,
                },
              ];

          const confStatus = item.confirmation_status || "unconfirmed";

          return (
            <div
              key={`${item.original_index}-${idx}`}
              data-testid={`batch-card-${item.index}`}
              className={`rounded-xl border bg-white p-4 shadow-xs space-y-3 ${
                item.is_valid ? "border-slate-200" : "border-rose-200 bg-rose-50/20"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={item.selected}
                    disabled={!item.is_valid}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].selected = e.target.checked;
                      onChangeItems(next);
                    }}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                  />
                  Sentence #{item.index}
                </label>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-600">
                    {item.word_count} tokens ({item.length_category})
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium ${
                      item.is_valid
                        ? "bg-sky-50 text-sky-700 ring-1 ring-sky-200"
                        : "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                    }`}
                  >
                    {item.is_valid ? <Check className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                    {item.is_valid ? "Validation passed" : "Invalid"}
                  </span>
                  {confStatus === "confirmed" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200">
                      <CheckCircle2 className="h-3 w-3" /> Contributer Confirmed
                    </span>
                  )}
                  {confStatus === "stale" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800 ring-1 ring-amber-200">
                      Edited — Re-validate needed
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => splitAt(idx)}
                    title="Split sentence"
                    className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-slate-600 hover:bg-slate-50"
                  >
                    <Scissors className="h-3 w-3" /> Split
                  </button>
                  {idx < items.length - 1 && (
                    <button
                      type="button"
                      onClick={() => mergeWithNext(idx)}
                      title="Merge with next sentence"
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-slate-600 hover:bg-slate-50"
                    >
                      <GitMerge className="h-3 w-3" /> Merge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onChangeItems(reindex(items.filter((_, i) => i !== idx)))}
                    title="Remove sentence"
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <textarea
                rows={2}
                aria-label={`Edit sentence ${item.index}`}
                value={item.sentence_text}
                onChange={(e) => {
                  const next = [...items];
                  next[idx].sentence_text = e.target.value;
                  if (next[idx].confirmation_status === "confirmed" || next[idx].confirmation_status === "corrected") {
                    next[idx].confirmation_status = "stale";
                  }
                  onChangeItems(next);
                }}
                className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
              />

              {/* Linguistic Assistance Suggestion Panel */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    Suggested Grammatical Pattern
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => confirmSuggestion(idx)}
                      className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Confirm Suggestion
                    </button>
                  </div>
                </div>

                {suggestions.map((sg, sIdx) => (
                  <div key={sIdx} className="rounded-lg bg-white p-2.5 border border-slate-200 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 inline-flex items-center">
                        {sg.category}
                        <GrammarHelpTooltip categoryName={sg.category} />
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {sg.quality_label}
                      </span>
                    </div>
                    <p className="text-slate-600">
                      <span className="font-medium">Why was this suggested?</span>{" "}
                      {sg.matched_cues.length > 0
                        ? `Detected cues: "${sg.matched_cues.join('", "')}"`
                        : "No specific trigger words matched."}
                    </p>
                    <p className="text-slate-800">{sg.explanation_bn}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Primary Grammatical Stratum (Change Category)
                    <GrammarHelpTooltip
                      categoryName={
                        strata.find((s) => s.id === item.primary_structure_id)?.name || "General / Standard"
                      }
                    />
                  </label>
                  <select
                    aria-label={`Primary stratum for sentence ${item.index}`}
                    value={item.primary_structure_id}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].primary_structure_id = e.target.value;
                      next[idx].confirmation_status =
                        e.target.value === next[idx].suggested_primary_stratum.id ? "confirmed" : "corrected";
                      onChangeItems(next);
                    }}
                    className="w-full rounded-lg border border-slate-300 p-2 text-sm"
                  >
                    {strata.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Secondary Tags &amp; Notes
                  </label>
                  <div className="flex flex-wrap gap-2 mb-1.5">
                    {secondaryTags.map((tag) => {
                      const checked = item.secondary_tag_ids.includes(tag.id);
                      return (
                        <label key={tag.id} className="inline-flex items-center gap-1 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const next = [...items];
                              next[idx].secondary_tag_ids = e.target.checked
                                ? [...item.secondary_tag_ids, tag.id]
                                : item.secondary_tag_ids.filter((id) => id !== tag.id);
                              onChangeItems(next);
                            }}
                          />
                          {tag.name}
                          <GrammarHelpTooltip categoryName={tag.name} />
                        </label>
                      );
                    })}
                  </div>
                  <input
                    value={item.notes}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx].notes = e.target.value;
                      onChangeItems(next);
                    }}
                    placeholder="Optional linguistic note"
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs"
                  />
                </div>
              </div>

              {item.errors.map((err, eIdx) => (
                <p key={eIdx} className="flex items-center gap-1.5 text-xs font-medium text-rose-700">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {err}
                </p>
              ))}
              {item.warnings.map((w, wIdx) => (
                <p key={wIdx} className="flex items-center gap-1.5 text-xs text-amber-700">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {w}
                </p>
              ))}
              {item.fuzzy_matches.map((fm) => (
                <p key={fm.sentence_id} className="text-xs text-amber-800">
                  Fuzzy duplicate warning ({fm.similarity_score}%): {fm.sentence_text}
                </p>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
