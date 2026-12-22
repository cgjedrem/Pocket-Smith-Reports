// Budget page — the yearly budget overview (calendar + pots + last
// year's spending) and the Runway & Burn Rate panel, which used to sit
// on the Bills page.

import { BudgetOverview } from "@/components/budget/BudgetOverview";
import { RunwayPanel } from "@/components/bills/RunwayPanel";
import { useAmountsHidden } from "@/lib/privacy-store";

export function BudgetPage() {
  // Re-render on privacy toggle, no remount — formatters read the flag.
  useAmountsHidden();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <h1 className="text-2xl font-semibold">Budget</h1>
      <BudgetOverview />
      <RunwayPanel />
    </div>
  );
}
