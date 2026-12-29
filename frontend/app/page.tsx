import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle2, Database, FileText, GitBranch, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-2 text-indigo-700 font-semibold text-sm">
            <BookOpen className="h-5 w-5" />
            <span>Bangla Treebank Research</span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-6 pt-14 pb-12 text-center space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-indigo-50 px-4 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">
          <Database className="h-3.5 w-3.5" />
          Academic NLP Corpus &amp; Dependency Annotation Platform
        </div>

        <h1 className="mx-auto max-w-4xl text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl leading-tight">
          Research Data Collection &amp; Bangla Dependency Treebank
        </h1>

        <p className="mx-auto max-w-2xl text-base text-slate-600 leading-relaxed">
          An open academic workspace for collecting linguistically diverse Bangla sentences, verifying source provenance and redistribution rights, and building a reproducible Universal Dependencies (UD) treebank.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
          >
            Enter Research Workspace
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mx-auto max-w-3xl pt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="text-lg font-bold text-indigo-700">1,000+</p>
            <p className="text-xs text-slate-500">Initial Sentence Goal</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="text-lg font-bold text-emerald-700">5 Strata</p>
            <p className="text-xs text-slate-500">Grammatical Coverage</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="text-lg font-bold text-sky-700">UD v2</p>
            <p className="text-xs text-slate-500">10-Col CoNLL-U Standard</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
            <p className="text-lg font-bold text-amber-700">NFC + Fuzzy</p>
            <p className="text-xs text-slate-500">Duplicate Protection</p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-xs space-y-3">
          <div className="flex items-center gap-2 text-indigo-700 text-xs font-semibold uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" />
            About This Research Project
          </div>
          <h2 className="text-xl font-semibold text-slate-900">
            Building a Clean, Reproducible Bangla Dependency Corpus
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            This project coordinates contributers, reviewers, and linguistic annotators to construct a balanced Bangla Dependency Treebank across News &amp; Editorials, Literature &amp; Textbooks, and Social Media &amp; Blogs. Every collected sentence undergoes Unicode NFC normalization, Bangla-aware token counting, duplicate screening, and explicit source-rights verification before entering linguistic annotation and versioned CoNLL-U exports.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-16">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-2.5">
            <div className="inline-flex rounded-lg bg-indigo-50 p-2 text-indigo-600">
              <FileText className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">1. Paragraph &amp; Sentence Collection</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Contributers paste Bangla paragraphs for automatic sentence extraction, guided grammatical pattern suggestions, and shared source provenance tracking.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-2.5">
            <div className="inline-flex rounded-lg bg-emerald-50 p-2 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">2. Quality Control &amp; Quotas</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Live progress charts across domains, sentence lengths, and grammatical strata, with independent review queues, duplicate resolution, and append-only audit logs.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-2.5">
            <div className="inline-flex rounded-lg bg-amber-50 p-2 text-amber-600">
              <GitBranch className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">3. UD Annotation &amp; CoNLL-U</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Blind independent dependency annotation, UAS/LAS agreement analysis, structural CoNLL-U validation, and reproducible CSV/JSON/CoNLL-U/ZIP releases.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
