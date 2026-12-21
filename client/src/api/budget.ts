import { apiGet } from "./client";
import type { BudgetOverviewResponse } from "@/types/budget";

export function getBudgetOverview(): Promise<BudgetOverviewResponse> {
  return apiGet<BudgetOverviewResponse>("/api/budget/overview", { cache: "no-store" });
}
