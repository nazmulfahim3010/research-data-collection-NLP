"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, ShieldAlert, Trash2 } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch, getToken } from "@/lib/api";

interface TaxonomyOption {
  id: string;
  name: string;
  is_primary_stratum?: boolean;
}

interface FinalDatasetRow {
  id: string;
  sentence_text: string;
  normalized_text: string;
  word_count: number;
  length_category: string;
  domain_id?: string;
  domain_name?: string | null;
  primary_structure_id?: string;
  primary_structure_name?: string | null;
  secondary_tag_ids?: string[];
  secondary_tag_names?: string[];
  notes?: string | null;
  submitted_by: string;
  submitted_by_username?: string | null;
  submitted_by_role?: string | null;
  collection_date?: string | null;
  extraction_method?: string | null;
  batch_id?: string | null;
  sentence_index?: number | null;
  created_at: string;
  approved_by?: string | null;
  approved_by_username?: string | null;
  approved_at?: string | null;
  approval_reason?: string | null;
  source: {
    source_name: string;
    source_type: string;
    source_url?: string | null;
    bibliographic_ref?: string | null;
    author?: string | null;
    publisher?: string | null;
    license_type?: string | null;
    permission_status: string;
  };
}

export default function FinalDatasetPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [rows, setRows] = useState<FinalDatasetRow[]>([]);
  const [domains, setDomains] = useState<TaxonomyOption[]>([]);
  const [strata, setStrata] = useState<TaxonomyOption[]>([]);
  const [secondaryTags, setSecondaryTags] = useState<TaxonomyOption[]>([]);

  const [search, setSearch] = useState("");
  const [contributorFilter, setContributorFilter] = useState("all");
  const [domainFilter, setDomainFilter] = useState("all");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editedText, setEditedText] = useState("");
  const [editedDomainId, setEditedDomainId] = useState("");
  const [editedStratumId, setEditedStratumId] = useState("");
  const [editedSecondaryIds, setEditedSecondaryIds] = useState<string[]>([]);
  const [editedNotes, setEditedNotes] = useState("");
  const [editedSourceName, setEditedSourceName] = useState("");
  const [editedSourceType, setEditedSourceType] = useState("news");
  const [editedSourceUrl, setEditedSourceUrl] = useState("");
  const [editedBibRef, setEditedBibRef] = useState("");
  const [editedPermStatus, setEditedPermStatus] = useState("unknown");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadData() {
    setError(null);
    const [fin, tax] = await Promise.all([
      apiFetch<FinalDatasetRow[]>("/admin/final-dataset"),
      apiFetch<{ domains: TaxonomyOption[]; grammatical_tags: TaxonomyOption[] }>("/taxonomies"),
    ]);
    setRows(fin);
    setDomains(tax.domains);
    setStrata(tax.grammatical_tags.filter((t) => t.is_primary_stratum));
    setSecondaryTags(tax.grammatical_tags.filter((t) => !t.is_primary_stratum));
  }

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    const raw = localStorage.getItem("bdtms_user");
    let username = "";
    if (raw) {
      try {
        username = (JSON.parse(raw)?.username || "").toLowerCase();
      } catch {
        username = "";
      }
    }
    if (username !== "nazmulfahim3010") {
      setAuthorized(false);
      return;
    }
    setAuthorized(true);
    loadData().catch((e) => setError(e instanceof Error ? e.message : "Failed to load final dataset"));
  }, [router]);

  async function saveEdit(id: string) {
    setError(null);
    setStatusMsg(null);
    setBusyId(id);
    try {
      await apiFetch(`/admin/final-dataset/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          sentence_text: editedText,
          domain_id: editedDomainId || undefined,
          primary_structure_id: editedStratumId || undefined,
          secondary_tag_ids: editedSecondaryIds,
          notes: editedNotes,
          source_name: editedSourceName,
          source_type: editedSourceType,
          source_url: editedSourceUrl || null,
          bibliographic_ref: editedBibRef || null,
          permission_status: editedPermStatus,
        }),
      });
      setEditingId(null);
      setStatusMsg("Sentence and metadata updated.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteSentence(id: string) {
    setError(null);
    setStatusMsg(null);
    setBusyId(id);
    try {
      await apiFetch(`/admin/final-dataset/${id}`, { method: "DELETE" });
      setRows((prev) => prev.filter((r) => r.id !== id));
      if (editingId === id) setEditingId(null);
      setStatusMsg("Sentence deleted from final dataset.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  }

  if (authorized === null) {
    return null;
  }

  if (authorized === false) {
    return (
      <div className="min-h-screen bg-slate-50">
        <AppNav title="Final Approved Dataset" />
        <main className="mx-auto max-w-3xl p-6">
          <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs space-y-3">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" />
            <h1 className="text-xl font-bold text-slate-900">Access Restricted</h1>
            <p className="text-sm text-slate-600">
              Only <span className="font-mono font-semibold">nazmulfahim3010</span> can access the Final Approved Dataset management page.
            </p>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Admin Dashboard
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const qText = search.trim().toLowerCase();
  const filteredRows = rows.filter((row) => {
    if (contributorFilter !== "all" && row.submitted_by !== contributorFilter) return false;
    if (domainFilter !== "all" && row.domain_name !== domainFilter) return false;
    if (!qText) return true;
    return (
      row.sentence_text.toLowerCase().includes(qText) ||
      row.submitted_by.toLowerCase().includes(qText) ||
      (row.submitted_by_username || "").toLowerCase().includes(qText) ||
      row.source.source_name.toLowerCase().includes(qText) ||
      (row.primary_structure_name || "").toLowerCase().includes(qText)
    );
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav title="Final Approved Dataset" />
      <main className="mx-auto max-w-7xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Final Approved Dataset &amp; Metadata ({rows.length})
            </h1>
            <p className="text-xs text-slate-500">
              Owner-only workspace (nazmulfahim3010): inspect, edit, or delete approved sentences and metadata without requiring a review reason.
            </p>
          </div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Admin Dashboard
          </Link>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}
        {statusMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700">
            {statusMsg}
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium text-slate-600">
              Showing {filteredRows.length} of {rows.length} approved sentences
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search sentence, source, or contributor..."
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 min-w-[230px]"
              />
              <select
                value={contributorFilter}
                onChange={(e) => setContributorFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="all">All Contributors</option>
                {Array.from(new Set(rows.map((r) => r.submitted_by))).map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
              <select
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="all">All Domains</option>
                {Array.from(new Set(rows.map((r) => r.domain_name).filter(Boolean))).map((dom) => (
                  <option key={dom as string} value={dom as string}>{dom}</option>
                ))}
              </select>
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {rows.length === 0 ? "No approved sentences in the final dataset yet." : "No approved sentences match your filter."}
            </p>
          ) : (
            <div className="space-y-3">
              {filteredRows.map((row) => (
                <div key={row.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-base font-medium text-slate-900 flex-1">{row.sentence_text}</p>
                    <div className="flex items-center gap-2">
                      <StatusBadge status="approved" />
                      <button
                        type="button"
                        onClick={() => {
                          if (editingId === row.id) {
                            setEditingId(null);
                          } else {
                            setEditingId(row.id);
                            setEditedText(row.sentence_text);
                            setEditedDomainId(row.domain_id || domains[0]?.id || "");
                            setEditedStratumId(row.primary_structure_id || strata[0]?.id || "");
                            setEditedSecondaryIds(row.secondary_tag_ids || []);
                            setEditedNotes(row.notes || "");
                            setEditedSourceName(row.source.source_name || "");
                            setEditedSourceType(row.source.source_type || "news");
                            setEditedSourceUrl(row.source.source_url || "");
                            setEditedBibRef(row.source.bibliographic_ref || "");
                            setEditedPermStatus(row.source.permission_status || "unknown");
                          }
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {editingId === row.id ? "Cancel Edit" : "Edit"}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => deleteSentence(row.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  </div>

                  {editingId === row.id && (
                    <div className="rounded-xl border border-indigo-200 bg-white p-4 space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Sentence Text</label>
                        <textarea
                          rows={2}
                          aria-label="Edit final sentence text"
                          value={editedText}
                          onChange={(e) => setEditedText(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-900"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Domain</label>
                          <select value={editedDomainId} onChange={(e) => setEditedDomainId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
                            {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Primary Stratum</label>
                          <select value={editedStratumId} onChange={(e) => setEditedStratumId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
                            {strata.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Source Rights Status</label>
                          <select value={editedPermStatus} onChange={(e) => setEditedPermStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
                            <option value="verified_permission">Verified Permission</option>
                            <option value="verified_open_license">Verified Open License</option>
                            <option value="public_domain_verified">Public Domain Verified</option>
                            <option value="permission_pending">Permission Pending</option>
                            <option value="restricted">Restricted</option>
                            <option value="unknown">Unknown</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Source Name</label>
                          <input aria-label="Edit final source name" value={editedSourceName} onChange={(e) => setEditedSourceName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Source Type</label>
                          <select value={editedSourceType} onChange={(e) => setEditedSourceType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs">
                            <option value="news">News / Editorial</option>
                            <option value="book">Book / Textbook</option>
                            <option value="blog">Blog / Social Media</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Source URL</label>
                          <input value={editedSourceUrl} onChange={(e) => setEditedSourceUrl(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Bibliographic Ref</label>
                          <input value={editedBibRef} onChange={(e) => setEditedBibRef(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                        </div>
                      </div>
                      {secondaryTags.length > 0 && (
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-xs font-medium text-slate-600">Secondary Tags:</span>
                          {secondaryTags.map((t) => (
                            <label key={t.id} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                              <input
                                type="checkbox"
                                checked={editedSecondaryIds.includes(t.id)}
                                onChange={(e) =>
                                  setEditedSecondaryIds((prev) =>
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
                        <input value={editedNotes} onChange={(e) => setEditedNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => saveEdit(row.id)}
                          className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                        >
                          Save Changes
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 text-xs text-slate-700 md:grid-cols-2 lg:grid-cols-3">
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                      <p className="font-semibold text-indigo-700">
                        Added by: {row.submitted_by}
                        {row.submitted_by_username ? ` (@${row.submitted_by_username})` : ""}
                        {row.submitted_by_role ? ` · ${row.submitted_by_role === "collector" ? "Contributer" : row.submitted_by_role}` : ""}
                      </p>
                      <p className="text-slate-600">
                        Method: <span className="font-medium text-slate-800">{row.batch_id || row.extraction_method === "rule_based_paragraph" ? "Paragraph Batch" : "Single Entry"}</span>
                        {row.collection_date ? ` · Collected: ${row.collection_date}` : ""}
                      </p>
                      <p className="text-slate-600">
                        Approved by: <span className="font-medium text-emerald-700">{row.approved_by || "Admin"}</span>
                        {row.approved_at ? ` · ${new Date(row.approved_at).toLocaleString()}` : ""}
                      </p>
                      {row.approval_reason && (
                        <p className="text-slate-500">Review note: {row.approval_reason}</p>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                      <p><span className="font-semibold text-slate-800">Domain:</span> {row.domain_name || "—"}</p>
                      <p><span className="font-semibold text-slate-800">Primary Stratum:</span> {row.primary_structure_name || "—"}</p>
                      <p><span className="font-semibold text-slate-800">Length:</span> {row.word_count} words ({row.length_category})</p>
                      {row.secondary_tag_names && row.secondary_tag_names.length > 0 && (
                        <p><span className="font-semibold text-slate-800">Secondary Tags:</span> {row.secondary_tag_names.join(", ")}</p>
                      )}
                      {row.notes && (
                        <p className="text-slate-500"><span className="font-semibold text-slate-700">Notes:</span> {row.notes}</p>
                      )}
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                      <p><span className="font-semibold text-slate-800">Source:</span> {row.source.source_name} ({row.source.source_type})</p>
                      <p>
                        <span className="font-semibold text-slate-800">Rights:</span> {row.source.permission_status}
                        {row.source.license_type ? ` · ${row.source.license_type}` : ""}
                      </p>
                      {row.source.source_url && (
                        <p className="truncate">
                          <span className="font-semibold text-slate-800">URL:</span>{" "}
                          <a href={row.source.source_url} target="_blank" rel="noreferrer" className="text-indigo-600 underline">
                            {row.source.source_url}
                          </a>
                        </p>
                      )}
                      {row.source.bibliographic_ref && (
                        <p className="text-slate-600"><span className="font-semibold text-slate-800">Bib Ref:</span> {row.source.bibliographic_ref}</p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
