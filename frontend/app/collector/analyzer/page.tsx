"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { CollectorTabs } from "@/components/CollectorTabs";
import { apiFetch } from "@/lib/api";

interface TaxonomyItem {
  id: string;
  name: string;
  is_primary_stratum?: boolean;
}

interface AnalyzedItem {
  index: number;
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
  suggested_primary_stratum: { id: string | null; name: string; matched_cues: string[] };
  selected: boolean;
  primary_structure_id: string;
  notes: string;
}

interface AnalyzeResponse {
  total_extracted: number;
  summary: {
    total_extracted: number;
    valid_count: number;
    warning_count: number;
    invalid_count: number;
    exact_duplicate_count: number;
    fuzzy_duplicate_count: number;
  };
  items: Omit<AnalyzedItem, "selected" | "primary_structure_id" | "notes">[];
}

export default function ParagraphAnalyzerPage() {
  const [paragraph, setParagraph] = useState("");
  const [domains, setDomains] = useState<TaxonomyItem[]>([]);
  const [strata, setStrata] = useState<TaxonomyItem[]>([]);
  const [domainId, setDomainId] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceType, setSourceType] = useState("news");
  const [sourceUrl, setSourceUrl] = useState("");
  const [bibRef, setBibRef] = useState("");
  const [permStatus, setPermStatus] = useState("permission_pending");
  const [sharedNotes, setSharedNotes] = useState("");

  const [items, setItems] = useState<AnalyzedItem[]>([]);
  const [summary, setSummary] = useState<AnalyzeResponse["summary"] | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  function newKey(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  useEffect(() => {
    apiFetch<{ domains: TaxonomyItem[]; grammatical_tags: TaxonomyItem[] }>("/taxonomies")
      .then((tax) => {
        setDomains(tax.domains);
        setStrata(tax.grammatical_tags.filter((t) => t.is_primary_stratum));
        if (tax.domains[0]) setDomainId(tax.domains[0].id);
      })
      .catch((e) => setStatusMsg({ type: "err", text: e.message }));
  }, []);

  async function analyze(overrideTexts?: string[]) {
    setStatusMsg(null);
    if (!overrideTexts && !paragraph.trim()) {
      setStatusMsg({ type: "err", text: "Please paste a Bangla paragraph before clicking Analyze Paragraph." });
      return;
    }
    setAnalyzing(true);
    try {
      const res = await apiFetch<AnalyzeResponse>("/batches/analyze", {
        method: "POST",
        body: JSON.stringify({
          paragraph,
          sentences_override: overrideTexts ?? null,
        }),
      });
      setSummary(res.summary);
      setIdempotencyKey(newKey());
      setItems(
        res.items.map((it) => ({
          ...it,
          selected: it.is_valid,
          primary_structure_id: it.suggested_primary_stratum.id || strata[0]?.id || "",
          notes: "",
        }))
      );
      if (res.items.length === 0) {
        setStatusMsg({ type: "err", text: "No sentences could be extracted from the input." });
      }
    } catch (err) {
      setStatusMsg({ type: "err", text: err instanceof Error ? err.message : "Analysis failed" });
    } finally {
      setAnalyzing(false);
    }
  }

  async function submitSelected() {
    setStatusMsg(null);
    const chosen = items.filter((i) => i.selected);
    if (chosen.length === 0) {
      setStatusMsg({ type: "err", text: "Select at least one valid sentence to submit." });
      return;
    }
    try {
      const res = await apiFetch<{ batch_id: string; saved_count: number; skipped: { sentence_index: number }[] }>(
        "/batches/submit",
        {
          method: "POST",
          body: JSON.stringify({
            idempotency_key: idempotencyKey || newKey(),
            original_paragraph: paragraph,
            total_extracted: items.length,
            domain_id: domainId,
            notes: sharedNotes || null,
            submit: true,
            source: {
              source_name: sourceName,
              source_type: sourceType,
              source_url: sourceUrl || null,
              bibliographic_ref: bibRef || null,
              permission_status: permStatus,
            },
            sentences: chosen.map((c) => ({
              sentence_index: c.index,
              sentence_text: c.sentence_text,
              primary_structure_id: c.primary_structure_id,
              notes: c.notes || null,
            })),
          }),
        }
      );
      setStatusMsg({
        type: "ok",
        text: `Sent ${res.saved_count} sentence(s) to Admin for approval (${res.skipped.length} skipped). View them in My Collection Batches.`,
      });
      setItems([]);
      setSummary(null);
      setParagraph("");
    } catch (err) {
      setStatusMsg({ type: "err", text: err instanceof Error ? err.message : "Batch submission failed" });
    }
  }

  const estimatedCount = paragraph.trim()
    ? paragraph.split(/[।?!\n]+/).filter((s) => s.trim().length > 0).length
    : 0;
  const selectedCount = items.filter((i) => i.selected).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav title="Paragraph Analyzer" />
      <main className="mx-auto max-w-7xl p-6 space-y-6">
        <CollectorTabs active="analyzer" />

        {statusMsg && (
          <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${statusMsg.type === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
            {statusMsg.type === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold text-slate-900">1. Paste Bangla Paragraph</h1>
            <span className="text-xs text-slate-500">
              {paragraph.length} chars · ~{estimatedCount} estimated sentences
            </span>
          </div>
          <textarea
            rows={5}
            value={paragraph}
            onChange={(e) => setParagraph(e.target.value)}
            placeholder="সম্পূর্ণ বাংলা অনুচ্ছেদ এখানে পেস্ট করুন..."
            className="w-full rounded-xl border border-slate-300 p-3.5 text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
          />
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={analyzing}
              onClick={() => analyze()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {analyzing ? "Analyzing..." : "Analyze Paragraph"}
            </button>
            <button
              type="button"
              onClick={() => {
                setParagraph("");
                setItems([]);
                setSummary(null);
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear Input
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-slate-900">2. Shared Source &amp; Domain Metadata</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <select value={domainId} onChange={(e) => setDomainId(e.target.value)} className="rounded-lg border border-slate-300 p-2.5 text-sm">
              {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder="Source Name *" className="rounded-lg border border-slate-300 p-2.5 text-sm" />
            <select value={permStatus} onChange={(e) => setPermStatus(e.target.value)} className="rounded-lg border border-slate-300 p-2.5 text-sm">
              <option value="verified_permission">Verified Permission</option>
              <option value="verified_open_license">Verified Open License</option>
              <option value="public_domain_verified">Public Domain Verified</option>
              <option value="permission_pending">Permission Pending</option>
              <option value="restricted">Restricted</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <select value={sourceType} onChange={(e) => setSourceType(e.target.value)} className="rounded-lg border border-slate-300 p-2.5 text-sm">
              <option value="news">News / Editorial</option>
              <option value="book">Book / Textbook</option>
              <option value="blog">Blog / Social Media</option>
              <option value="other">Other</option>
            </select>
            <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="Source URL (or Bib Ref)" className="rounded-lg border border-slate-300 p-2.5 text-sm" />
            <input value={bibRef} onChange={(e) => setBibRef(e.target.value)} placeholder="Bibliographic Reference" className="rounded-lg border border-slate-300 p-2.5 text-sm" />
            <input value={sharedNotes} onChange={(e) => setSharedNotes(e.target.value)} placeholder="General Notes (optional)" className="rounded-lg border border-slate-300 p-2.5 text-sm" />
          </div>
        </section>

        {summary && (
          <section className="grid grid-cols-2 gap-3 md:grid-cols-7">
            <div className="rounded-xl border bg-white p-3 text-center"><p className="text-xs text-slate-500">Extracted</p><p className="text-xl font-bold">{summary.total_extracted}</p></div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-center"><p className="text-xs text-emerald-700">Valid</p><p className="text-xl font-bold text-emerald-800">{summary.valid_count}</p></div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-center"><p className="text-xs text-amber-800">Warnings</p><p className="text-xl font-bold text-amber-900">{summary.warning_count}</p></div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-center"><p className="text-xs text-rose-700">Invalid</p><p className="text-xl font-bold text-rose-800">{summary.invalid_count}</p></div>
            <div className="rounded-xl border bg-white p-3 text-center"><p className="text-xs text-slate-500">Exact Dups</p><p className="text-xl font-bold">{summary.exact_duplicate_count}</p></div>
            <div className="rounded-xl border bg-white p-3 text-center"><p className="text-xs text-slate-500">Fuzzy Dups</p><p className="text-xl font-bold">{summary.fuzzy_duplicate_count}</p></div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 text-center"><p className="text-xs text-indigo-700">Selected</p><p className="text-xl font-bold text-indigo-800">{selectedCount}</p></div>
          </section>
        )}

        {items.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">3. Extracted Sentences (Editable &amp; Independently Validated)</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setItems(items.map((i) => ({ ...i, selected: i.is_valid })))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Select All Valid
                </button>
                <button
                  type="button"
                  onClick={() => setItems(items.map((i) => ({ ...i, selected: false })))}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Deselect All
                </button>
                <button
                  type="button"
                  onClick={() => analyze(items.map((i) => i.sentence_text))}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Re-validate All
                </button>
                <button
                  type="button"
                  onClick={submitSelected}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  Send All Selected to Admin ({selectedCount})
                </button>
              </div>
            </div>

            {items.map((item, idx) => (
              <div key={item.index} className={`rounded-2xl border bg-white p-5 shadow-xs space-y-3 ${item.is_valid ? "border-slate-200" : "border-rose-200 bg-rose-50/20"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={item.selected}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].selected = e.target.checked;
                        setItems(next);
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    Sentence #{item.index}
                  </label>
                  <div className="flex items-center gap-3 text-xs text-slate-600">
                    <span>{item.word_count} words ({item.length_category}) · {item.char_count} chars</span>
                    <span className={`rounded-full px-2.5 py-0.5 font-medium ${item.is_valid ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                      {item.is_valid ? "Valid" : "Invalid"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setItems(items.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600"
                      title="Remove sentence"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={item.sentence_text}
                  onChange={(e) => {
                    const next = [...items];
                    next[idx].sentence_text = e.target.value;
                    setItems(next);
                  }}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm text-slate-900"
                />

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      Primary Grammatical Stratum (Suggested: {item.suggested_primary_stratum.name})
                    </label>
                    <select
                      value={item.primary_structure_id}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].primary_structure_id = e.target.value;
                        setItems(next);
                      }}
                      className="w-full rounded-lg border border-slate-300 p-2 text-sm"
                    >
                      {strata.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Sentence Linguistic Notes</label>
                    <input
                      value={item.notes}
                      onChange={(e) => {
                        const next = [...items];
                        next[idx].notes = e.target.value;
                        setItems(next);
                      }}
                      placeholder="Optional note for this sentence"
                      className="w-full rounded-lg border border-slate-300 p-2 text-sm"
                    />
                  </div>
                </div>

                {item.errors.map((err, eIdx) => (
                  <p key={eIdx} className="flex items-center gap-1.5 text-xs font-medium text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" /> {err}
                  </p>
                ))}
                {item.warnings.map((w, wIdx) => (
                  <p key={wIdx} className="flex items-center gap-1.5 text-xs text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5" /> {w}
                  </p>
                ))}
                {item.fuzzy_matches.map((fm) => (
                  <p key={fm.sentence_id} className="text-xs text-amber-800">
                    Fuzzy match ({fm.similarity_score}%): {fm.sentence_text}
                  </p>
                ))}
              </div>
            ))}
          </section>
        )}

        {statusMsg && (
          <div className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${statusMsg.type === "ok" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
            {statusMsg.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            {statusMsg.text}
          </div>
        )}
      </main>
    </div>
  );
}
