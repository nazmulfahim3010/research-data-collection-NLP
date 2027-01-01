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
import { Activity, BarChart3, Layers, Sparkles } from "lucide-react";

interface PublicStats {
  total_target: number;
  total_approved: number;
  total_submitted: number;
  length_distribution: Record<string, number>;
  domain_distribution: { domain: string; approved: number; target: number | null }[];
  strata_distribution: { stratum: string; approved: number; target: number | null }[];
}

const CHART_COLORS = ["#6366f1", "#10b981", "#0ea5e9", "#f59e0b", "#ec4899"];

export function PublicLandingStats() {
  const [stats, setStats] = useState<PublicStats | null>(null);

  useEffect(() => {
    const base = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";
    fetch(`${base}/public/stats`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.total_approved === "number") setStats(data);
      })
      .catch(() => {});
  }, []);

  const totalTarget = stats?.total_target || 1000;
  const totalApproved = stats?.total_approved ?? 0;
  const totalSubmitted = stats?.total_submitted ?? 0;
  const pct = totalTarget > 0 ? Math.min(100, Math.round((totalApproved / totalTarget) * 100)) : 0;

  const domainChart = (stats?.domain_distribution || []).map((d) => ({
    name: d.domain.split(" ")[0],
    fullName: d.domain,
    approved: d.approved,
    target: d.target || 0,
  }));

  const strataChart = (stats?.strata_distribution || []).map((s) => ({
    name: s.stratum.split(" ")[0],
    fullName: s.stratum,
    approved: s.approved,
    target: s.target || 0,
  }));

  const totalDomainApproved = domainChart.reduce((acc, d) => acc + d.approved, 0);

  return (
    <section className="mx-auto max-w-6xl px-6 pb-12 space-y-6">
      <div className="rounded-3xl border border-indigo-200/80 bg-white/90 p-6 sm:p-8 shadow-sm backdrop-blur space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 mb-2">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Live Public Corpus Metrics
            </div>
            <h2 className="text-2xl font-bold text-slate-900">
              Dataset Collection Progress &amp; Data Types
            </h2>
            <p className="text-xs text-slate-600">
              Aggregated, non-private corpus statistics showing approved sentences, domain coverage, and grammatical structure balance.
            </p>
          </div>
          <div className="flex gap-3">
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-center transition hover:-translate-y-0.5">
              <p className="text-xl font-bold text-indigo-700">{totalApproved}</p>
              <p className="text-[11px] font-medium text-indigo-600">Approved</p>
            </div>
            <div className="rounded-2xl border border-sky-200 bg-sky-50/70 px-4 py-2.5 text-center transition hover:-translate-y-0.5">
              <p className="text-xl font-bold text-sky-700">{totalSubmitted}</p>
              <p className="text-[11px] font-medium text-sky-600">Total Collected</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-center transition hover:-translate-y-0.5">
              <p className="text-xl font-bold text-emerald-700">{totalTarget}</p>
              <p className="text-[11px] font-medium text-emerald-600">Phase 1 Goal</p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="flex items-center gap-1.5 text-slate-800">
              <Activity className="h-4 w-4 text-indigo-600" />
              Overall Approved Corpus Milestone
            </span>
            <span className="text-indigo-700">
              {totalApproved} / {totalTarget} ({pct}%)
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-emerald-500 transition-all duration-700"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-600">
            <span className="rounded-md bg-white px-2.5 py-1 border border-slate-200">
              Short (5–10 words): <strong className="text-slate-900">{stats?.length_distribution?.short ?? 0}</strong>
            </span>
            <span className="rounded-md bg-white px-2.5 py-1 border border-slate-200">
              Medium (11–15 words): <strong className="text-slate-900">{stats?.length_distribution?.medium ?? 0}</strong>
            </span>
            <span className="rounded-md bg-white px-2.5 py-1 border border-slate-200">
              Long (16+ words): <strong className="text-slate-900">{stats?.length_distribution?.long ?? 0}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Layers className="h-4 w-4 text-indigo-600" />
              Data by Domain (Approved vs Target)
            </div>
            <div className="h-52 w-full">
              {domainChart.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={domainChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fill: "#475569", fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="approved" name="Approved" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Loading live domain metrics...
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              Domain Share (Approved)
            </div>
            <div className="h-52 w-full">
              {totalDomainApproved > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={domainChart.map((d) => ({ name: d.fullName, value: d.approved }))}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={66}
                      label
                    >
                      {domainChart.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Domain distribution appears once sentences are approved.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
              <BarChart3 className="h-4 w-4 text-violet-600" />
              Grammatical Types (5 Strata)
            </div>
            <div className="h-52 w-full">
              {strataChart.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={strataChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fill: "#475569", fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fill: "#475569", fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="approved" name="Approved" fill="#6366f1" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="target" name="Target" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Loading grammatical strata...
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
