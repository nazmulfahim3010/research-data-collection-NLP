import Link from "next/link";

export function CollectorTabs({ active }: { active: "analyzer" | "batches" | "submissions" }) {
  const tabClass = (key: string) =>
    `rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
      active === key
        ? "bg-indigo-600 text-white shadow-xs"
        : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
    }`;

  return (
    <div className="flex flex-wrap gap-2">
      <Link href="/collector" className={tabClass("analyzer")}>Paragraph Analyzer</Link>
      <Link href="/collector/submissions" className={tabClass("submissions")}>My Submissions</Link>
      <Link href="/collector/batches" className={tabClass("batches")}>My Collection Batches</Link>
    </div>
  );
}
