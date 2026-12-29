"use client";

import { useState } from "react";
import { HelpCircle } from "lucide-react";

const CATEGORY_HELP: Record<string, { bn: string; cues: string; example: string }> = {
  "Relative Clause": {
    bn: "যিনি-তিনি, যে-সে ধরনের সম্পর্কযুক্ত বাক্য।",
    cues: "যিনি...তিনি, যে...সে, যার...তার",
    example: "যিনি গতকাল এসেছিলেন, তিনি আমার শিক্ষক।",
  },
  "Conditional Clause": {
    bn: "যদি-তবে ধরনের শর্তযুক্ত বাক্য।",
    cues: "যদি...তবে, যদি...তাহলে",
    example: "যদি সময় পাও, তবে অবশ্যই আসবে।",
  },
  "Noun + Light Verb": {
    bn: "বিশেষ্য শব্দের সঙ্গে সহায়ক ক্রিয়া যুক্ত বাক্য।",
    cues: "বিশেষ্য + করা/দেওয়া/নেওয়া/হওয়া",
    example: "আমি আবেদন করেছি।",
  },
  "Passive Voice": {
    bn: "কাজটি কীভাবে সম্পন্ন হয়েছে তা প্রধানভাবে বোঝায়।",
    cues: "করা হয়েছে, দেওয়া হলো, পাস করা হয়েছে",
    example: "গতকাল সংসদে নতুন বাজেট পাস করা হয়েছে।",
  },
  "Compound Verb": {
    bn: "একাধিক ক্রিয়া মিলে যৌগিক ক্রিয়ার অর্থ প্রকাশ করে।",
    cues: "-এ/-য়ে ক্রিয়া + ফেলা/যাওয়া/ওঠা",
    example: "সে কাজটি করে ফেলেছে।",
  },
  "General / Standard": {
    bn: "নির্দিষ্ট কোনো বিশেষ ব্যাকরণগত pattern শনাক্ত হয়নি।",
    cues: "সাধারণ বাক্য",
    example: "আমি প্রতিদিন সকালে খবরের কাগজ পড়ি।",
  },
};

export function GrammarHelpTooltip({ categoryName }: { categoryName: string }) {
  const [open, setOpen] = useState(false);
  const info = CATEGORY_HELP[categoryName] || CATEGORY_HELP["General / Standard"];

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setOpen(false)}
        aria-label={`Help for ${categoryName}`}
        className="ml-1 inline-flex items-center text-slate-400 hover:text-indigo-600 focus:outline-none"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div
          role="tooltip"
          className="absolute left-0 top-6 z-30 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-lg space-y-1"
        >
          <p className="font-semibold text-slate-900">{categoryName}</p>
          <p className="text-slate-700">{info.bn}</p>
          <p className="text-slate-500">Triggers: {info.cues}</p>
          <p className="text-indigo-700">Example: {info.example}</p>
        </div>
      )}
    </span>
  );
}
