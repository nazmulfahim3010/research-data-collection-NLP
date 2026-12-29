const STYLES: Record<string, string> = {
  approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  gold_approved: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  submitted: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  under_review: "bg-sky-50 text-sky-700 ring-sky-200",
  revision_requested: "bg-amber-50 text-amber-800 ring-amber-200",
  rejected: "bg-rose-50 text-rose-700 ring-rose-200",
  draft: "bg-slate-100 text-slate-700 ring-slate-200",
};

export function StatusBadge({ status }: { status: string }) {
  const cls = STYLES[status] || STYLES.draft;
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${cls}`}>
      {status.replace(/_/g, " ")}
    </span>
  );
}
