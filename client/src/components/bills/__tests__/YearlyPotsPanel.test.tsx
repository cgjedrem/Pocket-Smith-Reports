// YearlyPotsPanel — top of the Bills page. Synthetic amounts.

import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/bills-source", () => ({ getMonths: vi.fn(() => []) }));
vi.mock("@/hooks/useBillsSourceSubscription", () => ({ useBillsSourceSubscription: vi.fn(() => 0) }));

import { getMonths } from "@/lib/bills-source";
import type { MonthData } from "@/types/api";

import { YearlyPotsPanel } from "../YearlyPotsPanel";

function month(key: string, pots: { name: string; annual: number; spent: number; remaining: number }[] | null): MonthData {
  const [year, m] = key.split("-").map(Number);
  return {
    key, label: key, year, monthIndex: m - 1,
    partners: [
      { partner: { partner_id: "owner_a", partner_slot: "a", label: "Partner A" }, yearlyPots: pots },
      { partner: { partner_id: "owner_b", partner_slot: "b", label: "Partner B" }, yearlyPots: null },
    ],
  } as unknown as MonthData;
}

afterEach(() => {
  vi.useRealTimers();
});

describe("YearlyPotsPanel", () => {
  it("renders nothing when no loaded month has pots", () => {
    vi.mocked(getMonths).mockReturnValue([month("2030-12", null)]);
    const { container } = render(<YearlyPotsPanel />);
    expect(container).toBeEmptyDOMElement();
  });

  it("before the pots' year starts, shows next year's pots untouched", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2030, 11, 20));
    vi.mocked(getMonths).mockReturnValue([
      month("2030-12", null),
      month("2031-01", [{ name: "Travel", annual: 30000, spent: 0, remaining: 30000 }]),
    ]);
    render(<YearlyPotsPanel />);
    const panel = within(screen.getByTestId("yearly-pots-panel"));
    expect(panel.getByRole("heading", { name: "Yearly pots 2031" })).toBeInTheDocument();
    expect(panel.getByText("Partner A")).toBeInTheDocument();
    expect(panel.queryByText("Partner B")).not.toBeInTheDocument();
    expect(panel.getByTestId("yearly-pot")).toHaveTextContent("30,000 kr left");
  });

  it("during the year, uses the current month and flags an overspent pot", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2031, 2, 10));
    vi.mocked(getMonths).mockReturnValue([
      month("2031-02", [{ name: "Travel", annual: 30000, spent: 1000, remaining: 29000 }]),
      month("2031-03", [{ name: "Travel", annual: 30000, spent: 32000, remaining: -2000 }]),
      month("2031-04", [{ name: "Travel", annual: 30000, spent: 32000, remaining: -2000 }]),
    ]);
    render(<YearlyPotsPanel />);
    const pot = screen.getByTestId("yearly-pot");
    expect(pot).toHaveTextContent("2,000 kr over");
    expect(pot).toHaveTextContent("32,000 kr spent of 30,000 kr");
    expect(screen.getByText(/as of 2031-03/)).toBeInTheDocument();
  });
});
