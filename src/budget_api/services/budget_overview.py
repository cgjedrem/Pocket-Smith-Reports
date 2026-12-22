"""Budget overview for one calendar year, derived from local files only.

Nothing here is a hand-kept budget: the yearly plan is what the synced
PocketSmith calendar schedules (events_YYYY-MM.json), the yearly pots
come from yearly_pots.json, and "last year" / "spent so far" come from
the posted transactions (YYYY-MM_ps_raw.json). No PocketSmith calls.

Every amount is the partner's OWN part: a category in the common split
costs a partner their share of what the household schedules or pays;
any other category costs what the partner schedules or pays.
"""

from __future__ import annotations

import json
from datetime import date
from statistics import median
from typing import Any

from budget_api.services import storage
from budget_api.services.bills_builder import (
    _partner_slot_map,
    _pot_cost_for_month,
    load_bills_split,
    load_yearly_pots,
)
from budget_api.services.bills_classifier import (
    classify_event,
    resolve_event_account_id,
)

# A category scheduled in at least this many months of the year is a
# monthly budget; fewer makes it a yearly (occasional) one.
_MONTHLY_MIN_MONTHS = 9


def _read(path, default):
    try:
        value = storage.read_json(path) if path.exists() else None
    except (json.JSONDecodeError, OSError):
        return default
    return value if value is not None else default


def _months(year: int) -> list[str]:
    return [f"{year}-{m:02d}" for m in range(1, 13)]


def default_year(today: date) -> int:
    """The pots' year when it is this year or later, else this year."""
    pots = load_yearly_pots()
    if pots and pots["year"] >= today.year:
        return pots["year"]
    return today.year


def _posted(month: str) -> list[dict]:
    rows = _read(storage.monthly_ps_raw_path(month), [])
    return rows if isinstance(rows, list) else []


def _own_cost(
    partner_id: str,
    category_ids: set[int],
    posted_by_month: dict[str, list[dict]],
    account_mappings: dict[str, Any],
    split: dict[str, Any] | None,
) -> float:
    pseudo_pot = {"partner_id": partner_id, "category_ids": category_ids}
    return sum(
        _pot_cost_for_month(pseudo_pot, rows, month, account_mappings, split)
        for month, rows in posted_by_month.items()
    )


def build_budget_overview(year: int, today: date) -> dict[str, Any]:
    account_mappings = _read(storage.ACCOUNT_MAPPING_PATH, {})
    if not isinstance(account_mappings, dict):
        account_mappings = {}
    account_mappings.setdefault("accounts", {})
    account_mappings.setdefault("partners", {})
    category_roles = _read(storage.CATEGORY_ROLES_PATH, {})
    account_catalog_raw = _read(storage.ACCOUNT_CATALOG_PATH, {})
    account_catalog = (
        account_catalog_raw.get("accounts", []) if isinstance(account_catalog_raw, dict) else []
    )
    category_catalog_raw = _read(storage.CATEGORY_CATALOG_PATH, {})
    category_catalog = (
        category_catalog_raw.get("categories", []) if isinstance(category_catalog_raw, dict) else []
    )
    split = load_bills_split(category_catalog)
    split_ids: set[int] = split["category_ids"] if split else set()
    pots_config = load_yearly_pots()
    pots = pots_config["pots"] if pots_config and pots_config["year"] == year else []

    # Transfer categories (and everything under them) are never spending.
    transfer_ids: set[int] = set()

    def _walk(nodes: list[dict], inside: bool) -> None:
        for node in nodes or []:
            hit = inside or bool(node.get("is_transfer"))
            if hit and node.get("id") is not None:
                transfer_ids.add(int(node["id"]))
            _walk(node.get("children") or [], hit)

    _walk(category_catalog, False)

    partners = account_mappings["partners"]
    slot_map = _partner_slot_map(account_mappings) if partners else {}

    # -- The calendar: scheduled amount per partner, category and month. ----
    # scheduled[partner][category_id] = {"title", "bucket", "role", "months": [12 floats]}
    scheduled: dict[str, dict[int, dict[str, Any]]] = {p: {} for p in partners}
    months_with_events = 0
    for index, month in enumerate(_months(year)):
        events = _read(storage.PRIVATE_DATA_DIR / f"events_{month}.json", None)
        if not isinstance(events, list):
            continue
        months_with_events += 1
        for event in events:
            account_id = resolve_event_account_id(event, account_catalog)
            partner_id = account_mappings["accounts"].get(account_id, {}).get("partner_id")
            if partner_id not in scheduled:
                continue
            bucket = classify_event(
                event,
                account_mappings,
                category_roles,
                account_catalog,
                partners[partner_id].get("savings_category_id"),
            )
            if bucket == "excluded":
                continue
            category = event.get("category") or {}
            category_id = int(category["id"])
            entry = scheduled[partner_id].setdefault(
                category_id,
                {
                    "title": str(category.get("title") or category_id),
                    "bucket": bucket,
                    "role": category_roles.get(str(category_id), "spend"),
                    "months": [0.0] * 12,
                    "by_bucket": {},
                },
            )
            amount = float(event.get("amount", 0))
            # Income counts up; everything else is money going out.
            entry["months"][index] += amount if bucket == "salary" else -amount
            entry["by_bucket"][bucket] = entry["by_bucket"].get(bucket, 0.0) + abs(amount)

    # -- Posted transactions for last year and this year so far. ------------
    last_year_posted = {m: _posted(m) for m in _months(year - 1)}
    current = f"{today.year}-{today.month:02d}"
    ytd_posted = {m: _posted(m) for m in _months(year) if m <= current}

    def actuals(partner_id: str, category_ids: set[int]) -> tuple[float, float]:
        return (
            _own_cost(partner_id, category_ids, last_year_posted, account_mappings, split),
            _own_cost(partner_id, category_ids, ytd_posted, account_mappings, split),
        )

    result_partners: list[dict[str, Any]] = []
    for partner_id, info in partners.items():
        share = (split["shares"].get(partner_id, 100.0) / 100.0) if split else 1.0
        own_pots = [p for p in pots if p["partner_id"] == partner_id]
        pot_category_ids: set[int] = set().union(*(p["category_ids"] for p in own_pots)) if own_pots else set()
        own = scheduled[partner_id]

        def own_part_months(category_id: int) -> list[float]:
            """This partner's part of one category, month by month."""
            if category_id in split_ids:
                household = [0.0] * 12
                for other in scheduled.values():
                    if category_id in other and other[category_id]["bucket"] in ("bill", "buy"):
                        household = [a + b for a, b in zip(household, other[category_id]["months"])]
                return [v * share for v in household]
            return list(own.get(category_id, {}).get("months", [0.0] * 12))

        rows: list[dict[str, Any]] = []

        def add_row(key, title, group, months, category_ids, *, budget_year=None, kind=None):
            nonzero = [v for v in months if abs(v) >= 0.005]
            monthly = len(nonzero) >= _MONTHLY_MIN_MONTHS
            total = sum(months)
            last_actual, spent = actuals(partner_id, category_ids)
            sign = -1.0 if group == "income" else 1.0
            rows.append(
                {
                    "key": key,
                    "title": title,
                    "group": group,
                    "kind": kind,
                    "rhythm": "monthly" if monthly and group != "pot" else "yearly",
                    "months_scheduled": len(nonzero),
                    "typical_month": round(median(nonzero), 2) if monthly and group != "pot" else None,
                    "budget_year": round(total if budget_year is None else budget_year, 2),
                    "scheduled_year": round(total, 2),
                    "last_year_actual": round(sign * last_actual, 2),
                    "spent_ytd": round(sign * spent, 2),
                }
            )

        # Categories this partner has a part in: their own schedule plus
        # any common category the other partner schedules.
        category_ids = set(own)
        if split:
            for other in scheduled.values():
                category_ids |= {c for c in other if c in split_ids and other[c]["bucket"] in ("bill", "buy")}

        titles = {c: e["title"] for other in scheduled.values() for c, e in other.items()}
        savings_months = [0.0] * 12
        for category_id in sorted(category_ids, key=lambda c: titles[c]):
            entry = own.get(category_id)
            bucket = entry["bucket"] if entry else "buy"
            if bucket == "savings":
                savings_months = [a + b for a, b in zip(savings_months, entry["months"])]
                continue
            if category_id in pot_category_ids:
                continue  # folded into the pot row below
            if bucket == "salary":
                group = "income"
            elif category_id in split_ids:
                group = "common"
            elif entry["role"] == "investment":
                group = "saving"
            elif entry["by_bucket"].get("bill", 0.0) > entry["by_bucket"].get("buy", 0.0):
                group = "fixed"  # mostly paid from the checking account
            else:
                group = "personal"
            add_row(
                f"category:{category_id}",
                titles[category_id],
                group,
                own_part_months(category_id),
                {category_id},
            )

        for pot in own_pots:
            pot_months = [0.0] * 12
            for category_id in pot["category_ids"]:
                pot_months = [a + b for a, b in zip(pot_months, own_part_months(category_id))]
            in_split = [c in split_ids for c in pot["category_ids"]]
            kind = "common" if all(in_split) else "personal" if not any(in_split) else "mixed"
            add_row(
                f"pot:{pot['name']}",
                pot["name"],
                "pot",
                pot_months,
                set(pot["category_ids"]),
                budget_year=pot["annual"],
                kind=kind,
            )

        # Card spending last year in categories with no budget this year.
        budgeted = category_ids | pot_category_ids
        unbudgeted: dict[int, str] = {}
        for month_rows in last_year_posted.values():
            for txn in month_rows:
                category = txn.get("category") or {}
                category_id = category.get("id")
                if (
                    category_id is None
                    or category_id in budgeted
                    or category_id in transfer_ids
                    or category.get("is_transfer")
                    or category_roles.get(str(category_id), "spend") not in ("spend", "personal_spend")
                ):
                    continue
                account = account_mappings["accounts"].get(
                    str((txn.get("transaction_account") or {}).get("id", "")), {}
                )
                if account.get("excluded", True) or account.get("type") != "cc":
                    continue
                if category_id in split_ids or account.get("partner_id") == partner_id:
                    unbudgeted[int(category_id)] = str(category.get("title") or category_id)
        for category_id, title in sorted(unbudgeted.items(), key=lambda kv: kv[1]):
            last_actual, spent = actuals(partner_id, {category_id})
            if last_actual < 0.5:
                continue
            rows.append(
                {
                    "key": f"category:{category_id}",
                    "title": title,
                    "group": "unbudgeted",
                    "kind": "common" if category_id in split_ids else "personal",
                    "rhythm": "yearly",
                    "months_scheduled": 0,
                    "typical_month": None,
                    "budget_year": 0.0,
                    "scheduled_year": 0.0,
                    "last_year_actual": round(last_actual, 2),
                    "spent_ytd": round(spent, 2),
                }
            )

        def group_total(group: str) -> float:
            return sum(r["budget_year"] for r in rows if r["group"] == group)

        pots_year = group_total("pot")
        savings_year = sum(savings_months)
        savings_nonzero = [v for v in savings_months if abs(v) >= 0.005]
        extra_saving = max(savings_year - pots_year, 0.0)
        totals = {
            "income_year": round(group_total("income"), 2),
            "fixed_year": round(group_total("fixed"), 2),
            "saving_year": round(group_total("saving"), 2),
            "common_year": round(group_total("common"), 2),
            "personal_year": round(group_total("personal"), 2),
            "pots_year": round(pots_year, 2),
            "extra_saving_year": round(extra_saving, 2),
        }
        totals["unallocated_year"] = round(
            totals["income_year"]
            - totals["fixed_year"]
            - totals["saving_year"]
            - totals["common_year"]
            - totals["personal_year"]
            - totals["pots_year"]
            - totals["extra_saving_year"],
            2,
        )
        result_partners.append(
            {
                "partner_id": partner_id,
                "partner_slot": slot_map.get(partner_id, ""),
                "label": str(info.get("label") or partner_id),
                "share_percent": split["shares"].get(partner_id) if split else None,
                "totals": totals,
                "savings_transfer": {
                    "scheduled_year": round(savings_year, 2),
                    "months": len(savings_nonzero),
                    "typical_month": round(median(savings_nonzero), 2) if savings_nonzero else 0.0,
                    "needed_month": (
                        round(pots_year / len(savings_nonzero), 2)
                        if own_pots and savings_nonzero
                        else None
                    ),
                },
                "rows": rows,
            }
        )

    return {
        "year": year,
        "last_year": year - 1,
        "as_of": today.isoformat(),
        "months_with_events": months_with_events,
        "has_split": split is not None,
        "partners": result_partners,
    }
