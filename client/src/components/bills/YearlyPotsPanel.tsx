// Yearly pots panel — top of the Bills page. Reads the pots from the
// first loaded month that carries them (pots exist only on snapshots in
// the pots' year, so in December the next January supplies them) and
// shows, per partner, how much of each pot is spent. Hidden when no
// loaded month has pots.

import { useMemo } from "react";

import { useBillsSourceSubscription } from "@/hooks/useBillsSourceSubscription";
import { getMonths } from "@/lib/bills-source";
import { cn } from "@/lib/utils";

import { byDisplayOrder, formatKr, partnerDotClass } from "./finance-data";

export function YearlyPotsPanel() {
  const version = useBillsSourceSubscription();
  const months = useMemo(() => getMonths(), [version]);
  // Latest non-future month in the pots' year has the freshest "spent";
  // before the year starts, its first month (nothing spent yet).
  const withPots = months.filter((m) => m.partners.some((p) => (p.yearlyPots ?? []).length > 0));
  if (withPots.length === 0) return null;
  const year = withPots[0].year;
  const sameYear = withPots.filter((m) => m.year === year);
  const now = new Date();
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const source = [...sameYear].reverse().find((m) => m.key <= currentKey) ?? sameYear[0];
  const partners = byDisplayOrder(source.partners.filter((p) => (p.yearlyPots ?? []).length > 0));

  return (
    <section aria-label="Yearly pots" className="flex flex-col gap-3 rounded-lg border bg-card p-4" data-testid="yearly-pots-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Yearly pots {year}</h2>
        <span className="text-xs text-muted-foreground">Spent so far of each pot · as of {source.label}</span>
      </div>
      {partners.map((p) => (
        <div key={p.partner.partner_id || p.partner.label} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <span className={cn("inline-block size-2.5 rounded-full", partnerDotClass(p.partner.partner_slot))} aria-hidden="true" />
            <span className="text-sm font-semibold">{p.partner.label}</span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(13rem,1fr))] gap-3">
            {(p.yearlyPots ?? []).map((pot) => {
              const over = pot.remaining < -0.5;
              const used = pot.annual > 0 ? Math.min(pot.spent / pot.annual, 1) : 0;
              return (
                <div key={pot.name} className="flex flex-col gap-1 rounded-md border bg-background p-3" data-testid="yearly-pot">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-medium">{pot.name}</span>
                    <span className={cn("text-sm font-bold tabular-nums", over ? "text-shortfall" : "")}>
                      {over ? `${formatKr(-pot.remaining)} over` : `${formatKr(pot.remaining)} left`}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-foreground/10">
                    <div className={cn("h-full rounded-full", over ? "bg-shortfall" : "bg-partner-b")} style={{ width: `${Math.max(used * 100, pot.spent > 0 ? 2 : 0)}%` }} />
                  </div>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {formatKr(pot.spent)} spent of {formatKr(pot.annual)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
