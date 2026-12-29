"use client";

import { useState } from "react";
import { BookOpenCheck, ChevronDown, ChevronUp } from "lucide-react";

const GUIDE_ROWS = [
  {
    category: "Relative Clause",
    cue: "যিনি-তিনি, যে-সে, যার-তার",
    example: "যিনি এসেছিলেন, তিনি আমার শিক্ষক।",
  },
  {
    category: "Conditional Clause",
    cue: "যদি-তবে, যদি-তাহলে",
    example: "যদি সময় পাও, তবে আসবে।",
  },
  {
    category: "Noun + Light Verb",
    cue: "বিশেষ্য + করা/দেওয়া/নেওয়া ইত্যাদি",
    example: "আবেদন করা, সিদ্ধান্ত নেওয়া।",
  },
  {
    category: "Passive Voice",
    cue: "করা হয়েছে, দেওয়া হলো, পাস করা হয়েছে",
    example: "বাজেট পাস করা হয়েছে।",
  },
  {
    category: "Compound Verb",
    cue: "একাধিক ক্রিয়া মিলে যৌগিক ক্রিয়ার অর্থ প্রকাশ করে",
    example: "সে কাজটি করে ফেলেছে।",
  },
  {
    category: "General / Standard",
    cue: "নির্দিষ্ট pattern শনাক্ত হয়নি",
    example: "আমি প্রতিদিন সকালে খবরের কাগজ পড়ি।",
  },
];

export function CollectorCheatSheet() {
  const [open, setOpen] = useState(false);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-slate-50 transition"
      >
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
          <BookOpenCheck className="h-4 w-4 text-indigo-600" />
          বাংলা বাক্য সংগ্রহ: সহজ ব্যাকরণ নির্দেশিকা (Contributer Cheat Sheet)
        </span>
        {open ? <ChevronUp className="h-4 w-4 text-slate-500" /> : <ChevronDown className="h-4 w-4 text-slate-500" />}
      </button>

      {open && (
        <div className="border-t border-slate-200 px-5 py-4 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2 pr-4">Category</th>
                <th className="py-2 pr-4">সহজে চেনার উপায়</th>
                <th className="py-2">Example</th>
              </tr>
            </thead>
            <tbody>
              {GUIDE_ROWS.map((r) => (
                <tr key={r.category} className="border-b border-slate-100 last:border-0">
                  <td className="py-2.5 pr-4 font-semibold text-indigo-700">{r.category}</td>
                  <td className="py-2.5 pr-4 text-slate-700">{r.cue}</td>
                  <td className="py-2.5 text-slate-900">{r.example}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
