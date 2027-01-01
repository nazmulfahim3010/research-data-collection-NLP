import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminPage from "@/app/admin/page";
import FinalDatasetPage from "@/app/admin/final-dataset/page";

const mockReplace = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: mockReplace }),
  usePathname: () => "/admin",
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

describe("AdminPage Final Approved Dataset & Metadata", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    localStorage.setItem("bdtms_token", "test-admin-token");
    localStorage.setItem("bdtms_role", "admin");
    localStorage.setItem("bdtms_full_name", "Nazmul Fahim (Admin)");
    localStorage.setItem(
      "bdtms_user",
      JSON.stringify({ username: "nazmulfahim3010", full_name: "Nazmul Fahim (Admin)", role: "admin" })
    );

    vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const ok = (data: unknown) =>
        new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });

      if (url.includes("/admin/final-dataset/s1") && init?.method === "PATCH") {
        return ok({ id: "s1", sentence_text: "Updated", status: "approved" });
      }
      if (url.includes("/admin/final-dataset/s2") && init?.method === "DELETE") {
        return ok({ deleted: true, id: "s2" });
      }

      if (url.includes("/analytics/summary")) {
        return ok({
          total_target: 1000,
          total_submitted: 2,
          total_approved: 2,
          total_pending: 0,
          total_revision_requested: 0,
          pending_duplicate_warnings: 0,
          length_distribution_approved: { short: 2 },
          domain_distribution_approved: [{ domain: "News and Editorials", target: 300, approved: 2 }],
          strata_distribution_approved: [{ stratum: "General / Standard", target: 500, approved: 2 }],
          collector_progress: [],
          admin_progress: [],
        });
      }
      if (url.includes("/admin/reviews/queue")) return ok([]);
      if (url.includes("/admin/users")) return ok([]);
      if (url.includes("/taxonomies")) {
        return ok({
          domains: [{ id: "d1", name: "News and Editorials" }],
          grammatical_tags: [{ id: "t1", name: "General / Standard", is_primary_stratum: true }],
        });
      }
      if (url.includes("/admin/final-dataset")) {
        return ok([
          {
            id: "s1",
            sentence_text: "শীতকাল আমার সবচেয়ে প্রিয় ঋতু এবং এটি অনেক আনন্দ দেয়।",
            normalized_text: "শীতকাল আমার সবচেয়ে প্রিয় ঋতু এবং এটি অনেক আনন্দ দেয়।",
            word_count: 10,
            length_category: "short",
            domain_name: "Literature and Textbooks",
            primary_structure_name: "General / Standard",
            secondary_tag_names: ["Relative Clause"],
            notes: "Clean literary sample",
            submitted_by: "Saimon",
            submitted_by_username: "saimon2302",
            submitted_by_role: "collector",
            collection_date: "2027-01-01",
            extraction_method: "rule_based_paragraph",
            batch_id: "batch-1",
            sentence_index: 0,
            created_at: "2027-01-01T10:00:00Z",
            approved_by: "Nazmul Fahim (Admin)",
            approved_by_username: "nazmulfahim3010",
            approved_at: "2027-01-01T11:00:00Z",
            approval_reason: "Verified corpus entry",
            source: {
              source_name: "Prothom Alo",
              source_type: "news",
              source_url: "https://example.com/news",
              bibliographic_ref: "Edition 2027",
              license_type: "CC BY 4.0",
              permission_status: "verified_open_license",
            },
          },
          {
            id: "s2",
            sentence_text: "মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।",
            normalized_text: "মেয়েটি প্রতিদিন সকালে বাগানে সুন্দর ফুল তুলে আনে।",
            word_count: 8,
            length_category: "short",
            domain_name: "News and Editorials",
            primary_structure_name: "Compound Verb",
            secondary_tag_names: [],
            notes: null,
            submitted_by: "Thasfiya",
            submitted_by_username: "Thasfiya2202",
            submitted_by_role: "collector",
            collection_date: "2027-01-01",
            extraction_method: "single_entry",
            batch_id: null,
            sentence_index: null,
            created_at: "2027-01-01T10:05:00Z",
            approved_by: "Nazmul Fahim (Admin)",
            approved_by_username: "nazmulfahim3010",
            approved_at: "2027-01-01T11:05:00Z",
            approval_reason: null,
            source: {
              source_name: "Daily Star Bangla",
              source_type: "news",
              source_url: null,
              bibliographic_ref: "Page 4",
              license_type: null,
              permission_status: "verified_permission",
            },
          },
        ]);
      }
      return ok({});
    });
  });

  it("renders owner-only final dataset page with edit and delete without reason, and blocks others", async () => {
    render(<FinalDatasetPage />);

    await waitFor(() => {
      expect(screen.getByText(/Final Approved Dataset & Metadata \(2\)/i)).toBeTruthy();
    });

    expect(screen.getByText(/Saimon \(@saimon2302\)/i)).toBeTruthy();
    expect(screen.getByText(/Paragraph Batch/i)).toBeTruthy();
    expect(screen.getByText(/Prothom Alo \(news\)/i)).toBeTruthy();
    expect(screen.getByText(/Verified corpus entry/i)).toBeTruthy();
    expect(screen.getByText(/Thasfiya \(@Thasfiya2202\)/i)).toBeTruthy();

    // Edit first item without reason
    const editButtons = screen.getAllByText("Edit");
    fireEvent.click(editButtons[0]);
    const editBox = screen.getByLabelText("Edit final sentence text") as HTMLTextAreaElement;
    fireEvent.change(editBox, { target: { value: "সম্পাদিত বাংলা বাক্য পরীক্ষা।" } });
    fireEvent.click(screen.getByText("Save Changes"));
    await waitFor(() => expect(screen.getByText(/Sentence and metadata updated/i)).toBeTruthy());

    // Delete second item without reason
    const deleteButtons = screen.getAllByText("Delete");
    fireEvent.click(deleteButtons[1]);
    await waitFor(() => expect(screen.getByText(/Sentence deleted from final dataset/i)).toBeTruthy());

    // Non-owner is blocked
    cleanup();
    localStorage.setItem(
      "bdtms_user",
      JSON.stringify({ username: "other_admin", full_name: "Other", role: "admin" })
    );
    render(<FinalDatasetPage />);
    expect(screen.getByText(/Access Restricted/i)).toBeTruthy();
  });

  it("supports selecting multiple sentences in queue to bulk approve or reject with shared reason", async () => {
    const bulkCalls: Array<{ url: string; body: unknown }> = [];
    vi.spyOn(global, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const ok = (data: unknown) =>
        new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });

      if (url.includes("/admin/reviews/bulk")) {
        bulkCalls.push({ url, body: JSON.parse(String(init?.body || "{}")) });
        return ok({ updated_count: 2, decision: "approve", status: "approved", sentence_ids: ["q1", "q2"] });
      }
      if (url.includes("/analytics/summary")) {
        return ok({
          total_target: 1000,
          total_submitted: 2,
          total_approved: 0,
          total_pending: 2,
          total_revision_requested: 0,
          pending_duplicate_warnings: 0,
          length_distribution_approved: {},
          domain_distribution_approved: [],
          strata_distribution_approved: [],
          collector_progress: [],
          admin_progress: [],
        });
      }
      if (url.includes("/admin/reviews/queue")) {
        return ok([
          {
            id: "q1",
            sentence_text: "প্রথম বাক্যটি পরীক্ষার জন্য লেখা হয়েছে।",
            word_count: 6,
            length_category: "short",
            status: "submitted",
            domain_id: "d1",
            primary_structure_id: "t1",
            primary_structure_name: "General / Standard",
            submitted_by: "Saimon",
            source: { source_name: "Prothom Alo", permission_status: "verified_permission" },
          },
          {
            id: "q2",
            sentence_text: "দ্বিতীয় বাক্যটি পরীক্ষার জন্য লেখা হয়েছে।",
            word_count: 6,
            length_category: "short",
            status: "submitted",
            domain_id: "d1",
            primary_structure_id: "t1",
            primary_structure_name: "General / Standard",
            submitted_by: "Thasfiya",
            source: { source_name: "Prothom Alo", permission_status: "verified_permission" },
          },
        ]);
      }
      if (url.includes("/admin/users")) return ok([]);
      if (url.includes("/taxonomies")) {
        return ok({
          domains: [{ id: "d1", name: "News and Editorials" }],
          grammatical_tags: [{ id: "t1", name: "General / Standard", is_primary_stratum: true }],
        });
      }
      if (url.includes("/admin/final-dataset")) return ok([]);
      return ok({});
    });

    render(<AdminPage />);

    await waitFor(() => {
      expect(screen.getByText(/Select All \(2\)/i)).toBeTruthy();
    });

    // Test contributor filter narrows Select All count
    fireEvent.change(screen.getByLabelText("Filter queue by contributor"), { target: { value: "Saimon" } });
    expect(screen.getByText(/Select All \(1\)/i)).toBeTruthy();
    fireEvent.click(screen.getByText("Reset Filters"));
    expect(screen.getByText(/Select All \(2\)/i)).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/Select All \(2\)/i));
    expect(screen.getByText(/Approve Selected \(2\)/i)).toBeTruthy();
    expect(screen.getByText(/Reject Selected \(2\)/i)).toBeTruthy();

    // Reject without reason shows validation error and does not call API
    fireEvent.click(screen.getByText(/Reject Selected \(2\)/i));
    expect(screen.getByText(/Please enter a review reason above before rejecting selected sentences/i)).toBeTruthy();
    expect(bulkCalls).toHaveLength(0);

    // Enter reason and reject
    fireEvent.change(screen.getByPlaceholderText(/Reason \(required for edit \/ reject \/ revision\)/i), {
      target: { value: "Duplicate test batch" },
    });
    fireEvent.click(screen.getByText(/Reject Selected \(2\)/i));

    await waitFor(() => {
      expect(bulkCalls).toHaveLength(1);
    });
    expect(bulkCalls[0].body).toEqual({
      sentence_ids: ["q1", "q2"],
      decision: "reject",
      reason: "Duplicate test batch",
    });
  });

  it("redirects unauthenticated visitors away from /admin to /login", () => {
    localStorage.clear();
    mockReplace.mockClear();
    render(<AdminPage />);
    expect(mockReplace).toHaveBeenCalledWith("/login");
    expect(screen.queryByText(/Review & Edit Queue/i)).toBeNull();
  });
});
