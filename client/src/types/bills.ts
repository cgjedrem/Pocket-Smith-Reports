// TS types — mirror backend Pydantic models exactly.
// Source: src/budget_api/models/bills.py + design doc L4.

import type { DecimalString, HistoryReason } from "./lifestyle-creep";

export interface CategorySpend {
  title: string;
  amount: DecimalString;
}

export interface CCSpendHistory {
  status: "complete" | "partial" | "unavailable";
  reason: HistoryReason;
  scope_key: string | null;
  categories: Record<string, CategorySpend> | null;
  uncategorized_amount: DecimalString | null;
}

export type BillsEventType = "bill" | "buy" | "savings" | "salary";
export type BillsPartnerStatus = "covered" | "partial" | "shortfall";

export interface BillsEvent {
  id: string;
  date: string; // YYYY-MM-DD
  day: number; // 1-31
  title: string; // category name (e.g. "Mortgage", "Salary (Partner B)")
  type: BillsEventType;
  account: string; // bank account name (e.g. "A-Check Nordic Bank")
  partner: string;
  amount: number;
  is_cc_payment: boolean;
  is_matched: boolean | null;
  /** US4 (schema 5+, pydantic defaults "" pre-schema-5): stable semantic
   * identity — account_mappings partner key. */
  partner_id: string;
  /** US4: BE-assigned display slot, deterministic sorted partner_id order. */
  partner_slot: "a" | "b" | "";
}

export interface BillsSourceCounts {
  ps_events_fetched: number;
  ps_transactions_fetched: number;
  events_kept_after_filter: number;
}

export interface PartnerBills {
  partner: string;
  /** US4 (schema 5+, pydantic defaults "" pre-schema-5): stable semantic
   * identity — account_mappings partner key. */
  partner_id: string;
  /** US4: BE-assigned display slot, deterministic sorted partner_id order. */
  partner_slot: "a" | "b" | "";
  salary: number;
  bills: number;
  /** Sum of type="buy" events per partner (planned CC purchases).
   * Distinct from real_cc_bill / estimated_cc_bill (realized card spend).
   * BE-side input to everyday_budget (F2 §8). */
  planned_cc_buys: number;
  /** F2 §8 locked: salary(m+1) − bills(m+1) − scheduledCcBuys(m+1),
   * computed BE-side. Null when m+1 data missing (last sync-window
   * month) → FE hides the budget zone. Negative stays negative. */
  everyday_budget: number | null;
  savings_transfer: number;
  /** "Left after bills" = salary − bills − cc_bill. Static,
   * event-derived. NOT savings — never feeds savings_balance. BE
   * defaults 0.0 on pre-field snapshots. */
  savings_planned: number;
  /** F2 §13 revised: actual savings so far. Past = real cash flow,
   * current = growth since the 1st, future / missing live anchor = null
   * (fill hidden, envelope still shown). */
  savings_delta: number | null;
  /** Savings ACCOUNTS only (checking never counts). Past = month-end,
   * current = live, future = prior + scheduled savings_transfer. */
  savings_balance: number;
  /** Total liquid money = checking + savings accounts. Past = month-end,
   * current = live, future = null. Absent on pre-field snapshots. */
  liquid_balance?: number | null;
  /** Common-economy split (null/absent when the split is off or on older
   * snapshots). paid = this partner's spend in the split categories net
   * of reimbursements received; share = fair share; settlement = paid −
   * share (+ = the other partner owes this partner). */
  common_paid?: number | null;
  common_share?: number | null;
  common_settlement?: number | null;
  /** Previous month's settlement expected to arrive (+) / be paid (−)
   * this month. Already included in net, savings_planned and status. */
  common_settlement_in?: number | null;
  /** Future months: cautious end of the settlement / budget range (the
   * other partner also buys their usual common things). The plain
   * common_settlement / everyday_budget are the high end. */
  common_settlement_low?: number | null;
  /** Yearly pots (trips, pets, ...) for the snapshot's year. */
  yearly_pots?:
    | { name: string; annual: number; spent: number; remaining: number }[]
    | null;
  everyday_budget_low?: number | null;
  estimated_cc_bill: number | null;
  real_cc_bill: number | null;
  // F2-UI (L2 amendment 2026-08-03): past-month actual bills sum
  // (posted checking-account debits, excluding cc_payment + exclude-role
  // categories + transfers). Null for current/future months — UI gates
  // the planned-vs-actual row on this field.
  real_bills: number | null;
  cc_usage: number;
  /** Real posted CC spend keyed by category title — same filters/gate as
   * cc_usage (values sum to it). Past + current months; null when no real
   * CC activity or on snapshots written before the field existed. */
  cc_usage_by_category?: Record<string, number> | null;
  /** Schema 6 evidence; missing legacy history stays unknown. */
  cc_spend_history?: CCSpendHistory | null;
  budget_usage: number;
  net: number;
  status: BillsPartnerStatus;
  events: BillsEvent[];
}

export interface BillsSnapshot {
  schema_version: number;
  month: string; // YYYY-MM
  month_label: string;
  is_past: boolean;
  is_current: boolean;
  is_future: boolean;
  synced_at: string; // ISO 8601
  bills_count: number;
  buys_count: number;
  warnings: string[];
  partners: PartnerBills[];
  source_counts: BillsSourceCounts;
}

export interface BillsEventList {
  events: BillsEvent[];
  total: number;
}

export interface BillsEventsFilters {
  // Semantic identity key (US4, schema 5+). Supersedes the legacy label
  // param server-side.
  partner_id?: string;
  type?: BillsEventType;
  category?: string;
  from?: string; // YYYY-MM-DD
  to?: string; // YYYY-MM-DD
  order?: "asc" | "desc";
  limit?: number;
}
