import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  FileText,
  GitBranch,
  HeartHandshake,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PublicLandingStats } from "@/components/PublicLandingStats";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function Home() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-indigo-50/30 to-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <div className="flex items-center gap-2 text-indigo-700 font-semibold text-sm">
            <BookOpen className="h-5 w-5" />
            <span>Bangla Treebank Research</span>
          </div>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs hover:opacity-95 transition"
            >
              Sign In
            </Link>
          </div>
        </div>
      </header>

      <section className="relative overflow-hidden mx-auto max-w-6xl px-6 pt-14 pb-12 text-center space-y-6">
        <div className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-indigo-50 to-emerald-50 px-4 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 animate-pulse">
          <Database className="h-3.5 w-3.5" />
          Academic NLP Corpus &amp; Dependency Annotation Platform
        </div>

        <h1 className="mx-auto max-w-4xl text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl leading-tight">
          Research Data Collection &amp;{" "}
          <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-emerald-600 bg-clip-text text-transparent">
            Bangla Dependency Treebank
          </span>
        </h1>

        <p className="mx-auto max-w-2xl text-base text-slate-600 leading-relaxed">
          An open academic workspace for collecting linguistically diverse Bangla sentences, verifying source provenance and redistribution rights, and building a reproducible Universal Dependencies (UD) treebank.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-700 px-6 py-3 text-sm font-semibold text-white shadow-md hover:-translate-y-0.5 hover:shadow-lg transition-all"
          >
            Enter Research Workspace
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="mx-auto max-w-3xl pt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-indigo-200/70 bg-white p-4 shadow-xs transition-all hover:-translate-y-1 hover:shadow-md">
            <p className="text-lg font-bold text-indigo-700">1,000+</p>
            <p className="text-xs text-slate-500">Initial Sentence Goal</p>
          </div>
          <div className="rounded-2xl border border-emerald-200/70 bg-white p-4 shadow-xs transition-all hover:-translate-y-1 hover:shadow-md">
            <p className="text-lg font-bold text-emerald-700">5 Strata</p>
            <p className="text-xs text-slate-500">Grammatical Coverage</p>
          </div>
          <div className="rounded-2xl border border-sky-200/70 bg-white p-4 shadow-xs transition-all hover:-translate-y-1 hover:shadow-md">
            <p className="text-lg font-bold text-sky-700">UD v2</p>
            <p className="text-xs text-slate-500">10-Col CoNLL-U Standard</p>
          </div>
          <div className="rounded-2xl border border-amber-200/70 bg-white p-4 shadow-xs transition-all hover:-translate-y-1 hover:shadow-md">
            <p className="text-lg font-bold text-amber-700">NFC + Fuzzy</p>
            <p className="text-xs text-slate-500">Duplicate Protection</p>
          </div>
        </div>
      </section>

      <PublicLandingStats />

      <section className="mx-auto max-w-6xl px-6 pb-10">
        <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-indigo-700 text-xs font-semibold uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" />
            About This Research Project
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Building a Clean, Reproducible Bangla Dependency Corpus
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            This platform coordinates contributors, reviewers, and linguistic annotators to construct a balanced Bangla Dependency Treebank across <strong>News &amp; Editorials</strong>, <strong>Literature &amp; Textbooks</strong>, and <strong>Social Media &amp; Blogs</strong>. Every collected sentence undergoes Unicode NFC normalization, Bangla-aware token counting, fuzzy duplicate screening, and explicit source-rights verification before entering blind linguistic annotation and versioned CoNLL-U exports.
          </p>
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3 text-xs text-slate-700">
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
              <p className="font-semibold text-indigo-800">Guided Bangla Auto-Tagging</p>
              <p className="mt-1 text-slate-600">Rule-based cues explain Conditional, Relative, Light Verb, Passive, and Compound Verb patterns in simple Bangla.</p>
            </div>
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
              <p className="font-semibold text-emerald-800">Provenance &amp; Copyright Safety</p>
              <p className="mt-1 text-slate-600">Tracks source URLs, bibliographic references, and license status so unverified rights never leak into public releases.</p>
            </div>
            <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3">
              <p className="font-semibold text-amber-800">Full Audit &amp; Revision Trail</p>
              <p className="mt-1 text-slate-600">Every edit, review decision, and gold annotation is preserved with append-only change logs and dataset versioning.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-14">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-indigo-200/70 bg-white p-6 shadow-xs space-y-2.5 transition-all hover:-translate-y-1 hover:shadow-md">
            <div className="inline-flex rounded-xl bg-indigo-50 p-2.5 text-indigo-600">
              <FileText className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">1. Paragraph &amp; Sentence Collection</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Contributers paste Bangla paragraphs for automatic sentence extraction, guided grammatical pattern suggestions, and shared source provenance tracking.
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200/70 bg-white p-6 shadow-xs space-y-2.5 transition-all hover:-translate-y-1 hover:shadow-md">
            <div className="inline-flex rounded-xl bg-emerald-50 p-2.5 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">2. Quality Control &amp; Quotas</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Live progress charts across domains, sentence lengths, and grammatical strata, with independent review queues, duplicate resolution, and append-only audit logs.
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200/70 bg-white p-6 shadow-xs space-y-2.5 transition-all hover:-translate-y-1 hover:shadow-md">
            <div className="inline-flex rounded-xl bg-amber-50 p-2.5 text-amber-600">
              <GitBranch className="h-5 w-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900">3. UD Annotation &amp; CoNLL-U</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Blind independent dependency annotation, UAS/LAS agreement analysis, structural CoNLL-U validation, and reproducible CSV/JSON/CoNLL-U/ZIP releases.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white/90 py-8">
        <div className="mx-auto max-w-6xl px-6 flex flex-col items-center justify-between gap-3 text-center sm:flex-row sm:text-left">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <span>Bangla Dependency Treebank Research Platform (BDTMS) · Open Academic NLP Infrastructure</span>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50/70 px-4 py-1.5 text-xs font-semibold text-indigo-800">
            <HeartHandshake className="h-3.5 w-3.5 text-indigo-600" />
            <span>Created &amp; Architected by Nazmul Fahim</span>
          </div>
        </div>
      </footer>
    </main>
  );
}
