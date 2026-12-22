// Yearly pots panel — top of the Bills page. Reads the pots from the
// first loaded month that carries them (pots exist only on snapshots in
// the pots' year, so in December the next January supplies them) and
// shows, per partner, how much of each pot is spent. Hidden when no
// loaded month has pots.

import { useMemo } from "react";

import { useBillsSourceSubscription } from "@/hooks/useBillsSourceSubscription";
import { getMonths } from "@/lib/bills-source";
import { PotCard, PotGroupHeader } from "@/components/budget/PotCard";

import { byDisplayOrder } from "./finance-data";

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
    <section aria-label="Yearly pots" className="flex flex-col gap-4 rounded-lg border bg-card p-4" data-testid="yearly-pots-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Yearly pots {year}</h2>
        <span className="text-xs text-muted-foreground">Your own part of each pot · as of {source.label}</span>
      </div>
      {partners.map((p) => {
        const pots = p.yearlyPots ?? [];
        return (
          <div key={p.partner.partner_id || p.partner.label} className="flex flex-col gap-2">
            <PotGroupHeader
              label={p.partner.label}
              slot={p.partner.partner_slot}
              annual={pots.reduce((sum, pot) => sum + pot.annual, 0)}
              spent={pots.reduce((sum, pot) => sum + pot.spent, 0)}
            />
            <div className="grid grid-cols-[repeat(auto-fill,minmax(10.75rem,1fr))] gap-3">
              {pots.map((pot) => (
                <PotCard key={pot.name} name={pot.name} annual={pot.annual} spent={pot.spent} slot={p.partner.partner_slot} testId="yearly-pot" />
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
