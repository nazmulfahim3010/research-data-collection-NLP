"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { apiFetch, setAuth } from "@/lib/api";

interface LoginResp {
  access_token: string;
  user: { id: string; username?: string | null; email?: string | null; full_name: string; role: string; can_annotate?: boolean };
}

const QUICK_ACCOUNTS = [
  { label: "nazmulfahim3010 (All Access)", username: "nazmulfahim3010" },
  { label: "Thasfiya2202 (Collector + Annotator)", username: "Thasfiya2202" },
  { label: "saimon2302 (Collector)", username: "saimon2302" },
  { label: "collector01", username: "collector01" },
  { label: "annotator01", username: "annotator01" },
];

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<LoginResp>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ username }),
      });
      setAuth(res.access_token, {
        id: res.user.id,
        email: res.user.email || res.user.username || "",
        full_name: res.user.full_name,
        role: res.user.role,
        can_annotate: res.user.can_annotate,
      });
      if (res.user.role === "admin") router.push("/admin");
      else if (res.user.role === "annotator") router.push("/annotation");
      else router.push("/collector");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-50/70 via-slate-50 to-emerald-50/40 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-indigo-700">
            <BookOpen className="h-6 w-6" />
            <span className="text-sm font-semibold tracking-wide uppercase">BDTMS Platform</span>
          </div>
          <ThemeToggle />
        </div>
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Researcher Sign In</h1>
        <p className="mt-1 text-sm text-slate-600">
          Access the Bangla Dependency Treebank workspace.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600">
              Username
            </label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="nazmulfahim3010"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">Quick fill:</span>
            {QUICK_ACCOUNTS.map((acc) => (
              <button
                key={acc.username}
                type="button"
                onClick={() => setUsername(acc.username)}
                className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 transition"
              >
                {acc.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    </main>
  );
}
