"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { CollectorProgressPanel, CollectorProgressRow } from "@/components/CollectorProgressPanel";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch, getToken } from "@/lib/api";

interface AdminProgressRow {
  admin_id: string;
  admin_name: string;
  total_submitted: number;
  total_approved: number;
  total_reviews_done: number;
  active_days: number;
  last_activity_at: string | null;
}

interface Summary {
  total_target: number;
  total_submitted: number;
  total_approved: number;
  total_pending: number;
  total_revision_requested: number;
  pending_duplicate_warnings: number;
  length_distribution_approved: Record<string, number>;
  domain_distribution_approved: { domain: string; target: number | null; approved: number }[];
  strata_distribution_approved: { stratum: string; target: number | null; approved: number }[];
  collector_progress: CollectorProgressRow[];
  admin_progress?: AdminProgressRow[];
}

interface QueueRow {
  id: string;
  sentence_text: string;
  word_count: number;
  length_category: string;
  status: string;
  domain_id: string;
  domain_name?: string | null;
  primary_structure_id: string;
  primary_structure_name?: string | null;
  secondary_tag_ids?: string[];
  notes?: string | null;
  submitted_by?: string;
  submitted_by_username?: string | null;
  source: {
    source_name: string;
    source_type?: string;
    source_url?: string | null;
    bibliographic_ref?: string | null;
    permission_status: string;
  };
}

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
  domain_name?: string | null;
  primary_structure_name?: string | null;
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

interface UserRow {
  id: string;
  username: string | null;
  full_name: string;
  email: string | null;
  role: string;
  can_annotate: boolean;
  is_active: boolean;
  active_seconds?: number;
  last_seen_at?: string | null;
  is_working_now?: boolean;
}

function formatDuration(seconds?: number): string {
  const total = seconds || 0;
  if (total <= 0) return "0m";
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${total}s`;
}

const PIE_COLORS = ["#4f46e5", "#059669", "#d97706", "#0284c7", "#e11d48"];

export default function AdminPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [queueFilter, setQueueFilter] = useState<string>("submitted");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editedText, setEditedText] = useState<string>("");
  const [editedStratumId, setEditedStratumId] = useState<string>("");
  const [editedDomainId, setEditedDomainId] = useState<string>("");
  const [editedSecondaryIds, setEditedSecondaryIds] = useState<string[]>([]);
  const [editedNotes, setEditedNotes] = useState<string>("");
  const [editedSourceName, setEditedSourceName] = useState<string>("");
  const [editedSourceType, setEditedSourceType] = useState<string>("news");
  const [editedSourceUrl, setEditedSourceUrl] = useState<string>("");
  const [editedBibRef, setEditedBibRef] = useState<string>("");
  const [editedPermStatus, setEditedPermStatus] = useState<string>("permission_pending");
  const [strata, setStrata] = useState<TaxonomyOption[]>([]);
  const [secondaryTags, setSecondaryTags] = useState<TaxonomyOption[]>([]);
  const [domains, setDomains] = useState<TaxonomyOption[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [newUsername, setNewUsername] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newRole, setNewRole] = useState("collector");
  const [newCanAnnotate, setNewCanAnnotate] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [finalDataset, setFinalDataset] = useState<FinalDatasetRow[]>([]);
  const [finalSearch, setFinalSearch] = useState("");
  const [finalContributorFilter, setFinalContributorFilter] = useState("all");
  const [finalDomainFilter, setFinalDomainFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard(filterOverride?: string) {
    const activeFilter = filterOverride ?? queueFilter;
    const queuePath = activeFilter === "all" ? "/admin/reviews/queue" : `/admin/reviews/queue?status_filter=${activeFilter}`;
    const [sum, q, u, tax, fin] = await Promise.all([
      apiFetch<Summary>("/analytics/summary"),
      apiFetch<QueueRow[]>(queuePath),
      apiFetch<UserRow[]>("/admin/users"),
      apiFetch<{ domains: TaxonomyOption[]; grammatical_tags: TaxonomyOption[] }>("/taxonomies"),
      apiFetch<FinalDatasetRow[]>("/admin/final-dataset").catch(async () => {
        const approvedQueue = await apiFetch<QueueRow[]>("/admin/reviews/queue?status_filter=approved").catch(() => []);
        return approvedQueue.map((item) => ({
          id: item.id,
          sentence_text: item.sentence_text,
          normalized_text: item.sentence_text,
          word_count: item.word_count,
          length_category: item.length_category,
          domain_name: item.domain_name,
          primary_structure_name: item.primary_structure_name,
          secondary_tag_names: [],
          notes: item.notes,
          submitted_by: item.submitted_by || "Unknown",
          submitted_by_username: item.submitted_by_username,
          submitted_by_role: null,
          collection_date: null,
          extraction_method: null,
          batch_id: null,
          sentence_index: null,
          created_at: "",
          approved_by: null,
          approved_by_username: null,
          approved_at: null,
          approval_reason: null,
          source: {
            source_name: item.source.source_name,
            source_type: item.source.source_type || "news",
            source_url: item.source.source_url,
            bibliographic_ref: item.source.bibliographic_ref,
            permission_status: item.source.permission_status,
          },
        }));
      }),
    ]);
    setSummary(sum);
    setQueue(q);
    setUsers(u);
    setDomains(tax.domains);
    setStrata(tax.grammatical_tags.filter((t) => t.is_primary_stratum));
    setSecondaryTags(tax.grammatical_tags.filter((t) => !t.is_primary_stratum));
    setFinalDataset(fin);
    setSelectedIds([]);
  }

  useEffect(() => {
    loadDashboard().catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decide(id: string, decision: string, withEdits = false) {
    setError(null);
    try {
      await apiFetch(`/admin/reviews/${id}`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          reason: reason || null,
          ...(withEdits
            ? {
                edited_text: editedText,
                edited_primary_structure_id: editedStratumId,
                edited_domain_id: editedDomainId,
                edited_secondary_tag_ids: editedSecondaryIds,
                edited_notes: editedNotes,
                edited_source_name: editedSourceName,
                edited_source_type: editedSourceType,
                edited_source_url: editedSourceUrl,
                edited_bibliographic_ref: editedBibRef,
                edited_permission_status: editedPermStatus,
              }
            : {}),
        }),
      });
      setReason("");
      setEditingId(null);
      setEditedText("");
      setEditedStratumId("");
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed");
    }
  }

  async function bulkDecide(decision: "approve" | "reject") {
    if (selectedIds.length === 0) return;
    if (decision === "reject" && !reason.trim()) {
      setError("Please enter a review reason above before rejecting selected sentences.");
      return;
    }
    setError(null);
    setBulkBusy(true);
    try {
      await apiFetch("/admin/reviews/bulk", {
        method: "POST",
        body: JSON.stringify({
          sentence_ids: selectedIds,
          decision,
          reason: reason.trim() || null,
        }),
      });
      setSelectedIds([]);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk review failed");
    } finally {
      setBulkBusy(false);
    }
  }

  async function downloadExport(format: "csv" | "json" | "conllu" | "zip") {
    const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
    const token = getToken();
    const res = await fetch(`${base}/exports/${format}`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setError(`Export failed: ${res.statusText}`);
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bdtms_export.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setUserMsg(null);
    try {
      await apiFetch("/admin/users", {
        method: "POST",
        body: JSON.stringify({
          username: newUsername.trim(),
          full_name: newFullName.trim(),
          role: newRole,
          can_annotate: newRole === "annotator" || newRole === "admin" ? true : newCanAnnotate,
          email: newEmail.trim() || null,
        }),
      });
      setNewUsername("");
      setNewFullName("");
      setNewEmail("");
      setNewCanAnnotate(false);
      setUserMsg("Account created successfully.");
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create account");
    }
  }

  async function toggleUserStatus(u: UserRow) {
    setError(null);
    try {
      await apiFetch(`/admin/users/${u.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !u.is_active, reason: "Admin panel toggle" }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update account status");
    }
  }

  const lengthData = summary
    ? [
        { name: "Short (5-10)", approved: summary.length_distribution_approved.short || 0, target: 333 },
        { name: "Medium (11-15)", approved: summary.length_distribution_approved.medium || 0, target: 334 },
        { name: "Long (16+)", approved: summary.length_distribution_approved.long || 0, target: 333 },
      ]
    : [];

  const strataData = summary
    ? summary.strata_distribution_approved.map((s) => ({
        name: s.stratum.split(" ")[0],
        approved: s.approved,
        target: s.target || 0,
      }))
    : [];

  const domainData = summary
    ? summary.domain_distribution_approved.map((d) => ({
        name: d.domain,
        value: d.approved,
      }))
    : [];

  const progressPct = summary ? Math.min(100, Math.round((summary.total_approved / Math.max(1, summary.total_target)) * 100)) : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav title="Admin Research Dashboard" />
      <main className="mx-auto max-w-7xl p-6 space-y-6">
        {summary && (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-slate-800">Overall Corpus Collection Progress</span>
                <span className="font-bold text-indigo-700">
                  {summary.total_approved} / {summary.total_target} Approved ({progressPct}%)
                </span>
              </div>
              <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${progressPct}%` }} />
              </div>
            </section>

            <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <p className="text-xs font-medium text-slate-500">Dataset Target</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{summary.total_target}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
                <p className="text-xs font-medium text-emerald-700">Approved</p>
                <p className="mt-1 text-2xl font-bold text-emerald-800">{summary.total_approved}</p>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-xs">
                <p className="text-xs font-medium text-indigo-700">Total Submitted</p>
                <p className="mt-1 text-2xl font-bold text-indigo-800">{summary.total_submitted}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
                <p className="text-xs font-medium text-amber-800">Pending Review</p>
                <p className="mt-1 text-2xl font-bold text-amber-900">{summary.total_pending}</p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 shadow-xs">
                <p className="text-xs font-medium text-rose-700">Duplicate Warnings</p>
                <p className="mt-1 text-2xl font-bold text-rose-800">{summary.pending_duplicate_warnings}</p>
              </div>
            </section>

            <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-slate-800 mb-3">Sentence Length vs Target</h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={lengthData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fill: "#475569", fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="approved" name="Approved" fill="#059669" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-slate-800 mb-3">Primary Grammatical Strata</h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={strataData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fill: "#475569", fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="approved" name="Approved" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-slate-800 mb-3">Approved by Domain</h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={domainData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label>
                        {domainData.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            <CollectorProgressPanel rows={summary.collector_progress} />

            {summary.admin_progress && summary.admin_progress.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">Admin Contribution &amp; Review Activity</h2>
                  <p className="text-xs text-slate-500">Sentences collected, approved, and total reviews completed by Admin.</p>
                </div>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={summary.admin_progress}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="admin_name" tick={{ fill: "#475569", fontSize: 12 }} />
                      <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 12 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="total_submitted" name="Submitted" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="total_approved" name="Approved" fill="#059669" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="total_reviews_done" name="Reviews Done" fill="#d97706" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>
            )}
          </>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
            {error}
          </div>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900 mr-2">Review &amp; Edit Queue</h2>
              {(["submitted", "revision_requested", "approved", "rejected", "all"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setQueueFilter(f);
                    loadDashboard(f).catch((e) => setError(e.message));
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize ${
                    queueFilter === f ? "bg-indigo-600 text-white" : "border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {f.replace("_", " ")}
                </button>
              ))}
            </div>
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (required for edit / reject / revision)"
              className="w-full sm:w-80 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          {queue.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={queue.length > 0 && selectedIds.length === queue.length}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? queue.map((q) => q.id) : [])
                    }
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Select All ({queue.length})
                </label>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-slate-500 underline hover:text-slate-800"
                  >
                    Clear ({selectedIds.length})
                  </button>
                )}
              </div>
              {selectedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => bulkDecide("approve")}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Approve Selected ({selectedIds.length})
                  </button>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => bulkDecide("reject")}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    Reject Selected ({selectedIds.length})
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            {queue.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Select sentence ${item.id}`}
                      checked={selectedIds.includes(item.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id)
                        )
                      }
                      className="mt-1 h-4 w-4 rounded border-slate-300"
                    />
                    <div className="space-y-1">
                      <p className="text-base font-medium text-slate-900">{item.sentence_text}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="font-semibold text-indigo-700">
                        Submitted by: {item.submitted_by || "Unknown"}
                        {item.submitted_by_username ? ` (@${item.submitted_by_username})` : ""}
                      </span>
                      <span>·</span>
                      <span>Type: {item.primary_structure_name || "—"}</span>
                      <span>·</span>
                      <span>{item.word_count} words ({item.length_category})</span>
                      <span>·</span>
                      <span>{item.source.source_name} ({item.source.permission_status})</span>
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (editingId === item.id) {
                          setEditingId(null);
                        } else {
                          setEditingId(item.id);
                          setEditedText(item.sentence_text);
                          setEditedStratumId(item.primary_structure_id);
                          setEditedDomainId(item.domain_id);
                          setEditedSecondaryIds(item.secondary_tag_ids || []);
                          setEditedNotes(item.notes || "");
                          setEditedSourceName(item.source.source_name || "");
                          setEditedSourceType(item.source.source_type || "news");
                          setEditedSourceUrl(item.source.source_url || "");
                          setEditedBibRef(item.source.bibliographic_ref || "");
                          setEditedPermStatus(item.source.permission_status || "unknown");
                        }
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      {editingId === item.id ? "Cancel Edit" : "Edit"}
                    </button>
                    <button onClick={() => decide(item.id, "approve")} className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">
                      Approve
                    </button>
                    <button onClick={() => decide(item.id, "request_revision")} className="rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700">
                      Revision
                    </button>
                    <button onClick={() => decide(item.id, "reject")} className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">
                      Reject
                    </button>
                  </div>
                </div>

                {editingId === item.id && (
                  <div className="border-t border-slate-200 pt-3 space-y-3">
                    <textarea
                      rows={2}
                      value={editedText}
                      onChange={(e) => setEditedText(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-900"
                    />
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Domain</label>
                        <select value={editedDomainId} onChange={(e) => setEditedDomainId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                          {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Sentence Type (Primary Stratum)</label>
                        <select value={editedStratumId} onChange={(e) => setEditedStratumId(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                          {strata.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Source Rights Status</label>
                        <select value={editedPermStatus} onChange={(e) => setEditedPermStatus(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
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
                        <input value={editedSourceName} onChange={(e) => setEditedSourceName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Source Type</label>
                        <select value={editedSourceType} onChange={(e) => setEditedSourceType(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
                          <option value="news">News / Editorial</option>
                          <option value="book">Book / Textbook</option>
                          <option value="blog">Blog / Social Media</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Source URL</label>
                        <input value={editedSourceUrl} onChange={(e) => setEditedSourceUrl(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">Bibliographic Ref</label>
                        <input value={editedBibRef} onChange={(e) => setEditedBibRef(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm" />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="text-xs font-medium text-slate-600">Secondary Tags:</span>
                      {secondaryTags.map((tag) => (
                        <label key={tag.id} className="inline-flex items-center gap-1 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={editedSecondaryIds.includes(tag.id)}
                            onChange={(e) =>
                              setEditedSecondaryIds(
                                e.target.checked ? [...editedSecondaryIds, tag.id] : editedSecondaryIds.filter((id) => id !== tag.id)
                              )
                            }
                          />
                          {tag.name}
                        </label>
                      ))}
                      <input
                        value={editedNotes}
                        onChange={(e) => setEditedNotes(e.target.value)}
                        placeholder="Notes"
                        className="flex-1 min-w-48 rounded-lg border border-slate-300 px-3 py-1 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => decide(item.id, "approve", true)}
                        className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Save Edits &amp; Approve (Reason Required)
                      </button>
                      <button
                        type="button"
                        onClick={() => decide(item.id, "under_review", true)}
                        className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Save Edits (Keep Under Review)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
            {queue.length === 0 && (
              <p className="py-4 text-center text-sm text-slate-500">No sentences in this queue filter.</p>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Final Approved Dataset &amp; Metadata ({finalDataset.length})
              </h2>
              <p className="text-xs text-slate-500">
                Complete record of approved sentences, full linguistic &amp; source metadata, who added them, how they were collected, and approval history.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={finalSearch}
                onChange={(e) => setFinalSearch(e.target.value)}
                placeholder="Search sentence, source, or contributor..."
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 min-w-[220px]"
              />
              <select
                value={finalContributorFilter}
                onChange={(e) => setFinalContributorFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="all">All Contributors</option>
                {Array.from(new Set(finalDataset.map((r) => r.submitted_by))).map((name) => (
                  <option key={name} value={name}>{name}</option>
                ))}
              </select>
              <select
                value={finalDomainFilter}
                onChange={(e) => setFinalDomainFilter(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              >
                <option value="all">All Domains</option>
                {Array.from(new Set(finalDataset.map((r) => r.domain_name).filter(Boolean))).map((dom) => (
                  <option key={dom as string} value={dom as string}>{dom}</option>
                ))}
              </select>
            </div>
          </div>

          {(() => {
            const qText = finalSearch.trim().toLowerCase();
            const filteredFinal = finalDataset.filter((row) => {
              if (finalContributorFilter !== "all" && row.submitted_by !== finalContributorFilter) return false;
              if (finalDomainFilter !== "all" && row.domain_name !== finalDomainFilter) return false;
              if (!qText) return true;
              return (
                row.sentence_text.toLowerCase().includes(qText) ||
                row.submitted_by.toLowerCase().includes(qText) ||
                (row.submitted_by_username || "").toLowerCase().includes(qText) ||
                row.source.source_name.toLowerCase().includes(qText) ||
                (row.primary_structure_name || "").toLowerCase().includes(qText)
              );
            });

            if (filteredFinal.length === 0) {
              return (
                <p className="text-sm text-slate-500">
                  {finalDataset.length === 0
                    ? "No approved sentences in the final dataset yet."
                    : "No approved sentences match your current filter."}
                </p>
              );
            }

            return (
              <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
                {filteredFinal.map((row) => (
                  <div key={row.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-base font-medium text-slate-900 flex-1">{row.sentence_text}</p>
                      <StatusBadge status="approved" />
                    </div>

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
                        <p>
                          <span className="font-semibold text-slate-800">Domain:</span> {row.domain_name || "—"}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-800">Primary Stratum:</span> {row.primary_structure_name || "—"}
                        </p>
                        <p>
                          <span className="font-semibold text-slate-800">Length:</span> {row.word_count} words ({row.length_category})
                        </p>
                        {row.secondary_tag_names && row.secondary_tag_names.length > 0 && (
                          <p>
                            <span className="font-semibold text-slate-800">Secondary Tags:</span> {row.secondary_tag_names.join(", ")}
                          </p>
                        )}
                        {row.notes && (
                          <p className="text-slate-500">
                            <span className="font-semibold text-slate-700">Notes:</span> {row.notes}
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
                        <p>
                          <span className="font-semibold text-slate-800">Source:</span> {row.source.source_name} ({row.source.source_type})
                        </p>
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
                          <p className="text-slate-600">
                            <span className="font-semibold text-slate-800">Bib Ref:</span> {row.source.bibliographic_ref}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            );
          })()}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">User &amp; Account Management</h2>
          <form onSubmit={createAccount} className="grid grid-cols-1 gap-3 md:grid-cols-6 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Username *</label>
              <input required value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="e.g. rahim24" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Full Name *</label>
              <input required value={newFullName} onChange={(e) => setNewFullName(e.target.value)} placeholder="Full Name" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
              <select value={newRole} onChange={(e) => setNewRole(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="collector">Contributer</option>
                <option value="annotator">Annotator</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Email (optional)</label>
              <input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="optional@email.com" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 pb-2.5">
              <input type="checkbox" checked={newCanAnnotate} onChange={(e) => setNewCanAnnotate(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
              Grant Annotator Access
            </label>
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
              Create Account
            </button>
          </form>
          {userMsg && <p className="text-xs font-medium text-emerald-700">{userMsg}</p>}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                  <th className="py-2">Username</th>
                  <th className="py-2">Full Name</th>
                  <th className="py-2">Role</th>
                  <th className="py-2">Annotator</th>
                  <th className="py-2">Time Spent</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                    <td className="py-2.5 font-mono text-xs text-slate-900">{u.username || "—"}</td>
                    <td className="py-2.5 text-slate-900">{u.full_name}</td>
                    <td className="py-2.5 capitalize text-slate-700">{u.role === "collector" ? "contributer" : u.role}</td>
                    <td className="py-2.5 text-xs">{u.can_annotate || u.role !== "collector" ? "Yes" : "No"}</td>
                    <td className="py-2.5 text-xs font-medium text-indigo-700">{formatDuration(u.active_seconds)}</td>
                    <td className="py-2.5 text-xs font-medium">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{u.is_active ? "Active" : "Deactivated"}</span>
                        {u.is_working_now && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Working now
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5">
                      <button onClick={() => toggleUserStatus(u)} className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
                        {u.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Research Export Center</h2>
            <p className="text-xs text-slate-600">Exports exclude unverified-rights records from public-release bundles.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["csv", "json", "conllu", "zip"] as const).map((fmt) => (
              <button
                key={fmt}
                onClick={() => downloadExport(fmt)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold uppercase text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200"
              >
                <Download className="h-3.5 w-3.5" />
                {fmt}
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
