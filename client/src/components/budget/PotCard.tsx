// One yearly pot as a card: what is left (the headline), a bar of spent
// + already-planned against the year's amount, and the figures behind
// it. Shared by the Bills pots panel and the Budget page so a pot looks
// the same wherever it shows. The fill wears the owner's colour; red is
// reserved for an overspent pot.

import { formatKr } from "@/components/bills/finance-data";
import { cn } from "@/lib/utils";
import type { PartnerSlot } from "@/types/api";

interface PotCardProps {
  name: string;
  annual: number;
  spent: number;
  /** Scheduled in the calendar but not yet spent; drawn as a lighter fill. */
  planned?: number;
  /** "common" | "personal" | "mixed": shown as a small tag. */
  kind?: string | null;
  slot?: PartnerSlot;
  /** Replaces "X left" context line, e.g. "left for 2031". */
  leftSuffix?: string;
  testId?: string;
}

const KIND_LABEL: Record<string, string> = {
  common: "Common",
  personal: "Personal",
  mixed: "Common + personal",
};

function fillClass(slot: PartnerSlot | undefined): string {
  if (slot === "a") return "bg-partner-a";
  if (slot === "b") return "bg-partner-b";
  return "bg-primary";
}

export function PotCard({ name, annual, spent, planned = 0, kind, slot, leftSuffix = "left", testId }: PotCardProps) {
  const remaining = annual - spent;
  const over = remaining < -0.5;
  const pct = (v: number) => (annual > 0 ? Math.max(0, Math.min(v / annual, 1)) * 100 : 0);
  const spentPct = pct(spent);
  // Planned beyond what is spent, capped at the room that is left.
  const plannedPct = over ? 0 : Math.min(pct(Math.max(planned - spent, 0)), 100 - spentPct);
  const usedPct = annual > 0 ? Math.round((spent / annual) * 100) : 0;
  const fill = over ? "bg-shortfall" : fillClass(slot);

  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-lg border bg-background p-3.5 shadow-xs" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold">{name}</span>
        {kind && KIND_LABEL[kind] ? (
          <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {KIND_LABEL[kind]}
          </span>
        ) : null}
      </div>
      <p className="flex items-baseline">
        <span className={cn("text-2xl font-bold leading-none tabular-nums", over ? "text-shortfall" : "")}>{formatKr(Math.abs(remaining))}</span>
        <span className={cn("text-xs whitespace-pre", over ? "font-semibold text-shortfall" : "text-muted-foreground")}>{" "}{over ? "over" : leftSuffix}</span>
      </p>
      <div
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-foreground/10"
        role="img"
        aria-label={`${name}: ${formatKr(spent)} spent of ${formatKr(annual)}`}
      >
        {spentPct > 0 ? <div className={cn("h-full", fill)} style={{ width: `${Math.max(spentPct, 2)}%` }} /> : null}
        {plannedPct > 0 ? <div className={cn("h-full opacity-35", fill)} style={{ width: `${Math.max(plannedPct, 2)}%` }} /> : null}
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
        <span>
          {formatKr(spent)} spent of {formatKr(annual)}
        </span>
        <span>{planned > 0.5 ? `${formatKr(planned)} planned` : `${usedPct}% used`}</span>
      </div>
    </div>
  );
}

/** Partner header for a group of pots: who, and the year in one line. */
export function PotGroupHeader({ label, slot, annual, spent, note }: { label: string; slot?: PartnerSlot; annual: number; spent: number; note?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div className="flex items-center gap-2">
        <span className={cn("inline-block size-2.5 rounded-full", fillClass(slot))} aria-hidden="true" />
        <span className="text-sm font-semibold">{label}</span>
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
      </div>
      <span className="text-xs tabular-nums text-muted-foreground">
        <span className="font-semibold text-foreground">{formatKr(annual - spent)}</span> left of {formatKr(annual)}
      </span>
    </div>
  );
}
