"use client";

import { useEffect, useState } from "react";
import { AppNav } from "@/components/AppNav";
import { CollectorTabs } from "@/components/CollectorTabs";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch } from "@/lib/api";

interface BatchRow {
  id: string;
  original_paragraph: string;
  created_at: string;
  total_extracted: number;
  total_submitted: number;
  total_approved: number;
  total_pending: number;
  total_revision_requested: number;
}

interface BatchDetail {
  id: string;
  original_paragraph: string;
  sentences: { id: string; sentence_index: number; sentence_text: string; word_count: number; length_category: string; status: string }[];
}

export default function BatchesPage() {
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [selected, setSelected] = useState<BatchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<BatchRow[]>("/batches")
      .then(setBatches)
      .catch((e) => setError(e.message));
  }, []);

  async function openBatch(id: string) {
    try {
      const detail = await apiFetch<BatchDetail>(`/batches/${id}`);
      setSelected(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load batch");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav title="My Collection Batches" />
      <main className="mx-auto max-w-7xl p-6 space-y-6">
        <CollectorTabs active="batches" />
        {error && <p className="text-sm text-rose-700">{error}</p>}

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs overflow-x-auto">
          <h1 className="text-lg font-semibold text-slate-900 mb-4">Paragraph Collection History</h1>
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wider text-slate-500">
                <th className="py-2.5">Paragraph Preview</th>
                <th className="py-2.5">Date</th>
                <th className="py-2.5">Extracted</th>
                <th className="py-2.5">Submitted</th>
                <th className="py-2.5">Approved</th>
                <th className="py-2.5">Pending</th>
                <th className="py-2.5">Revision</th>
                <th className="py-2.5">Action</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-3 pr-4 max-w-xs truncate text-slate-900">{b.original_paragraph}</td>
                  <td className="py-3 text-xs text-slate-600">{new Date(b.created_at).toLocaleDateString()}</td>
                  <td className="py-3">{b.total_extracted}</td>
                  <td className="py-3">{b.total_submitted}</td>
                  <td className="py-3 font-semibold text-emerald-700">{b.total_approved}</td>
                  <td className="py-3 text-indigo-700">{b.total_pending}</td>
                  <td className="py-3 text-amber-700">{b.total_revision_requested}</td>
                  <td className="py-3">
                    <button onClick={() => openBatch(b.id)} className="text-xs font-semibold text-indigo-600 hover:underline">
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
              {batches.length === 0 && (
                <tr><td colSpan={8} className="py-6 text-center text-slate-500">No paragraph batches submitted yet.</td></tr>
              )}
            </tbody>
          </table>
        </section>

        {selected && (
          <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-xs space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Batch Sentences</h2>
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{selected.original_paragraph}</p>
            <div className="space-y-2">
              {selected.sentences.map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm">
                  <span>#{s.sentence_index}: {s.sentence_text}</span>
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
