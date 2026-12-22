// Budget overview — one card per partner, all derived by the backend
// from the synced calendar, yearly_pots.json and posted transactions
// (GET /api/budget/overview). Every amount is the partner's own part.
//
// Reading order per partner: what goes to saving each month, where the
// year's income goes (one stacked bar), monthly budgets, yearly pots,
// then the plan against last year's spending.

import { ErrorAlert } from "@/components/ErrorAlert";
import { Button } from "@/components/ui/button";
import { formatKr, formatSignedKr, partnerDotClass } from "@/components/bills/finance-data";
import { useBudgetOverview } from "@/hooks/useBudgetOverview";
import { useAmountsHidden } from "@/lib/privacy-store";
import { cn } from "@/lib/utils";

import { PotCard, PotGroupHeader } from "./PotCard";
import type { BudgetOverviewResponse, BudgetPartner, BudgetRow } from "@/types/budget";

const GROUP_LABEL: Record<string, string> = {
  fixed: "Fixed",
  saving: "Investing",
  common: "Common",
  personal: "Personal",
};

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border bg-background p-3">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="text-xl font-bold tabular-nums">{value}</span>
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
    </div>
  );
}

interface Segment {
  key: string;
  label: string;
  amount: number;
  className: string;
}

function allocation(partner: BudgetPartner): Segment[] {
  const t = partner.totals;
  return [
    { key: "fixed", label: "Fixed bills", amount: t.fixed_year, className: "bg-chart-1" },
    { key: "saving", label: "Investing", amount: t.saving_year, className: "bg-chart-3" },
    { key: "common", label: "Common spending", amount: t.common_year, className: "bg-chart-2" },
    { key: "personal", label: "Personal spending", amount: t.personal_year, className: "bg-chart-5" },
    { key: "pots", label: "Yearly pots", amount: t.pots_year, className: "bg-chart-4" },
    { key: "extra", label: "Other saving", amount: t.extra_saving_year, className: "bg-chart-3/50" },
    { key: "free", label: "Not allocated", amount: Math.max(t.unallocated_year, 0), className: "bg-foreground/20" },
  ].filter((s) => s.amount > 0.5);
}

function AllocationBar({ partner }: { partner: BudgetPartner }) {
  const segments = allocation(partner);
  const income = partner.totals.income_year;
  const over = partner.totals.unallocated_year < -0.5;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-8 gap-0.5 overflow-hidden rounded-md" role="img" aria-label="Where the year's income goes; the table below has every value">
        {segments.map((s) => (
          <div key={s.key} className={cn("min-w-[3px]", s.className)} style={{ flex: `${s.amount} 0 0` }} title={`${s.label}: ${formatKr(s.amount)}`} />
        ))}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th className="py-1 font-medium">Goes to</th>
            <th className="py-1 text-right font-medium">Year ÷ 12</th>
            <th className="py-1 text-right font-medium">Year</th>
            <th className="py-1 text-right font-medium">Of income</th>
          </tr>
        </thead>
        <tbody>
          {segments.map((s) => (
            <tr key={s.key} className="border-t">
              <td className="py-1.5"><span className={cn("mr-2 inline-block size-3 rounded-sm align-[-1px]", s.className)} />{s.label}</td>
              <td className="py-1.5 text-right tabular-nums">{formatKr(s.amount / 12)}</td>
              <td className="py-1.5 text-right tabular-nums">{formatKr(s.amount)}</td>
              <td className="py-1.5 text-right tabular-nums">{income > 0 ? `${Math.round((s.amount / income) * 100)}%` : "–"}</td>
            </tr>
          ))}
          <tr className="border-t-2 font-semibold">
            <td className="py-1.5">Income</td>
            <td className="py-1.5 text-right tabular-nums">{formatKr(income / 12)}</td>
            <td className="py-1.5 text-right tabular-nums">{formatKr(income)}</td>
            <td />
          </tr>
        </tbody>
      </table>
      {over ? (
        <p className="text-sm font-medium text-shortfall" data-testid="budget-over">
          The plan spends {formatKr(-partner.totals.unallocated_year)} more than the year's income.
        </p>
      ) : null}
    </div>
  );
}

function MonthlyTable({ rows, lastYear }: { rows: BudgetRow[]; lastYear: number }) {
  const total = rows.reduce((sum, r) => sum + (r.typical_month ?? 0), 0);
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="py-1 font-medium">Category</th>
          <th className="py-1 font-medium">Kind</th>
          <th className="py-1 text-right font-medium">Per month</th>
          <th className="py-1 text-right font-medium">Year</th>
          <th className="py-1 text-right font-medium">{lastYear} actual</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-t">
            <td className="py-1.5">{r.title}</td>
            <td className="py-1.5 text-xs text-muted-foreground">{GROUP_LABEL[r.group] ?? r.group}</td>
            <td className="py-1.5 text-right tabular-nums">{formatKr(r.typical_month ?? 0)}</td>
            <td className="py-1.5 text-right tabular-nums">{formatKr(r.budget_year)}</td>
            <td className="py-1.5 text-right tabular-nums text-muted-foreground">{formatKr(r.last_year_actual)}</td>
          </tr>
        ))}
        <tr className="border-t-2 font-semibold">
          <td className="py-1.5">Total</td>
          <td />
          <td className="py-1.5 text-right tabular-nums">{formatKr(total)}</td>
          <td className="py-1.5 text-right tabular-nums">{formatKr(rows.reduce((s, r) => s + r.budget_year, 0))}</td>
          <td className="py-1.5 text-right tabular-nums text-muted-foreground">{formatKr(rows.reduce((s, r) => s + r.last_year_actual, 0))}</td>
        </tr>
      </tbody>
    </table>
  );
}

function YearlyList({ rows, year }: { rows: BudgetRow[]; year: number }) {
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => {
        const used = r.budget_year > 0 ? Math.min(r.spent_ytd / r.budget_year, 1) : 0;
        const over = r.spent_ytd > r.budget_year + 0.5;
        return (
          <li key={r.key} className="flex flex-col gap-1" data-testid="budget-occasional-row">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-sm font-medium">
                {r.title}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  {r.group === "pot" ? "Pot" : GROUP_LABEL[r.group] ?? r.group}
                  {r.kind ? ` · ${r.kind}` : ""}
                </span>
              </span>
              <span className="text-sm tabular-nums">
                {formatKr(r.spent_ytd)} of {formatKr(r.budget_year)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-foreground/10">
              <div className={cn("h-full rounded-full", over ? "bg-shortfall" : "bg-partner-b")} style={{ width: `${Math.max(used * 100, r.spent_ytd > 0 ? 2 : 0)}%` }} />
            </div>
            <span className="text-xs text-muted-foreground">
              {over ? `${formatKr(r.spent_ytd - r.budget_year)} over` : `${formatKr(r.budget_year - r.spent_ytd)} left for ${year}`}
              {r.group === "pot" && r.scheduled_year > 0.5 ? ` · ${formatKr(r.scheduled_year)} already in the calendar` : ""}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Comparison({ rows, lastYear, year }: { rows: BudgetRow[]; lastYear: number; year: number }) {
  const sorted = [...rows].sort((a, b) => (a.budget_year - a.last_year_actual) - (b.budget_year - b.last_year_actual));
  const max = Math.max(1, ...sorted.flatMap((r) => [r.budget_year, r.last_year_actual]));
  const totalLast = sorted.reduce((s, r) => s + r.last_year_actual, 0);
  const totalNow = sorted.reduce((s, r) => s + r.budget_year, 0);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span><span className="mr-1.5 inline-block size-3 rounded-sm bg-foreground/25 align-[-1px]" />{lastYear} actual</span>
        <span><span className="mr-1.5 inline-block size-3 rounded-sm bg-primary align-[-1px]" />{year} budget</span>
      </div>
      <ul className="flex flex-col gap-2">
        {sorted.map((r) => {
          const diff = r.budget_year - r.last_year_actual;
          const ratio = r.last_year_actual > 0 ? diff / r.last_year_actual : 0;
          const tone = ratio <= -0.4 ? "text-shortfall" : ratio <= -0.15 ? "text-savings-foreground" : "text-income";
          return (
            <li key={r.key} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-x-3 gap-y-0.5" data-testid="budget-compare-row">
              <span className="truncate text-sm" title={r.title}>{r.title}</span>
              <span className="flex flex-col gap-0.5">
                <span className="block h-2 rounded-r bg-foreground/25" style={{ width: `${Math.max((Math.max(r.last_year_actual, 0) / max) * 100, 0.5)}%` }} title={`${lastYear} actual: ${formatKr(r.last_year_actual)}`} />
                <span className="block h-2 rounded-r bg-primary" style={{ width: `${Math.max((r.budget_year / max) * 100, 0.5)}%` }} title={`${year} budget: ${formatKr(r.budget_year)}`} />
              </span>
              <span className="text-right text-xs tabular-nums">
                {formatKr(r.last_year_actual)} → {formatKr(r.budget_year)}{" "}
                <span className={cn("font-semibold", tone)}>{formatSignedKr(diff)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-sm font-semibold tabular-nums">
        Total {formatKr(totalLast)} → {formatKr(totalNow)} ({formatSignedKr(totalNow - totalLast)})
      </p>
    </div>
  );
}

function PartnerBudget({ partner, data }: { partner: BudgetPartner; data: BudgetOverviewResponse }) {
  const spend = (r: BudgetRow) => ["fixed", "saving", "common", "personal"].includes(r.group);
  const monthly = partner.rows.filter((r) => spend(r) && r.rhythm === "monthly");
  const pots = partner.rows.filter((r) => r.group === "pot");
  const occasional = partner.rows.filter((r) => spend(r) && r.rhythm === "yearly");
  const unbudgeted = partner.rows.filter((r) => r.group === "unbudgeted");
  // Only categories that have a budget: spending with no budget is not
  // a planned cut, so it is listed separately below, never in the bars.
  const compare = partner.rows.filter((r) => ["common", "personal", "pot"].includes(r.group));
  const unbudgetedTotal = unbudgeted.reduce((sum, r) => sum + r.last_year_actual, 0);
  const investing = partner.rows.filter((r) => r.group === "saving").reduce((s, r) => s + (r.typical_month ?? r.budget_year / 12), 0);
  const transfer = partner.savings_transfer;
  const gap = transfer.needed_month != null ? transfer.needed_month - transfer.typical_month : 0;

  return (
    <section aria-label={`${partner.label} budget`} className="flex min-w-0 flex-col gap-5 rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn("inline-block size-2.5 rounded-full", partnerDotClass(partner.partner_slot))} aria-hidden="true" />
        <h2 className="text-lg font-semibold">{partner.label}</h2>
        {partner.share_percent != null ? (
          <span className="text-xs text-muted-foreground">pays {partner.share_percent}% of common costs</span>
        ) : null}
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
        <Tile label="To investments / month" value={formatKr(investing)} />
        <Tile
          label="To savings account / month"
          value={formatKr(transfer.typical_month)}
          note={
            transfer.needed_month == null
              ? transfer.months ? `Scheduled in ${transfer.months} months` : "Nothing scheduled"
              : Math.abs(gap) < 1
                ? "Covers the yearly pots"
                : gap > 0
                  ? `Pots need ${formatKr(transfer.needed_month)}: ${formatKr(gap)} short`
                  : `Pots need ${formatKr(transfer.needed_month)}; the rest is saving`
          }
        />
        <Tile label="Yearly pots" value={formatKr(partner.totals.pots_year)} note={`Set aside for ${data.year}, spent when it happens`} />
        <Tile
          label="Not allocated / month"
          value={formatKr(partner.totals.unallocated_year / 12)}
          note={
            partner.totals.unallocated_year < 0
              ? "The plan is over income"
              : unbudgetedTotal > 0.5
                ? `Before ${formatKr(unbudgetedTotal / 12)} a month that had no budget in ${data.last_year}`
                : "Income with no budget against it"
          }
        />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">Where the year's income goes</h3>
        <AllocationBar partner={partner} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="font-semibold">Monthly budgets</h3>
          {monthly.length ? <div className="overflow-x-auto"><MonthlyTable rows={monthly} lastYear={data.last_year} /></div> : <p className="text-sm text-muted-foreground">Nothing scheduled monthly.</p>}
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <h3 className="font-semibold">Yearly pots</h3>
          {pots.length ? (
            <>
              <PotGroupHeader
                label={`${pots.length} ${pots.length === 1 ? "pot" : "pots"}`}
                slot={partner.partner_slot}
                annual={pots.reduce((sum, r) => sum + r.budget_year, 0)}
                spent={pots.reduce((sum, r) => sum + r.spent_ytd, 0)}
                note="lighter fill = already in the calendar"
              />
              <div className="grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-3">
                {pots.map((r) => (
                  <PotCard
                    key={r.key}
                    name={r.title}
                    annual={r.budget_year}
                    spent={r.spent_ytd}
                    planned={r.scheduled_year}
                    kind={r.kind}
                    slot={partner.partner_slot}
                    leftSuffix={`left for ${data.year}`}
                    testId="budget-yearly-row"
                  />
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No yearly pots.</p>
          )}
          {occasional.length ? (
            <>
              <h3 className="mt-3 font-semibold">Occasional costs</h3>
              <YearlyList rows={occasional} year={data.year} />
            </>
          ) : null}
        </div>
      </div>

      {compare.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">Budgeted categories against {data.last_year}</h3>
          <Comparison rows={compare} lastYear={data.last_year} year={data.year} />
        </div>
      ) : null}

      {unbudgeted.length ? (
        <div className="flex flex-col gap-1" data-testid="budget-unbudgeted">
          <h3 className="font-semibold">Spent in {data.last_year} with no budget for {data.year}: {formatKr(unbudgetedTotal)}</h3>
          <p className="text-xs text-muted-foreground">
            Not in the calendar and not in a pot, so the plan above does not count it:{" "}
            {unbudgeted.map((r) => `${r.title} ${formatKr(r.last_year_actual)}`).join(" · ")}
          </p>
        </div>
      ) : null}
    </section>
  );
}

export function BudgetOverview() {
  useAmountsHidden();
  const { data, loading, error, retry } = useBudgetOverview();

  if (loading && !data) {
    return <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">Loading budget…</div>;
  }
  if (error || !data) {
    return (
      <div className="flex flex-col gap-2">
        <ErrorAlert message={error ?? "Could not load the budget overview."} />
        <div><Button variant="outline" onClick={() => void retry()} aria-label="Retry budget">Retry</Button></div>
      </div>
    );
  }
  const partners = [...data.partners].sort((a, b) => (a.partner_slot || "z").localeCompare(b.partner_slot || "z"));
  return (
    <section aria-label="Budget overview" className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">Budget {data.year}</h2>
        <p className="text-sm text-muted-foreground">
          Built from the PocketSmith calendar ({data.months_with_events} of 12 months synced), the yearly pots and what was
          actually spent in {data.last_year}. Each person sees their own part{data.has_split ? "; common costs are counted at their share" : ""}.
          Change the calendar and sync to change the plan.
        </p>
        <p className="text-sm text-muted-foreground" data-testid="budget-caveat">
          Only what is in the calendar or a pot counts. A common purchase nobody has scheduled is missing from both
          partners' plans, and a pot belongs to one person: the other's share of those categories is not budgeted here.
        </p>
      </div>
      {partners.length ? partners.map((p) => <PartnerBudget key={p.partner_id} partner={p} data={data} />) : (
        <p className="text-sm text-muted-foreground">No partners are set up yet.</p>
      )}
    </section>
  );
}
