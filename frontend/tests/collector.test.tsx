import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CollectorPage from "@/app/collector/page";
import MySubmissionsPage from "@/app/collector/submissions/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  PieChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Pie: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Cell: () => <div />,
  Bar: () => <div />,
  XAxis: () => <div />,
  YAxis: () => <div />,
  CartesianGrid: () => <div />,
  Tooltip: () => <div />,
  Legend: () => <div />,
}));

const TAXONOMIES = {
  domains: [{ id: "dom-lit", name: "Literature and Textbooks", is_primary_stratum: false }],
  grammatical_tags: [
    { id: "str-gen", name: "General / Standard", is_primary_stratum: true },
    { id: "str-comp", name: "Compound Verb", is_primary_stratum: true },
    { id: "sec-rel", name: "Relative Clause", is_primary_stratum: false },
  ],
};

function makeAnalyzeItem(index: number, text: string, isValid = true) {
  return {
    index,
    sentence_text: text,
    word_count: isValid ? 8 : 2,
    char_count: text.length,
    length_category: "short",
    is_valid: isValid,
    errors: isValid ? [] : ["Sentence must have at least 5 tokens (found 2)."],
    warnings: [],
    exact_duplicate_id: null,
    intra_batch_duplicate_of: null,
    fuzzy_matches: [],
    suggested_primary_stratum: {
      id: "str-gen",
      name: "General / Standard",
      detection_method: "rule-based",
      confidence: "low",
      matched_cues: [],
    },
  };
}

describe("Unified CollectorPage (/collector)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("extracts a single-sentence paragraph into a review card", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith("/taxonomies")) return new Response(JSON.stringify(TAXONOMIES), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/sentences")) return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/analytics/summary")) return new Response(JSON.stringify({ collector_progress: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/batches/analyze")) {
        return new Response(
          JSON.stringify({ total_extracted: 1, items: [makeAnalyzeItem(1, "আমি প্রতিদিন সকালে স্কুলে যাই এবং পড়াশোনা করি।")] }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CollectorPage />);
    await waitFor(() => expect(screen.getByText("Analyze Paragraph")).toBeTruthy());

    const input = screen.getByPlaceholderText(/সম্পূর্ণ বাংলা অনুচ্ছেদ/);
    fireEvent.change(input, { target: { value: "আমি প্রতিদিন সকালে স্কুলে যাই এবং পড়াশোনা করি।" } });
    fireEvent.click(screen.getByText("Analyze Paragraph"));

    await waitFor(() => expect(screen.getByTestId("batch-card-1")).toBeTruthy());
    expect(screen.getByText("Send All Selected to Admin (1)")).toBeTruthy();

    // Test 1-click Confirm Suggestion & Bangla Cheat Sheet toggle
    fireEvent.click(screen.getByText("Confirm Suggestion"));
    expect(screen.getByText("Contributer Confirmed")).toBeTruthy();
    fireEvent.click(screen.getByText(/বাংলা বাক্য সংগ্রহ: সহজ ব্যাকরণ নির্দেশিকা/));
    expect(screen.getByText("সহজে চেনার উপায়")).toBeTruthy();
  });

  it("extracts 4-sentence paragraph into 4 cards, supports edit/split/merge/select/retry and submits shared metadata", async () => {
    let submitCalls = 0;
    let submittedPayload: Record<string, unknown> | null = null;

    const winterItems = [
      makeAnalyzeItem(1, "শীতকাল আমার সবচেয়ে প্রিয় ঋতু।", true),
      makeAnalyzeItem(2, "এ সময় প্রকৃতি থাকে শান্ত ও নির্মল, আর সকালবেলায় হালকা কুয়াশা ও মিষ্টি রোদ মন ভরিয়ে দেয়।", true),
      makeAnalyzeItem(3, "ছোট।", false),
      makeAnalyzeItem(4, "সব মিলিয়ে শীতকাল আমাকে আনন্দ ও সতেজতা এনে দেয়, তাই ঋতুটি আমার এত প্রিয়।", true),
    ];

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/taxonomies")) return new Response(JSON.stringify(TAXONOMIES), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/sentences")) return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/analytics/summary")) return new Response(JSON.stringify({ collector_progress: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
      if (url.endsWith("/batches/analyze")) {
        return new Response(JSON.stringify({ total_extracted: 4, items: winterItems }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/batches/submit")) {
        submitCalls += 1;
        submittedPayload = JSON.parse(String(init?.body || "{}"));
        if (submitCalls === 1) {
          return new Response(JSON.stringify({ detail: "Temporary network error" }), { status: 503, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ batch_id: "b-1", saved_count: 3, skipped: [] }), { status: 201, headers: { "Content-Type": "application/json" } });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CollectorPage />);
    await waitFor(() => expect(screen.getByPlaceholderText("e.g. Prothom Alo")).toBeTruthy());

    fireEvent.change(screen.getByPlaceholderText("e.g. Prothom Alo"), { target: { value: "Prothom Alo" } });
    fireEvent.change(screen.getByPlaceholderText("https://..."), { target: { value: "https://prothomalo.com/w" } });

    const input = screen.getByPlaceholderText(/সম্পূর্ণ বাংলা অনুচ্ছেদ/);
    fireEvent.change(input, {
      target: {
        value:
          "শীতকাল আমার সবচেয়ে প্রিয় ঋতু। এ সময় প্রকৃতি থাকে শান্ত ও নির্মল। ছোট। সব মিলিয়ে শীতকাল আমাকে আনন্দ ও সতেজতা এনে দেয়।",
      },
    });
    fireEvent.click(screen.getByText("Analyze Paragraph"));

    await waitFor(() => expect(screen.getByTestId("batch-card-4")).toBeTruthy());
    // 3 valid selected, 1 invalid deselected
    expect(screen.getByText("Send All Selected to Admin (3)")).toBeTruthy();

    // Test Deselect All and Select All Valid
    fireEvent.click(screen.getByText("Deselect All"));
    expect(screen.getByText("Send All Selected to Admin (0)")).toBeTruthy();
    fireEvent.click(screen.getByText("Select All Valid"));
    expect(screen.getByText("Send All Selected to Admin (3)")).toBeTruthy();

    // Test independent edit on card 1
    const editBox1 = screen.getByLabelText("Edit sentence 1") as HTMLTextAreaElement;
    fireEvent.change(editBox1, { target: { value: "শীতকাল আমার সবচেয়ে প্রিয় ঋতু এবং সুন্দর।" } });
    expect(editBox1.value).toContain("এবং সুন্দর");

    // Test Split & Merge controls
    const splitButtons = screen.getAllByTitle("Split sentence");
    fireEvent.click(splitButtons[0]);
    await waitFor(() => expect(screen.getByTestId("batch-card-5")).toBeTruthy());
    const mergeButtons = screen.getAllByTitle("Merge with next sentence");
    fireEvent.click(mergeButtons[0]);
    await waitFor(() => expect(screen.queryByTestId("batch-card-5")).toBeNull());

    // Submit -> fails first (503), then Retry Submit succeeds with same idempotency_key
    fireEvent.click(screen.getByText(/Send All Selected to Admin/));
    await waitFor(() => expect(screen.getByText("Retry Submit")).toBeTruthy());
    const firstKey = (submittedPayload as unknown as { idempotency_key: string }).idempotency_key;

    fireEvent.click(screen.getByText("Retry Submit"));
    await waitFor(() => expect(screen.getByText(/Sent 3 sentence\(s\) to Admin/)).toBeTruthy());
    expect((submittedPayload as unknown as { idempotency_key: string }).idempotency_key).toBe(firstKey);
    expect((submittedPayload as unknown as { source: { source_name: string } }).source.source_name).toBe("Prothom Alo");
  });

  it("shows only accepted, revision, and rejected in My Submissions sub-page and supports full metadata revision edit", async () => {
    localStorage.setItem("bdtms_token", "col-token");
    localStorage.setItem("bdtms_role", "collector");
    localStorage.setItem("bdtms_user", JSON.stringify({ username: "saimon2302", full_name: "Saimon", role: "collector" }));

    const captured: { patchPayload: { source?: { source_name: string }; submit?: boolean } | null } = { patchPayload: null };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/taxonomies")) {
          return new Response(JSON.stringify(TAXONOMIES), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (url.endsWith("/sentences/notifications")) {
          return new Response(JSON.stringify({ unread_count: 0, items: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (url.endsWith("/sentences")) {
          return new Response(
            JSON.stringify([
              {
                id: "s-sub",
                sentence_text: "অপেক্ষমান বাক্যটি এখানে দেখাবে না।",
                word_count: 5,
                length_category: "short",
                status: "submitted",
              },
              {
                id: "s-app",
                sentence_text: "অনুমোদিত বাক্যটি এখানে অবশ্যই দেখাবে।",
                word_count: 5,
                length_category: "short",
                status: "approved",
              },
              {
                id: "s-rev",
                sentence_text: "সংশোধনের জন্য ফেরত পাঠানো বাক্যটি এখানে আছে।",
                word_count: 7,
                length_category: "short",
                domain_id: "dom-lit",
                primary_structure_id: "str-gen",
                secondary_tag_ids: [],
                notes: "Initial note",
                source: {
                  source_name: "Old Source",
                  source_type: "news",
                  source_url: "https://old.example.com",
                  bibliographic_ref: "Ref 1",
                  permission_status: "permission_pending",
                },
                status: "revision_requested",
                latest_review_reason: "Update source name",
              },
              {
                id: "s-rej",
                sentence_text: "বাতিল করা বাক্যটিও তালিকায় দেখাবে।",
                word_count: 5,
                length_category: "short",
                status: "rejected",
              },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("/sentences/s-rev") && init?.method === "PATCH") {
          captured.patchPayload = JSON.parse(String(init.body || "{}"));
          return new Response(JSON.stringify({ id: "s-rev", status: "submitted" }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return new Response("{}", { status: 200 });
      })
    );

    render(<MySubmissionsPage />);
    await waitFor(() => expect(screen.getByText("অনুমোদিত বাক্যটি এখানে অবশ্যই দেখাবে।")).toBeTruthy());

    expect(screen.queryByText("অপেক্ষমান বাক্যটি এখানে দেখাবে না।")).toBeNull();
    expect(screen.getByText("সংশোধনের জন্য ফেরত পাঠানো বাক্যটি এখানে আছে।")).toBeTruthy();
    expect(screen.getByText("বাতিল করা বাক্যটিও তালিকায় দেখাবে।")).toBeTruthy();

    fireEvent.click(screen.getByText("Edit & Resubmit"));
    const srcInput = screen.getByLabelText("Revision Source Name") as HTMLInputElement;
    expect(srcInput.value).toBe("Old Source");
    fireEvent.change(srcInput, { target: { value: "Corrected Daily" } });
    fireEvent.click(screen.getByText("Resubmit"));

    await waitFor(() => expect(captured.patchPayload).not.toBeNull());
    expect(captured.patchPayload?.source?.source_name).toBe("Corrected Daily");
    expect(captured.patchPayload?.submit).toBe(true);
  });

  it("renders notification center bell with unread revision alert and marks all as read", async () => {
    localStorage.setItem("bdtms_token", "col-token");
    localStorage.setItem("bdtms_user", JSON.stringify({ username: "saimon2302", full_name: "Saimon", role: "collector" }));

    let markedRead = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/sentences/notifications/read") && init?.method === "POST") {
          markedRead = true;
          return new Response(JSON.stringify({ unread_count: 0 }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (url.endsWith("/sentences/notifications")) {
          return new Response(
            JSON.stringify({
              unread_count: 1,
              items: [
                {
                  id: "rev-1",
                  sentence_id: "s-1",
                  sentence_text: "সংশোধনের জন্য ফেরত পাঠানো বাক্য।",
                  sentence_status: "revision_requested",
                  decision: "request_revision",
                  review_reason: "Check source URL",
                  reviewer_name: "Nazmul Fahim (Admin)",
                  created_at: "2027-01-02T12:00:00Z",
                  is_unread: true,
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/taxonomies")) return new Response(JSON.stringify(TAXONOMIES), { status: 200, headers: { "Content-Type": "application/json" } });
        if (url.endsWith("/sentences")) return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
        if (url.endsWith("/analytics/summary")) return new Response(JSON.stringify({ collector_progress: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
        return new Response("{}", { status: 200 });
      })
    );

    render(<CollectorPage />);
    const bell = await screen.findByLabelText("Notification Center");
    await waitFor(() => expect(screen.getByText("1")).toBeTruthy());

    fireEvent.click(bell);
    expect(screen.getByText(/Reason: Check source URL/i)).toBeTruthy();

    fireEvent.click(screen.getByText("Mark all as read"));
    await waitFor(() => expect(markedRead).toBe(true));
  });

  it("renders Personal Progress Track with right percentage, reviewer-modified, revision, and pending counts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/sentences/personal-progress")) {
          return new Response(
            JSON.stringify({
              total_submitted: 10,
              approved_clean_count: 6,
              modified_by_reviewer_count: 2,
              needs_modification_count: 1,
              pending_count: 1,
              rejected_count: 0,
              right_pct: 60.0,
              accuracy_of_reviewed_pct: 66.7,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.endsWith("/taxonomies")) return new Response(JSON.stringify(TAXONOMIES), { status: 200, headers: { "Content-Type": "application/json" } });
        if (url.endsWith("/sentences")) return new Response(JSON.stringify([]), { status: 200, headers: { "Content-Type": "application/json" } });
        if (url.endsWith("/analytics/summary")) return new Response(JSON.stringify({ collector_progress: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
        return new Response("{}", { status: 200 });
      })
    );

    render(<CollectorPage />);
    await waitFor(() => expect(screen.getByText("Personal Progress Track")).toBeTruthy());
    expect(screen.getByText("60% Right")).toBeTruthy();
    expect(screen.getByText("66.7% of reviewed clean")).toBeTruthy();
    expect(screen.getByText("Modified by Reviewer")).toBeTruthy();
    expect(screen.getByText("Needs Modification")).toBeTruthy();
    expect(screen.getAllByText("Pending Review").length).toBeGreaterThanOrEqual(2);
  });
});
