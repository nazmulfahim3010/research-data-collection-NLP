import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import Home from "@/app/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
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

describe("Public Landing Page (/)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders public non-private corpus stats, data types, project details, and creator credit", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          total_target: 1000,
          total_approved: 266,
          total_submitted: 350,
          length_distribution: { short: 90, medium: 100, long: 76 },
          domain_distribution: [{ domain: "News and Editorials", approved: 150, target: 300 }],
          strata_distribution: [{ stratum: "General / Standard", approved: 120, target: 500 }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<Home />);

    await waitFor(() => {
      expect(screen.getByText("266")).toBeTruthy();
      expect(screen.getByText("350")).toBeTruthy();
    });

    expect(screen.getByText(/Dataset Collection Progress & Data Types/i)).toBeTruthy();
    expect(screen.getByText(/Created & Architected by Nazmul Fahim/i)).toBeTruthy();
  });
});
