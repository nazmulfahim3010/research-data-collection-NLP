"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, BookOpen, CheckCheck, LogOut, X } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { apiFetch, clearAuth, getToken } from "@/lib/api";

interface StoredUser {
  username?: string | null;
  full_name: string;
  email: string;
  role: string;
  can_annotate?: boolean;
}

interface NotificationItem {
  id: string;
  sentence_id: string;
  sentence_text: string;
  sentence_status: string;
  decision: string;
  review_reason?: string | null;
  reviewer_name: string;
  created_at: string;
  is_unread: boolean;
}

function decisionLabel(decision: string): { text: string; cls: string } {
  if (decision === "request_revision") return { text: "Revision Requested", cls: "bg-amber-100 text-amber-800" };
  if (decision === "approve") return { text: "Approved", cls: "bg-emerald-100 text-emerald-800" };
  if (decision === "reject") return { text: "Rejected", cls: "bg-rose-100 text-rose-800" };
  return { text: decision.replace("_", " "), cls: "bg-slate-100 text-slate-700" };
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.07, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.19);
    });
  } catch {
    // Ignore audio errors if browser autoplay policy blocks sound before interaction
  }
}

export function AppNav({ title }: { title: string }) {
  const router = useRouter();
  const [user, setUser] = useState<StoredUser | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [floatingNotif, setFloatingNotif] = useState<NotificationItem | null>(null);
  const lastActivityRef = useRef<number>(0);
  const latestSeenNotifIdRef = useRef<string | null>(null);
  const initializedNotifsRef = useRef<boolean>(false);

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

  useEffect(() => {
    lastActivityRef.current = Date.now();
    const markActive = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"] as const;
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    // Mark user as connected/working immediately on page entry
    if (getToken() && document.visibilityState === "visible") {
      apiFetch("/auth/heartbeat", {
        method: "POST",
        body: JSON.stringify({ seconds: 5 }),
      }).catch(() => {});
    }

    const timer = window.setInterval(() => {
      if (!getToken()) return;
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastActivityRef.current > 60_000) return;
      apiFetch("/auth/heartbeat", {
        method: "POST",
        body: JSON.stringify({ seconds: 30 }),
      }).catch(() => {});
    }, 30_000);

    return () => {
      window.clearInterval(timer);
      events.forEach((ev) => window.removeEventListener(ev, markActive));
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let hideTimer: number | undefined;

    async function fetchNotifications() {
      if (!getToken()) return;
      try {
        const res = await apiFetch<{ unread_count: number; items: NotificationItem[] }>("/sentences/notifications");
        if (cancelled) return;
        const items = res.items || [];
        setNotifications(items);
        setUnreadCount(res.unread_count || 0);

        const newest = items[0];
        if (!initializedNotifsRef.current) {
          initializedNotifsRef.current = true;
          latestSeenNotifIdRef.current = newest?.id || null;
          return;
        }

        if (
          newest &&
          newest.is_unread &&
          newest.id !== latestSeenNotifIdRef.current &&
          document.visibilityState === "visible"
        ) {
          latestSeenNotifIdRef.current = newest.id;
          setFloatingNotif(newest);
          playNotificationChime();
          if (hideTimer) window.clearTimeout(hideTimer);
          hideTimer = window.setTimeout(() => setFloatingNotif(null), 8000);
        } else if (newest) {
          latestSeenNotifIdRef.current = newest.id;
        }
      } catch {
        // Ignore transient polling failures
      }
    }

    fetchNotifications();
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchNotifications();
      }
    }, 20_000);

    return () => {
      cancelled = true;
      window.clearInterval(poll);
      if (hideTimer) window.clearTimeout(hideTimer);
    };
  }, []);

  async function markAllRead() {
    try {
      await apiFetch("/sentences/notifications/read", { method: "POST" });
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_unread: false })));
    } catch {
      // ignore
    }
  }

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
            <span className="font-display">BDTMS</span>
          </Link>
          <span className="text-slate-300">/</span>
          <span className="text-sm font-medium text-slate-700">{title}</span>
        </div>

        <div className="flex items-center gap-3">
          {user?.role === "admin" && (
            <div className="hidden md:flex items-center gap-1.5 text-xs">
              <Link href="/admin" className="rounded-md px-2 py-1 font-medium text-slate-700 hover:bg-slate-100">Admin</Link>
              {user.username?.toLowerCase() === "nazmulfahim3010" && (
                <Link href="/admin/final-dataset" className="rounded-md px-2 py-1 font-medium text-indigo-700 hover:bg-indigo-50">Final Dataset</Link>
              )}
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
          {user && (
            <div className="relative">
              <button
                type="button"
                aria-label="Notification Center"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg z-40 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Notifications ({unreadCount} unread)
                    </span>
                    <div className="flex items-center gap-2">
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllRead}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all as read
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label="Close notifications"
                        onClick={() => setNotifOpen(false)}
                        className="text-slate-400 hover:text-slate-700"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-80 overflow-y-auto space-y-2">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-500">
                        No review notifications yet.
                      </p>
                    ) : (
                      notifications.map((n) => {
                        const badge = decisionLabel(n.decision);
                        return (
                          <div
                            key={n.id}
                            className={`rounded-xl border p-2.5 text-xs space-y-1 ${
                              n.is_unread ? "border-indigo-200 bg-indigo-50/50" : "border-slate-200 bg-slate-50/70"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                                {badge.text}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {new Date(n.created_at).toLocaleString()}
                              </span>
                            </div>
                            <p className="font-medium text-slate-900 line-clamp-2">{n.sentence_text}</p>
                            <p className="text-[11px] text-slate-600">Reviewed by {n.reviewer_name}</p>
                            {n.review_reason && (
                              <p className="text-[11px] font-medium text-amber-800">
                                Reason: {n.review_reason}
                              </p>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="border-t border-slate-200 pt-2 text-right">
                    <Link
                      href="/collector#my-submissions"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      View in My Submissions →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}
          <button
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {floatingNotif && (
        <div
          role="alert"
          className="fixed bottom-5 right-5 z-50 w-80 sm:w-96 rounded-2xl border border-indigo-200 bg-white p-4 shadow-xl space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${decisionLabel(floatingNotif.decision).cls}`}>
              {decisionLabel(floatingNotif.decision).text}
            </span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setFloatingNotif(null)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs font-medium text-slate-900 line-clamp-2">{floatingNotif.sentence_text}</p>
          {floatingNotif.review_reason && (
            <p className="text-xs text-amber-800 font-medium">Reason: {floatingNotif.review_reason}</p>
          )}
          <div className="flex items-center justify-between pt-1 text-[11px]">
            <span className="text-slate-500">By {floatingNotif.reviewer_name}</span>
            <Link
              href="/collector#my-submissions"
              onClick={() => setFloatingNotif(null)}
              className="font-semibold text-indigo-600 hover:underline"
            >
              Open My Submissions →
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
