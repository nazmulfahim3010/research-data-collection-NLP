"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookOpen, LogOut } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { clearAuth } from "@/lib/api";

interface StoredUser {
  full_name: string;
  email: string;
  role: string;
  can_annotate?: boolean;
}

export function AppNav({ title }: { title: string }) {
  const router = useRouter();
  const [user, setUser] = useState<StoredUser | null>(null);

  useEffect(() => {
    const raw = localStorage.getItem("bdtms_user");
    if (raw) {
      try {
        setUser(JSON.parse(raw));
      } catch {
        setUser(null);
      }
    }
  }, []);

  function logout() {
    clearAuth();
    router.push("/login");
  }

  return (
    <nav className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 text-indigo-700 font-semibold">
            <BookOpen className="h-5 w-5" />
            <span>BDTMS</span>
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-sm font-medium text-slate-700">{title}</span>
        </div>

        <div className="flex items-center gap-3">
          {user?.role === "admin" && (
            <div className="hidden md:flex items-center gap-1.5 text-xs">
              <Link href="/admin" className="rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-100">Admin</Link>
              <Link href="/collector" className="rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-100">Contributer</Link>
              <Link href="/annotation" className="rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-100">Annotation</Link>
            </div>
          )}
          {user?.role === "collector" && user.can_annotate && (
            <div className="hidden md:flex items-center gap-1.5 text-xs">
              <Link href="/collector" className="rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-100">Contributer</Link>
              <Link href="/annotation" className="rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-100">Annotation</Link>
            </div>
          )}
          {user && (
            <div className="hidden sm:flex items-center gap-2 text-xs">
              <span className="font-medium text-slate-700">{user.full_name}</span>
              <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-medium capitalize text-indigo-700 ring-1 ring-indigo-200">
                {user.role === "collector" ? "contributer" : user.role}
              </span>
            </div>
          )}
          <ThemeToggle />
          <button
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </nav>
  );
}
