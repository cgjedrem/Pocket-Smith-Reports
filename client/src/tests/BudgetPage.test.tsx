// BudgetPage — budget overview (GET /api/budget/overview) plus the
// Runway & Burn Rate panel moved here from the Bills page.
// All amounts are synthetic.

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { jsonResponse, runwayFixture, settingsFixture } from "@/components/bills/__tests__/runway-fixtures";
import { BudgetPage } from "@/pages/BudgetPage";
import type { BudgetOverviewResponse, BudgetRow } from "@/types/budget";

function row(overrides: Partial<BudgetRow>): BudgetRow {
  return {
    key: "category:1", title: "Row", group: "personal", kind: null, rhythm: "monthly",
    months_scheduled: 12, typical_month: 100, budget_year: 1200, scheduled_year: 1200,
    last_year_actual: 0, spent_ytd: 0, ...overrides,
  };
}

function overviewFixture(): BudgetOverviewResponse {
  return {
    year: 2031, last_year: 2030, as_of: "2031-03-10", months_with_events: 12, has_split: true,
    partners: [
      {
        partner_id: "owner_b", partner_slot: "b", label: "Partner B", share_percent: 40,
        totals: {
          income_year: 240000, fixed_year: 250000, saving_year: 0, common_year: 0,
          personal_year: 0, pots_year: 0, extra_saving_year: 0, unallocated_year: -10000,
        },
        savings_transfer: { scheduled_year: 0, months: 0, typical_month: 0, needed_month: null },
        rows: [row({ key: "category:9", title: "Rent B", group: "fixed", typical_month: 20833, budget_year: 250000 })],
      },
      {
        partner_id: "owner_a", partner_slot: "a", label: "Partner A", share_percent: 60,
        totals: {
          income_year: 360000, fixed_year: 120000, saving_year: 24000, common_year: 36000,
          personal_year: 12000, pots_year: 33000, extra_saving_year: 0, unallocated_year: 135000,
        },
        savings_transfer: { scheduled_year: 22000, months: 11, typical_month: 2000, needed_month: 3000 },
        rows: [
          row({ key: "category:2", title: "Rent A", group: "fixed", typical_month: 10000, budget_year: 120000 }),
          row({ key: "category:3", title: "Index fund", group: "saving", typical_month: 2000, budget_year: 24000 }),
          row({ key: "category:4", title: "Food", group: "common", typical_month: 3000, budget_year: 36000, last_year_actual: 48000 }),
          row({ key: "category:5", title: "Clothes", group: "personal", typical_month: 1000, budget_year: 12000, last_year_actual: 30000 }),
          row({ key: "pot:Travel", title: "Travel", group: "pot", kind: "mixed", rhythm: "yearly", typical_month: null, months_scheduled: 1, budget_year: 33000, scheduled_year: 500, last_year_actual: 70000, spent_ytd: 6600 }),
          row({ key: "category:6", title: "Games", group: "unbudgeted", kind: "personal", rhythm: "yearly", typical_month: null, months_scheduled: 0, budget_year: 0, scheduled_year: 0, last_year_actual: 4000 }),
        ],
      },
    ],
  };
}

let api: ReturnType<typeof vi.fn>;

beforeEach(() => {
  api = vi.fn(async (url: string) => {
    const path = new URL(url, "http://fixture.test").pathname;
    if (path === "/api/budget/overview") return jsonResponse(overviewFixture());
    if (path === "/api/bills/runway") return jsonResponse(runwayFixture());
    if (path === "/api/settings/runway") return jsonResponse(settingsFixture());
    throw new Error("Unexpected API route");
  });
  vi.stubGlobal("fetch", api);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPage() {
  return render(<MemoryRouter initialEntries={["/budget"]}><BudgetPage /></MemoryRouter>);
}

describe("BudgetPage", () => {
  it("shows each partner's budget, partner A first, and the runway panel", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Budget 2031" })).toBeInTheDocument();
    const regions = screen.getAllByRole("region", { name: /budget$/ });
    expect(regions.map((r) => r.getAttribute("aria-label"))).toEqual(["Partner A budget", "Partner B budget"]);
    await screen.findByText("1.3 months");
  });

  it("answers what goes to investments and savings each month", async () => {
    renderPage();
    const a = within(await screen.findByRole("region", { name: "Partner A budget" }));
    expect(a.getByText("To investments / month").nextSibling).toHaveTextContent("2,000 kr");
    expect(a.getByText("To savings account / month").nextSibling).toHaveTextContent("2,000 kr");
    // Pots need 33,000 over 11 scheduled months = 3,000; 1,000 short.
    expect(a.getByText("Pots need 3,000 kr: 1,000 kr short")).toBeInTheDocument();
    expect(a.getByText("Not allocated / month").nextSibling).toHaveTextContent("11,250 kr");
  });

  it("separates monthly budgets from yearly pots and compares with last year", async () => {
    renderPage();
    const a = within(await screen.findByRole("region", { name: "Partner A budget" }));
    const monthly = within(a.getByRole("heading", { name: "Monthly budgets" }).parentElement as HTMLElement);
    expect(monthly.getByText("Food")).toBeInTheDocument();
    expect(monthly.queryByText("Travel")).not.toBeInTheDocument();
    const yearly = a.getAllByTestId("budget-yearly-row");
    expect(yearly).toHaveLength(1);
    expect(yearly[0]).toHaveTextContent("6,600 kr spent of 33,000 kr");
    expect(yearly[0]).toHaveTextContent("26,400 kr left for 2031");
    // Biggest cut first: Travel 70,000 → 33,000.
    const compare = a.getAllByTestId("budget-compare-row");
    expect(compare[0]).toHaveTextContent("Travel");
    expect(compare[0]).toHaveTextContent("-37,000 kr");
    // Spending with no budget is never drawn as a planned cut.
    expect(compare.map((r) => r.textContent).join(" ")).not.toContain("Games");
    expect(a.getByTestId("budget-unbudgeted")).toHaveTextContent("Spent in 2030 with no budget for 2031: 4,000 kr");
    expect(a.getByTestId("budget-unbudgeted")).toHaveTextContent("Games 4,000 kr");
    expect(a.getByText("Before 333 kr a month that had no budget in 2030")).toBeInTheDocument();
  });

  it("says so when a plan spends more than the income", async () => {
    renderPage();
    const b = within(await screen.findByRole("region", { name: "Partner B budget" }));
    expect(b.getByTestId("budget-over")).toHaveTextContent("10,000 kr more than the year's income");
  });

  it("keeps runway usable when the budget overview fails, and retries", async () => {
    api.mockImplementationOnce(async () => jsonResponse({}, 500));
    renderPage();
    const retry = await screen.findByRole("button", { name: "Retry budget" });
    await screen.findByText("1.3 months");
    fireEvent.click(retry);
    expect(await screen.findByRole("heading", { name: "Budget 2031" })).toBeInTheDocument();
  });
});
