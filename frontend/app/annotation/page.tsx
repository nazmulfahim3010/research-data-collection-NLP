"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { StatusBadge } from "@/components/StatusBadge";
import { apiFetch } from "@/lib/api";

interface AssignmentRow {
  id: string;
  sentence_id: string;
  status: string;
}

export default function AnnotationPage() {
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [conlluText, setConlluText] = useState("");
  const [validationResult, setValidationResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    apiFetch<AssignmentRow[]>("/annotations/assigned")
      .then(setAssignments)
      .catch((e) => setValidationResult({ ok: false, text: e.message }));
  }, []);

  async function validateConllu() {
    try {
      const res = await apiFetch<{ is_valid: boolean; issue_count: number; issues: { description: string }[] }>("/conllu/validate", {
        method: "POST",
        body: JSON.stringify({ conllu_text: conlluText }),
      });
      setValidationResult({
        ok: res.is_valid,
        text: res.is_valid
          ? "Valid CoNLL-U structure (10 columns, single root, acyclic)."
          : `${res.issue_count} issue(s): ${res.issues.map((i) => i.description).join("; ")}`,
      });
    } catch (err) {
      setValidationResult({ ok: false, text: err instanceof Error ? err.message : "Validation failed" });
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppNav title="Dependency Annotation Workspace" />
      <main className="mx-auto max-w-5xl p-6 space-y-6">
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">Assigned Sentences ({assignments.length})</h2>
          {assignments.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm flex items-center justify-between">
              <span className="font-mono text-xs text-slate-700">Sentence ID: {a.sentence_id}</span>
              <StatusBadge status={a.status} />
            </div>
          ))}
          {assignments.length === 0 && (
            <p className="text-sm text-slate-500">No sentences currently assigned to your queue.</p>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">CoNLL-U Structural &amp; Policy Validator</h2>
          <textarea
            rows={7}
            value={conlluText}
            onChange={(e) => setConlluText(e.target.value)}
            placeholder="Paste 10-column tab-separated CoNLL-U lines (ID FORM LEMMA UPOS XPOS FEATS HEAD DEPREL DEPS MISC)..."
            className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
          />
          <button onClick={validateConllu} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            Validate CoNLL-U
          </button>
          {validationResult && (
            <div className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium ${validationResult.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
              {validationResult.ok ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
              <span>{validationResult.text}</span>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
