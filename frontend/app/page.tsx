import Link from "next/link";
import { BookOpen, CheckCircle2, FileText, GitBranch } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 px-6 py-10">
      <div className="mx-auto max-w-4xl flex justify-end mb-6">
        <ThemeToggle />
      </div>
      <div className="mx-auto max-w-4xl text-center space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-4 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">
          <BookOpen className="h-4 w-4" />
          Bangla Dependency Treebank Research Infrastructure
        </div>
        <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Bangla Dependency Treebank Management System
        </h1>
        <p className="mx-auto max-w-2xl text-base text-slate-600">
          Centralized platform for collecting linguistically diverse Bangla sentences, tracking source provenance and rights, validating Unicode &amp; duplicates, and managing Universal Dependencies annotations.
        </p>
        <div>
          <Link
            href="/login"
            className="inline-flex items-center rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
          >
            Sign In to Workspace
          </Link>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 text-left sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <FileText className="h-5 w-5 text-indigo-600" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">Sentence Collection</h2>
            <p className="mt-1 text-xs text-slate-600">NFC normalization, Bangla token counting, RapidFuzz duplicate checks, and provenance tracking.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">Quota &amp; Review</h2>
            <p className="mt-1 text-xs text-slate-600">Live collection analytics, configurable strata targets, audit trails, and rights verification.</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <GitBranch className="h-5 w-5 text-amber-600" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">UD Annotation &amp; CoNLL-U</h2>
            <p className="mt-1 text-xs text-slate-600">Blind independent annotation, UAS/LAS agreement, CoNLL-U validation, and versioned exports.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
