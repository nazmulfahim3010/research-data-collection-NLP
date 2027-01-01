"use client";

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
import { Clock, Users } from "lucide-react";

const PIE_COLORS = ["#4f46e5", "#059669", "#d97706", "#0284c7", "#e11d48"];

export interface CollectorProgressRow {
  collector_id: string;
  collector_name: string;
  assigned_target: number;
  total_submitted: number;
  total_approved: number;
  total_pending: number;
  total_revision_requested: number;
  total_drafts: number;
  active_days: number;
  active_seconds?: number;
  is_working_now?: boolean;
  last_seen_at?: string | null;
  last_activity_at: string | null;
  progress_pct: number;
}

export interface DomainProgressRow {
  domain: string;
  approved: number;
  submitted?: number;
}

export interface StrataProgressRow {
  stratum: string;
  target: number | null;
  approved: number;
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return "No activity yet";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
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

export function CollectorProgressPanel({
  rows,
  domainRows = [],
  strataRows = [],
  hideApprovedTarget = false,
  totalTarget = 1000,
}: {
  rows: CollectorProgressRow[];
  domainRows?: DomainProgressRow[];
  strataRows?: StrataProgressRow[];
  hideApprovedTarget?: boolean;
  totalTarget?: number;
}) {
  const teamApproved = rows.reduce((acc, r) => acc + r.total_approved, 0);
  const teamSubmitted = rows.reduce((acc, r) => acc + r.total_submitted, 0);
  const teamPct = totalTarget > 0 ? Math.min(100, Math.round((teamApproved / totalTarget) * 100)) : 0;
  const domainSubmittedTotal = domainRows.reduce((acc, d) => acc + (d.submitted ?? d.approved), 0);
  const shortDomainRows = domainRows.map((d) => ({
    name: d.domain.split(" ")[0],
    fullDomain: d.domain,
    approved: d.approved,
    submitted: d.submitted ?? d.approved,
  }));
  const shortStrataRows = strataRows.map((s) => ({
    name: s.stratum.split(" ")[0],
    approved: s.approved,
    target: s.target || 0,
  }));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-indigo-600" />
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Contributer Progress &amp; Activity</h2>
            <p className="text-xs text-slate-500">
              {hideApprovedTarget
                ? "Team progress toward the shared corpus goal and each contributer's contribution."
                : "Compare approved counts, total submissions, active collection days, and latest submission time."}
            </p>
          </div>
        </div>
      </div>

      {hideApprovedTarget && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">Shared Team Corpus Goal</span>
            <span className="font-semibold text-indigo-700">
              {teamApproved} / {totalTarget} Approved Together ({teamPct}%) · {teamSubmitted} Submitted
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${teamPct}%` }} />
          </div>
        </div>
      )}

      {rows.length > 0 && (
        <div className={`grid grid-cols-1 gap-6 ${hideApprovedTarget ? "lg:grid-cols-2" : ""}`}>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="collector_name" tick={{ fill: "#475569", fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="total_approved" name="Approved" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="total_submitted" name="Submitted" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                {!hideApprovedTarget && (
                  <Bar dataKey="assigned_target" name="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {hideApprovedTarget && (
            <div className="h-56 w-full flex flex-col items-center justify-center">
              <p className="text-xs font-semibold text-slate-600 mb-1">Contribution Share (Submitted)</p>
              {teamSubmitted > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={rows.map((r) => ({ name: r.collector_name, value: r.total_submitted }))}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={68}
                      label
                    >
                      {rows.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-xs text-slate-500">Pie chart will appear once sentences are submitted.</p>
              )}
            </div>
          )}
        </div>
      )}

      {hideApprovedTarget && shortDomainRows.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 border-t border-slate-200 pt-5">
          <div className="h-56 w-full flex flex-col">
            <p className="text-xs font-semibold text-slate-600 mb-2">Collected Together by Domain</p>
            <div className="flex-1 min-h-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shortDomainRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fill: "#475569", fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="approved" name="Approved" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="submitted" name="Submitted" fill="#0284c7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="h-56 w-full flex flex-col items-center justify-center">
            <p className="text-xs font-semibold text-slate-600 mb-1">Domain Share Together (Submitted)</p>
            {domainSubmittedTotal > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={shortDomainRows.map((d) => ({ name: d.fullDomain, value: d.submitted }))}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={68}
                    label
                  >
                    {shortDomainRows.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-xs text-slate-500">Domain pie chart will appear once sentences are submitted.</p>
            )}
          </div>
        </div>
      )}

      {hideApprovedTarget && shortStrataRows.length > 0 && (
        <div className="border-t border-slate-200 pt-5">
          <p className="text-xs font-semibold text-slate-600 mb-2">Primary Grammatical Strata (Team Progress vs Target)</p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={shortStrataRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fill: "#475569", fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 12 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="approved" name="Approved" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
              <th className="py-2.5">Contributer</th>
              {!hideApprovedTarget && <th className="py-2.5">Approved / Target</th>}
              <th className="py-2.5">Submitted</th>
              <th className="py-2.5">Pending</th>
              <th className="py-2.5">Active Days</th>
              <th className="py-2.5">Time Spent</th>
              <th className="py-2.5">Last Activity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.collector_id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                <td className="py-3 font-medium text-slate-900">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{r.collector_name}</span>
                    {r.is_working_now && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Working now
                      </span>
                    )}
                  </div>
                </td>
                {!hideApprovedTarget && (
                  <td className="py-3">
                    <span className="font-semibold text-emerald-700">{r.total_approved}</span>
                    <span className="text-slate-500"> / {r.assigned_target}</span>
                    <span className="ml-2 rounded bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-700">
                      {r.progress_pct}%
                    </span>
                  </td>
                )}
                <td className="py-3 text-slate-700">{r.total_submitted}</td>
                <td className="py-3 text-amber-700">{r.total_pending}</td>
                <td className="py-3 text-slate-700">{r.active_days}</td>
                <td className="py-3 font-medium text-indigo-700">{formatDuration(r.active_seconds)}</td>
                <td className="py-3 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-slate-400" />
                    {formatTimestamp(r.last_activity_at)}
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={hideApprovedTarget ? 6 : 7} className="py-4 text-center text-slate-500">No contributer accounts found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
