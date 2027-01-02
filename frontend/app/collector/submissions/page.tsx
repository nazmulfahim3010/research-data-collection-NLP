"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, AlertTriangle } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { TaxonomyOption } from "@/components/BatchReviewCards";
import { CollectorTabs } from "@/components/CollectorTabs";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch, getToken } from "@/lib/api";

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

export default function MySubmissionsPage() {
  const router = useRouter();
  const [authChecked, setAuthChecked] = useState(false);
  const [sentences, setSentences] = useState<SentenceRow[]>([]);
  const [domains, setDomains] = useState<TaxonomyOption[]>([]);
  const [strata, setStrata] = useState<TaxonomyOption[]>([]);
  const [secondaryTags, setSecondaryTags] = useState<TaxonomyOption[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "approved" | "revision_requested" | "rejected">("all");

  const [revEditingId, setRevEditingId] = useState<string | null>(null);
  const [revEditingText, setRevEditingText] = useState("");
  const [revDomainId, setRevDomainId] = useState("");
  const [revStratumId, setRevStratumId] = useState("");
  const [revSecondaryIds, setRevSecondaryIds] = useState<string[]>([]);
  const [revNotes, setRevNotes] = useState("");
  const [revSourceName, setRevSourceName] = useState("");
  const [revSourceType, setRevSourceType] = useState("news");
  const [revSourceUrl, setRevSourceUrl] = useState("");
  const [revBibRef, setRevBibRef] = useState("");
  const [revPermStatus, setRevPermStatus] = useState("permission_pending");
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  async function loadData() {
    const [tax, list] = await Promise.all([
      apiFetch<{ domains: TaxonomyOption[]; grammatical_tags: TaxonomyOption[] }>("/taxonomies"),
      apiFetch<SentenceRow[]>("/sentences"),
    ]);
    setDomains(tax.domains);
    setStrata(tax.grammatical_tags.filter((t) => t.is_primary_stratum));
    setSecondaryTags(tax.grammatical_tags.filter((t) => !t.is_primary_stratum));
    setSentences(list);
  }

  useEffect(() => {
    const token = getToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    const raw = localStorage.getItem("bdtms_user");
    let role = localStorage.getItem("bdtms_role") || "";
    if (raw) {
      try {
        role = JSON.parse(raw)?.role || role;
      } catch {
        // ignore parse error
      }
    }
    if (role !== "collector" && role !== "admin") {
      router.replace("/annotation");
      return;
    }
    setAuthChecked(true);
    loadData().catch((e) => setMessage({ type: "err", text: e instanceof Error ? e.message : "Failed to load submissions" }));
  }, [router]);

  async function resubmitRevision(id: string) {
    setMessage(null);
    try {
      await apiFetch(`/sentences/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          sentence_text: revEditingText,
          domain_id: revDomainId || undefined,
          primary_structure_id: revStratumId || undefined,
          secondary_tag_ids: revSecondaryIds,
          notes: revNotes || null,
          source: {
            source_name: revSourceName,
            source_type: revSourceType,
            source_url: revSourceUrl || null,
            bibliographic_ref: revBibRef || null,
            permission_status: revPermStatus,
          },
          submit: true,
        }),
      });
      setRevEditingId(null);
      setRevEditingText("");
      setMessage({ type: "ok", text: "Revised sentence and metadata resubmitted to Admin." });
      await loadData();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Resubmission failed" });
    }
  }

  if (!authChecked) {
    return null;
  }

  const reviewedSubmissions = sentences.filter(
    (s) => s.status === "approved" || s.status === "revision_requested" || s.status === "rejected"
  );
  const visibleRows =
    statusFilter === "all" ? reviewedSubmissions : reviewedSubmissions.filter((s) => s.status === statusFilter);

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav title="My Submissions" />
      <main className="mx-auto max-w-7xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CollectorTabs active="submissions" />
          <Link
            href="/collector"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Paragraph Analyzer
          </Link>
        </div>

        {message && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium ${
              message.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {message.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            {message.text}
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="text-lg font-semibold text-slate-900">
                My Submissions (Accepted, Revision &amp; Rejected)
              </h1>
              <p className="text-xs text-slate-500">
                Only you can view your own submission statuses here. For revision items, you can edit the full sentence and metadata before resubmitting.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(["all", "approved", "revision_requested", "rejected"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setStatusFilter(f)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize ${
                    statusFilter === f
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {f.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-2.5">Sentence &amp; Metadata</th>
                  <th className="py-2.5">Words</th>
                  <th className="py-2.5">Length</th>
                  <th className="py-2.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                    <td className="py-3 pr-4 text-slate-900 space-y-1.5">
                      {revEditingId === s.id ? (
                        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Sentence Text</label>
                            <textarea
                              rows={2}
                              aria-label="Edit revision sentence"
                              value={revEditingText}
                              onChange={(e) => setRevEditingText(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                            />
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Domain</label>
                              <select value={revDomainId} onChange={(e) => setRevDomainId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                                {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Primary Stratum</label>
                              <select value={revStratumId} onChange={(e) => setRevStratumId(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                                {strata.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Source Rights Status</label>
                              <select value={revPermStatus} onChange={(e) => setRevPermStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                                <option value="verified_permission">Verified Permission</option>
                                <option value="verified_open_license">Verified Open License</option>
                                <option value="public_domain_verified">Public Domain Verified</option>
                                <option value="permission_pending">Permission Pending</option>
                                <option value="restricted">Restricted</option>
                                <option value="unknown">Unknown</option>
                              </select>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-4">
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Source Name</label>
                              <input aria-label="Revision Source Name" value={revSourceName} onChange={(e) => setRevSourceName(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Source Type</label>
                              <select value={revSourceType} onChange={(e) => setRevSourceType(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs">
                                <option value="news">News / Editorial</option>
                                <option value="book">Book / Textbook</option>
                                <option value="blog">Blog / Social Media</option>
                                <option value="other">Other</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Source URL</label>
                              <input aria-label="Revision Source URL" value={revSourceUrl} onChange={(e) => setRevSourceUrl(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-slate-600 mb-1">Bibliographic Ref</label>
                              <input aria-label="Revision Bibliographic Ref" value={revBibRef} onChange={(e) => setRevBibRef(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                            </div>
                          </div>
                          {secondaryTags.length > 0 && (
                            <div className="flex flex-wrap items-center gap-3">
                              <span className="text-xs font-medium text-slate-600">Secondary Tags:</span>
                              {secondaryTags.map((t) => (
                                <label key={t.id} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                                  <input
                                    type="checkbox"
                                    checked={revSecondaryIds.includes(t.id)}
                                    onChange={(e) =>
                                      setRevSecondaryIds((prev) =>
                                        e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                                      )
                                    }
                                    className="h-3.5 w-3.5 rounded border-slate-300"
                                  />
                                  {t.name}
                                </label>
                              ))}
                            </div>
                          )}
                          <div>
                            <label className="block text-xs font-medium text-slate-600 mb-1">Notes</label>
                            <input aria-label="Revision Notes" value={revNotes} onChange={(e) => setRevNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs" />
                          </div>
                          <div className="flex gap-2">
                            <button type="button" onClick={() => resubmitRevision(s.id)} className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700">
                              Resubmit
                            </button>
                            <button type="button" onClick={() => setRevEditingId(null)} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700">
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p>{s.sentence_text}</p>
                          {s.source && (
                            <p className="text-xs text-slate-500">
                              {s.source.source_name} ({s.source.permission_status})
                            </p>
                          )}
                          {(s.status === "revision_requested" || s.status === "rejected") && s.latest_review_reason && (
                            <p className="text-xs font-medium text-amber-800">
                              Admin Note: {s.latest_review_reason}
                            </p>
                          )}
                        </>
                      )}
                    </td>
                    <td className="py-3 text-slate-700">{s.word_count}</td>
                    <td className="py-3 capitalize text-slate-700">{s.length_category}</td>
                    <td className="py-3 space-y-1">
                      <div><StatusBadge status={s.status} /></div>
                      {s.status === "revision_requested" && revEditingId !== s.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setRevEditingId(s.id);
                            setRevEditingText(s.sentence_text);
                            setRevDomainId(s.domain_id || domains[0]?.id || "");
                            setRevStratumId(s.primary_structure_id || strata[0]?.id || "");
                            setRevSecondaryIds(s.secondary_tag_ids || []);
                            setRevNotes(s.notes || "");
                            setRevSourceName(s.source?.source_name || "");
                            setRevSourceType(s.source?.source_type || "news");
                            setRevSourceUrl(s.source?.source_url || "");
                            setRevBibRef(s.source?.bibliographic_ref || "");
                            setRevPermStatus(s.source?.permission_status || "permission_pending");
                          }}
                          className="text-xs font-semibold text-indigo-600 hover:underline"
                        >
                          Edit &amp; Resubmit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {visibleRows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      No accepted, revision, or rejected sentences in this filter yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
