// GET /api/budget/overview — mirrors src/budget_api/models/budget.py.
// Every amount is the partner's own part (common categories at their share).

export type BudgetGroup =
  | "income"
  | "fixed"
  | "saving"
  | "common"
  | "personal"
  | "pot"
  | "unbudgeted";

export interface BudgetRow {
  key: string;
  title: string;
  group: BudgetGroup;
  kind: "common" | "personal" | "mixed" | null;
  rhythm: "monthly" | "yearly";
  months_scheduled: number;
  typical_month: number | null;
  budget_year: number;
  scheduled_year: number;
  last_year_actual: number;
  spent_ytd: number;
}

export interface BudgetTotals {
  income_year: number;
  fixed_year: number;
  saving_year: number;
  common_year: number;
  personal_year: number;
  pots_year: number;
  extra_saving_year: number;
  unallocated_year: number;
}

export interface BudgetSavingsTransfer {
  scheduled_year: number;
  months: number;
  typical_month: number;
  needed_month: number | null;
}

export interface BudgetPartner {
  partner_id: string;
  partner_slot: "a" | "b" | "";
  label: string;
  share_percent: number | null;
  totals: BudgetTotals;
  savings_transfer: BudgetSavingsTransfer;
  rows: BudgetRow[];
}

export interface BudgetOverviewResponse {
  year: number;
  last_year: number;
  as_of: string;
  months_with_events: number;
  has_split: boolean;
  partners: BudgetPartner[];
}
