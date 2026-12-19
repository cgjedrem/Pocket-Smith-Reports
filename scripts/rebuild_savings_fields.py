"""Recompute the savings fields of every on-disk bills snapshot. No PS API calls.

A sync only rebuilds the months inside its window, so older snapshots keep
whatever savings numbers they were last written with. This script reruns the
savings chain from the raw files already on disk and patches ONLY these
per-partner fields into the existing snapshots:

    savings_balance, savings_delta, savings_transfer, liquid_balance

and re-derives `status` from the snapshot's own stored salary / bills / card
bill plus the new savings balance.

Everything else in a snapshot (CC history, economy history, events, ...) is
left exactly as the last sync wrote it.

Usage (dry run prints the before/after table and writes nothing):

    python scripts/rebuild_savings_fields.py [--data-dir DIR] [--write]
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

os.environ.setdefault("BILLS_CALC_LOG", "0")

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT / "src"))

from budget_api.services import bills_derivations, storage  # noqa: E402
from budget_api.services.bills_builder import (  # noqa: E402
    _current_month,
    build_bills_chain,
)

PATCHED_FIELDS = (
    "savings_balance",
    "savings_delta",
    "savings_transfer",
    "liquid_balance",
)


def _point_storage_at(data_dir: Path) -> None:
    """Redirect every storage path constant under PRIVATE_DATA_DIR."""
    old = storage.PRIVATE_DATA_DIR
    for name, value in vars(storage).items():
        if isinstance(value, Path) and (value == old or old in value.parents):
            setattr(storage, name, data_dir / value.relative_to(old))


def _fmt(value: object) -> str:
    return "-" if value is None else f"{value:,.0f}" if isinstance(value, (int, float)) else str(value)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--data-dir", type=Path, default=None)
    parser.add_argument("--write", action="store_true", help="patch the snapshots on disk")
    args = parser.parse_args()
    if args.data_dir is not None:
        _point_storage_at(args.data_dir.resolve())
    data_dir = storage.PRIVATE_DATA_DIR

    months = sorted(
        p.stem.removeprefix("bills_dashboard_")
        for p in data_dir.glob("bills_dashboard_????-??.json")
    )
    events_per_month: dict[str, list[dict]] = {}
    transactions_per_month: dict[str, list[dict]] = {}
    for month in months:
        events = storage.read_json(data_dir / f"events_{month}.json")
        txns = storage.read_json(storage.monthly_ps_raw_path(month))
        if isinstance(events, list) and isinstance(txns, list):
            events_per_month[month] = events
            transactions_per_month[month] = txns

    account_mappings = storage.read_json(storage.ACCOUNT_MAPPING_PATH) or {}
    category_roles = storage.read_json(storage.CATEGORY_ROLES_PATH) or {}
    category_catalog = (storage.read_json(storage.CATEGORY_CATALOG_PATH) or {}).get("categories", [])
    account_catalog = (storage.read_json(storage.ACCOUNT_CATALOG_PATH) or {}).get("accounts", [])

    warnings: list[str] = []
    rebuilt = build_bills_chain(
        months=sorted(events_per_month),
        events_per_month=events_per_month,
        transactions_per_month=transactions_per_month,
        account_mappings=account_mappings,
        category_roles=category_roles,
        category_catalog=category_catalog,
        account_catalog=account_catalog,
        warnings=warnings,
    )

    current = _current_month()
    patched = skipped = 0
    # A month can only be trusted when the walk from the live balance reached
    # it (past) or when it chains off a trusted month (current/future).
    trusted: dict[str, bool] = {}
    for month in months:
        snapshot = storage.read_json(storage.bills_dashboard_path(month))
        new = rebuilt.get(month)
        if not isinstance(snapshot, dict) or new is None:
            print(f"{month}: no raw data on disk - left as is")
            skipped += 1
            continue
        changed = False
        for partner in snapshot.get("partners", []):
            key = partner.get("partner_id") or partner.get("partner")
            fresh = next(
                (
                    p
                    for p in new["partners"]
                    if (p.get("partner_id") or p.get("partner")) == key
                ),
                None,
            )
            if fresh is None:
                continue
            fell_back = any(
                f"{fresh['partner']} {month}:" in w and "fallback" in w
                for w in new.get("warnings", [])
            )
            prior = f"{int(month[:4]) - 1}-12" if month.endswith("-01") else f"{month[:5]}{int(month[5:]) - 1:02d}"
            ok = not fell_back and (month <= current or trusted.get(f"{prior}|{key}", False))
            trusted[f"{month}|{key}"] = ok
            if not ok:
                print(f"{month} {fresh['partner']}: cannot be derived from disk - left as is")
                continue
            print(
                f"{month} {fresh['partner']:<12} savings {_fmt(partner.get('savings_balance')):>10}"
                f" -> {_fmt(fresh['savings_balance']):>10}   delta {_fmt(fresh['savings_delta']):>8}"
                f"   transfer {_fmt(fresh['savings_transfer']):>7}   liquid {_fmt(fresh['liquid_balance']):>10}"
            )
            for field in PATCHED_FIELDS:
                if partner.get(field, object()) != fresh[field]:
                    partner[field] = fresh[field]
                    changed = True
            # status from the STORED money fields + the new savings balance
            status = bills_derivations.compute_status(
                partner.get("salary", 0),
                partner.get("bills", 0),
                partner.get("estimated_cc_bill"),
                partner.get("real_cc_bill"),
                partner["savings_balance"],
            )
            if partner.get("status") != status:
                print(f"        status {partner.get('status')} -> {status}")
                partner["status"] = status
                changed = True
        if changed:
            patched += 1
            if args.write:
                storage.atomic_write_json(storage.bills_dashboard_path(month), snapshot)

    for warning in warnings:
        if "fallback" in warning or "skipped" in warning:
            print(f"WARN {warning}")
    verb = "patched" if args.write else "would patch (dry run, pass --write)"
    print(f"\n{verb}: {patched} snapshots, left as is: {skipped}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
