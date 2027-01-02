"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CheckCircle2, FilePlus2, SearchCheck } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { BatchReviewCards, BatchReviewItem, GrammarSuggestionItem, TaxonomyOption } from "@/components/BatchReviewCards";
import { CollectorCheatSheet } from "@/components/CollectorCheatSheet";
import { CollectorProgressPanel, CollectorProgressRow, DomainProgressRow, StrataProgressRow } from "@/components/CollectorProgressPanel";
import { CollectorTabs } from "@/components/CollectorTabs";
import { apiFetch } from "@/lib/api";

interface AnalyzeItemRaw {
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
}

interface AnalyzeResponse {
  total_extracted: number;
  items: AnalyzeItemRaw[];
}

interface SentenceRow {
  id: string;
  sentence_text: string;
  word_count: number;
  length_category: string;
  domain_id?: string;
  primary_structure_id?: string;
  secondary_tag_ids?: string[];
  notes?: string | null;
  source?: {
    source_name: string;
    source_type: string;
    source_url?: string | null;
    bibliographic_ref?: string | null;
    permission_status: string;
    license_type?: string | null;
  };
  status: string;
  latest_review_reason?: string | null;
}

interface PersonalProgress {
  total_submitted: number;
  approved_clean_count: number;
  modified_by_reviewer_count: number;
  needs_modification_count: number;
  pending_count: number;
  rejected_count: number;
  right_pct: number;
  accuracy_of_reviewed_pct: number;
}

function makeKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function CollectorPage() {
  const [domains, setDomains] = useState<TaxonomyOption[]>([]);
  const [strata, setStrata] = useState<TaxonomyOption[]>([]);
  const [secondaryTags, setSecondaryTags] = useState<TaxonomyOption[]>([]);
  const [sentences, setSentences] = useState<SentenceRow[]>([]);
  const [text, setText] = useState("");
  const [domainId, setDomainId] = useState("");
  const [stratumId, setStratumId] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceType, setSourceType] = useState("news");
  const [sourceUrl, setSourceUrl] = useState("");
  const [bibRef, setBibRef] = useState("");
  const [permStatus, setPermStatus] = useState("permission_pending");

  const [extractedItems, setExtractedItems] = useState<BatchReviewItem[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [submittingBatch, setSubmittingBatch] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [teamProgress, setTeamProgress] = useState<CollectorProgressRow[]>([]);
  const [domainProgress, setDomainProgress] = useState<DomainProgressRow[]>([]);
  const [strataProgress, setStrataProgress] = useState<StrataProgressRow[]>([]);
  const [totalTarget, setTotalTarget] = useState<number>(1000);
  const [personalProgress, setPersonalProgress] = useState<PersonalProgress | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string; retryable?: boolean } | null>(null);

  const lastAnalyzedTextRef = useRef<string>("");
  const reqSeqRef = useRef<number>(0);

  async function loadAll() {
    const [tax, list, sum, personal] = await Promise.all([
      apiFetch<{ domains: TaxonomyOption[]; grammatical_tags: TaxonomyOption[] }>("/taxonomies"),
      apiFetch<SentenceRow[]>("/sentences"),
      apiFetch<{ total_target?: number; collector_progress: CollectorProgressRow[]; domain_distribution_approved?: DomainProgressRow[]; strata_distribution_approved?: StrataProgressRow[] }>("/analytics/summary"),
      apiFetch<PersonalProgress>("/sentences/personal-progress").catch(() => null),
    ]);
    setDomains(tax.domains);
    const prim = tax.grammatical_tags.filter((t) => t.is_primary_stratum);
    const sec = tax.grammatical_tags.filter((t) => !t.is_primary_stratum);
    setStrata(prim);
    setSecondaryTags(sec);
    if (!domainId && tax.domains[0]) setDomainId(tax.domains[0].id);
    if (!stratumId && prim[0]) setStratumId(prim[0].id);
    setSentences(list);
    setTeamProgress(sum.collector_progress);
    if (sum.domain_distribution_approved) setDomainProgress(sum.domain_distribution_approved);
    if (sum.strata_distribution_approved) setStrataProgress(sum.strata_distribution_approved);
    if (sum.total_target) setTotalTarget(sum.total_target);
    if (personal) {
      setPersonalProgress(personal);
    } else {
      const nonDraft = list.filter((s) => s.status !== "draft");
      const totalSub = nonDraft.length;
      const appClean = nonDraft.filter((s) => s.status === "approved").length;
      const needsMod = nonDraft.filter((s) => s.status === "revision_requested").length;
      const pend = nonDraft.filter((s) => s.status === "submitted" || s.status === "under_review").length;
      const rej = nonDraft.filter((s) => s.status === "rejected").length;
      const revTotal = totalSub - pend;
      setPersonalProgress({
        total_submitted: totalSub,
        approved_clean_count: appClean,
        modified_by_reviewer_count: 0,
        needs_modification_count: needsMod,
        pending_count: pend,
        rejected_count: rej,
        right_pct: totalSub > 0 ? Math.round((appClean / totalSub) * 1000) / 10 : 0,
        accuracy_of_reviewed_pct: revTotal > 0 ? Math.round((appClean / revTotal) * 1000) / 10 : 0,
      });
    }
  }

  useEffect(() => {
    loadAll().catch((e) => setMessage({ type: "err", text: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runAnalyze(overrideTexts?: string[], force = false) {
    const trimmed = text.trim();
    if (!overrideTexts && trimmed.length === 0) {
      setExtractedItems([]);
      setMessage({ type: "err", text: "Please enter a Bangla paragraph first." });
      return;
    }
    if (!overrideTexts && !force && trimmed === lastAnalyzedTextRef.current) {
      return;
    }

    const seq = ++reqSeqRef.current;
    setAnalyzing(true);
    setMessage(null);
    try {
      const res = await apiFetch<AnalyzeResponse>("/batches/analyze", {
        method: "POST",
        body: JSON.stringify({
          paragraph: trimmed,
          sentences_override: overrideTexts ?? null,
        }),
      });
      if (seq !== reqSeqRef.current) return; // Ignore stale response
      lastAnalyzedTextRef.current = trimmed;

      const mapped: BatchReviewItem[] = res.items.map((it) => ({
        ...it,
        original_index: it.index,
        original_extracted_text: it.sentence_text,
        confirmation_status: "unconfirmed",
        selected: it.is_valid,
        primary_structure_id: it.suggested_primary_stratum.id || strata[0]?.id || "",
        secondary_tag_ids: [],
        notes: "",
      }));
      setExtractedItems(mapped);
      setIdempotencyKey(makeKey());

      if (mapped.length === 0) {
        setMessage({ type: "err", text: "No valid sentences could be extracted from the input." });
      }
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Extraction failed" });
    } finally {
      if (seq === reqSeqRef.current) setAnalyzing(false);
    }
  }

  useEffect(() => {
    const trimmed = text.trim();
    if (trimmed.length < 10) {
      setExtractedItems([]);
      lastAnalyzedTextRef.current = "";
      return;
    }
    const timer = setTimeout(() => {
      runAnalyze(undefined, false);
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  async function submitBatchToAdmin() {
    setMessage(null);
    const chosen = extractedItems.filter((i) => i.selected && i.is_valid);
    if (chosen.length === 0) {
      setMessage({ type: "err", text: "Select at least one valid sentence to send to Admin." });
      return;
    }
    const key = idempotencyKey || makeKey();
    if (!idempotencyKey) setIdempotencyKey(key);

    setSubmittingBatch(true);
    try {
      const res = await apiFetch<{ batch_id: string; saved_count: number; skipped: { sentence_index: number }[]; idempotent_replay?: boolean }>(
        "/batches/submit",
        {
          method: "POST",
          body: JSON.stringify({
            idempotency_key: key,
            original_paragraph: text.trim(),
            total_extracted: extractedItems.length,
            domain_id: domainId,
            submit: true,
            source: {
              source_name: sourceName,
              source_type: sourceType,
              source_url: sourceUrl || null,
              bibliographic_ref: bibRef || null,
              permission_status: permStatus,
            },
            sentences: chosen.map((c) => ({
              sentence_index: c.original_index,
              sentence_text: c.sentence_text,
              original_extracted_text: c.original_extracted_text,
              primary_structure_id: c.primary_structure_id,
              secondary_tag_ids: c.secondary_tag_ids,
              notes: c.notes || null,
              grammar_provenance: {
                suggested_primary_slug: c.suggested_primary_stratum.slug,
                matched_cues: c.suggested_primary_stratum.matched_cues,
                detection_method: c.suggested_primary_stratum.detection_method || "rule_based",
                ruleset_version: c.suggested_primary_stratum.ruleset_version || "bn-rules-v1",
                detected_at: c.suggested_primary_stratum.detected_at,
                confirmation_status: c.confirmation_status || "unconfirmed",
              },
            })),
          }),
        }
      );
      setText("");
      setExtractedItems([]);
      setIdempotencyKey("");
      lastAnalyzedTextRef.current = "";
      setMessage({
        type: "ok",
        text: `Sent ${res.saved_count} sentence(s) to Admin for approval (${res.skipped.length} skipped).`,
      });
      await loadAll();
    } catch (err) {
      setMessage({
        type: "err",
        text: err instanceof Error ? err.message : "Batch submission failed",
        retryable: true,
      });
    } finally {
      setSubmittingBatch(false);
    }
  }

  const hasExtracted = extractedItems.length > 0;

  const lengthChartData = ["short", "medium", "long"].map((cat) => ({
    category: cat.charAt(0).toUpperCase() + cat.slice(1),
    count: sentences.filter((s) => s.length_category === cat).length,
  }));

  const approvedCount = sentences.filter((s) => s.status === "approved").length;
  const pendingCount = sentences.filter((s) => s.status === "submitted" || s.status === "under_review").length;
  const revisionCount = sentences.filter((s) => s.status === "revision_requested").length;
  const reviewedCount = sentences.filter(
    (s) => s.status === "approved" || s.status === "revision_requested" || s.status === "rejected"
  ).length;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav title="Paragraph Analyzer" />
      <main className="mx-auto max-w-7xl p-6 space-y-6">
        <CollectorTabs active="analyzer" />
        <CollectorCheatSheet />

        <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="grid grid-cols-2 gap-4 lg:col-span-1">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-xs font-medium text-slate-500">Total Records</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{sentences.length}</p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
              <p className="text-xs font-medium text-emerald-700">Approved</p>
              <p className="mt-1 text-2xl font-bold text-emerald-800">{approvedCount}</p>
            </div>
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-xs">
              <p className="text-xs font-medium text-indigo-700">Pending Review</p>
              <p className="mt-1 text-2xl font-bold text-indigo-800">{pendingCount}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
              <p className="text-xs font-medium text-amber-800">Needs Revision</p>
              <p className="mt-1 text-2xl font-bold text-amber-900">{revisionCount}</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-2">
            <h2 className="text-sm font-semibold text-slate-800 mb-2">My Collection by Sentence Length</h2>
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={lengthChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="category" tick={{ fill: "#475569", fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {personalProgress && (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Personal Progress Track</h2>
                <p className="text-xs text-slate-500">
                  Your personal accuracy rate, sentences modified by a reviewer, sentences needing modification, and pending review count.
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-right">
                <p className="text-lg font-bold text-emerald-700">{personalProgress.right_pct}% Right</p>
                <p className="text-[11px] text-emerald-700">
                  {personalProgress.accuracy_of_reviewed_pct}% of reviewed clean
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-center">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                  <p className="text-xs font-medium text-emerald-700">Written Right (Clean)</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-800">{personalProgress.approved_clean_count}</p>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
                  <p className="text-xs font-medium text-indigo-700">Modified by Reviewer</p>
                  <p className="mt-1 text-2xl font-bold text-indigo-800">{personalProgress.modified_by_reviewer_count}</p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                  <p className="text-xs font-medium text-amber-800">Needs Modification</p>
                  <p className="mt-1 text-2xl font-bold text-amber-900">{personalProgress.needs_modification_count}</p>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5">
                  <p className="text-xs font-medium text-sky-700">Pending Review</p>
                  <p className="mt-1 text-2xl font-bold text-sky-800">{personalProgress.pending_count}</p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
                  <p className="text-xs font-medium text-rose-700">Rejected</p>
                  <p className="mt-1 text-2xl font-bold text-rose-800">{personalProgress.rejected_count}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-medium text-slate-600">Total Submitted</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{personalProgress.total_submitted}</p>
                </div>
              </div>

              <div className="h-56 w-full flex flex-col items-center justify-center">
                {(() => {
                  const pieData = [
                    { name: "Written Right", value: personalProgress.approved_clean_count, color: "#10b981" },
                    { name: "Modified by Reviewer", value: personalProgress.modified_by_reviewer_count, color: "#6366f1" },
                    { name: "Needs Modification", value: personalProgress.needs_modification_count, color: "#f59e0b" },
                    { name: "Pending", value: personalProgress.pending_count, color: "#0ea5e9" },
                    { name: "Rejected", value: personalProgress.rejected_count, color: "#e11d48" },
                  ].filter((d) => d.value > 0);
                  if (pieData.length === 0) {
                    return <p className="text-xs text-slate-500">Pie chart will appear once you submit sentences.</p>;
                  }
                  return (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={72} label>
                          {pieData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  );
                })()}
              </div>
            </div>
          </section>
        )}

        <CollectorProgressPanel rows={teamProgress} domainRows={domainProgress} strataRows={strataProgress} hideApprovedTarget totalTarget={totalTarget} />

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between text-slate-900">
            <div className="flex items-center gap-2">
              <FilePlus2 className="h-5 w-5 text-indigo-600" />
              <h2 className="text-lg font-semibold">Paragraph Analyzer &amp; Sentence Extraction</h2>
            </div>
            {analyzing && <span className="text-xs font-medium text-indigo-600">Analyzing text...</span>}
          </div>

          {message && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium ${
                message.type === "ok"
                  ? "border-sky-200 bg-sky-50 text-sky-900"
                  : "border-rose-200 bg-rose-50 text-rose-700"
              }`}
            >
              <span className="flex items-center gap-2">
                {message.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                {message.text}
              </span>
              {message.retryable && (
                <button
                  type="button"
                  onClick={submitBatchToAdmin}
                  className="rounded-lg bg-rose-700 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-800"
                >
                  Retry Submit
                </button>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
              Bangla Sentence or Paragraph (UTF-8)
            </label>
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="সম্পূর্ণ বাংলা অনুচ্ছেদ এখানে পেস্ট করুন..."
              className="w-full rounded-xl border border-slate-300 p-3 text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Domain (Shared)</label>
              <select value={domainId} onChange={(e) => setDomainId(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2.5 text-sm">
                {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Source Rights Status (Shared)</label>
              <select value={permStatus} onChange={(e) => setPermStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2.5 text-sm">
                <option value="verified_permission">Verified Permission</option>
                <option value="verified_open_license">Verified Open License</option>
                <option value="public_domain_verified">Public Domain Verified</option>
                <option value="permission_pending">Permission Pending</option>
                <option value="restricted">Restricted</option>
                <option value="unknown">Unknown</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Source Name</label>
              <input value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder="e.g. Prothom Alo" className="w-full rounded-lg border border-slate-300 p-2.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Source Type</label>
              <select value={sourceType} onChange={(e) => setSourceType(e.target.value)} className="w-full rounded-lg border border-slate-300 p-2.5 text-sm">
                <option value="news">News / Editorial</option>
                <option value="book">Book / Textbook</option>
                <option value="blog">Blog / Social Media</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Source URL</label>
              <input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://..." className="w-full rounded-lg border border-slate-300 p-2.5 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Bibliographic Ref</label>
              <input value={bibRef} onChange={(e) => setBibRef(e.target.value)} placeholder="Author, Year, Page" className="w-full rounded-lg border border-slate-300 p-2.5 text-sm" />
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              onClick={() => runAnalyze(undefined, true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              <SearchCheck className="h-4 w-4" />
              Analyze Paragraph
            </button>
            <button
              type="button"
              onClick={() => {
                setText("");
                setExtractedItems([]);
                lastAnalyzedTextRef.current = "";
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          </div>

          {hasExtracted && (
            <BatchReviewCards
              items={extractedItems}
              strata={strata}
              secondaryTags={secondaryTags}
              submitting={submittingBatch}
              onChangeItems={setExtractedItems}
              onRevalidate={() => runAnalyze(extractedItems.map((i) => i.sentence_text), true)}
              onReextract={() => runAnalyze(undefined, true)}
              onSubmitSelected={submitBatchToAdmin}
            />
          )}
        </section>

        <section className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 shadow-xs flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              My Submissions ({reviewedCount} Accepted, Revision &amp; Rejected)
            </h2>
            <p className="text-xs text-slate-600">
              View your approved, revision-requested, and rejected sentences on a dedicated private sub-page and edit revision items.
            </p>
          </div>
          <Link
            href="/collector/submissions"
            className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Open My Submissions →
          </Link>
        </section>
      </main>
    </div>
  );
}
