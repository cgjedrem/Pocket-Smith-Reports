"""Budget overview — derived from calendar events, pots and posted rows.

All amounts synthetic. Partner A pays 60% of the common split, B 40%.
"""

from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import pytest

from budget_api.services import budget_overview, storage

YEAR = 2031
TODAY = date(2031, 3, 10)

SALARY, RENT, FOOD, CLOTHES, FUND, SAVINGS_A, TRIPS, GAMES, TRANSFERS, CARD_PAYMENT = (
    100, 200, 300, 400, 500, 600, 700, 800, 900, 901,
)
A_CHECK, A_CARD, B_CHECK, B_CARD = 11, 12, 21, 22


def _event(category: int, title: str, account: int, amount: float, month: str) -> dict:
    return {
        "id": f"{category}-{account}-{month}",
        "date": f"{month}-15",
        "amount": amount,
        "category": {"id": category, "title": title, "is_transfer": False},
        "transaction_account": {"id": account},
    }


def _txn(category: int, title: str, account: int, amount: float, day: str) -> dict:
    return {
        "date": day,
        "amount": amount,
        "category": {"id": category, "title": title, "is_transfer": False},
        "transaction_account": {"id": account},
    }


@pytest.fixture
def world(tmp_private_dir: Path) -> Path:
    def write(name: str, value) -> None:
        (tmp_private_dir / name).write_text(json.dumps(value), encoding="utf-8")

    write(
        "account_mappings.json",
        {
            "schema_version": 1,
            "partners": {
                "partner_a": {"label": "Partner A", "savings_category_id": SAVINGS_A},
                "partner_b": {"label": "Partner B", "savings_category_id": 601},
            },
            "accounts": {
                str(A_CHECK): {"partner_id": "partner_a", "type": "checking", "excluded": False},
                str(A_CARD): {"partner_id": "partner_a", "type": "cc", "excluded": False},
                str(B_CHECK): {"partner_id": "partner_b", "type": "checking", "excluded": False},
                str(B_CARD): {"partner_id": "partner_b", "type": "cc", "excluded": False},
            },
        },
    )
    write(
        "category_roles.json",
        {
            str(SALARY): "income",
            str(CLOTHES): "personal_spend",
            str(FUND): "investment",
            str(SAVINGS_A): "savings",
        },
    )
    write(
        "category_catalog.json",
        {
            "categories": [
                {"id": FOOD, "title": "Food", "children": []},
                {
                    "id": TRANSFERS,
                    "title": "Transfers",
                    "is_transfer": True,
                    "children": [{"id": CARD_PAYMENT, "title": "Card payment", "children": []}],
                },
            ]
        },
    )
    write(
        "split_config.json",
        {
            "enabled": True,
            "shares": {"partner_a": 60, "partner_b": 40},
            "categories": [str(FOOD)],
            "sections": ["common"],
        },
    )
    write(
        "yearly_pots.json",
        {
            "year": YEAR,
            "pots": [
                {"name": "Travel", "partner_id": "partner_a", "annual": 33000, "category_ids": [TRIPS]}
            ],
        },
    )
    for m in range(1, 13):
        month = f"{YEAR}-{m:02d}"
        events = [
            _event(SALARY, "Salary", A_CHECK, 30000, month),
            _event(RENT, "Rent", A_CHECK, -10000, month),
            _event(FOOD, "Food", A_CARD, -3000, month),
            _event(FOOD, "Food", B_CARD, -1000, month),
            _event(CLOTHES, "Clothes", A_CARD, -1000, month),
            _event(FUND, "Index fund", A_CHECK, -2000, month),
        ]
        if m >= 2:
            events.append(_event(SAVINGS_A, "To savings", A_CHECK, -2000, month))
        if m == 6:
            events.append(_event(TRIPS, "Trips", A_CARD, -500, month))
        write(f"events_{month}.json", events)
    write(
        "2030-03_ps_raw.json",
        [
            _txn(FOOD, "Food", A_CARD, -40000, "2030-03-04"),
            _txn(CLOTHES, "Clothes", A_CARD, -30000, "2030-03-05"),
            _txn(TRIPS, "Trips", A_CARD, -70000, "2030-03-06"),
            _txn(GAMES, "Games", A_CARD, -4000, "2030-03-07"),
            _txn(CARD_PAYMENT, "Card payment", A_CARD, -9999, "2030-03-08"),
        ],
    )
    write("2030-05_ps_raw.json", [_txn(FOOD, "Food", B_CARD, -8000, "2030-05-02")])
    write("2031-02_ps_raw.json", [_txn(TRIPS, "Trips", A_CARD, -6600, "2031-02-11")])
    return tmp_private_dir


def _partner(overview: dict, partner_id: str) -> dict:
    return next(p for p in overview["partners"] if p["partner_id"] == partner_id)


def _row(partner: dict, title: str) -> dict:
    return next(r for r in partner["rows"] if r["title"] == title)


def test_year_totals_are_the_partners_own_part(world):
    a = _partner(budget_overview.build_budget_overview(YEAR, TODAY), "partner_a")
    assert a["share_percent"] == 60
    assert a["totals"] == {
        "income_year": 360000.0,
        "fixed_year": 120000.0,
        "saving_year": 24000.0,
        # Household schedules 48,000 of food; A's 60%.
        "common_year": 28800.0,
        "personal_year": 12000.0,
        "pots_year": 33000.0,
        # 22,000 goes to savings but the pot needs 33,000: nothing extra.
        "extra_saving_year": 0.0,
        "unallocated_year": 142200.0,
    }


def test_common_rows_count_what_both_partners_schedule(world):
    overview = budget_overview.build_budget_overview(YEAR, TODAY)
    food_a = _row(_partner(overview, "partner_a"), "Food")
    food_b = _row(_partner(overview, "partner_b"), "Food")
    assert (food_a["group"], food_a["rhythm"], food_a["typical_month"]) == ("common", "monthly", 2400.0)
    assert food_a["last_year_actual"] == 28800.0  # 60% of 48,000 paid by both
    assert (food_b["typical_month"], food_b["budget_year"], food_b["last_year_actual"]) == (
        1600.0,
        19200.0,
        19200.0,
    )


def test_groups_follow_account_role_and_split(world):
    a = _partner(budget_overview.build_budget_overview(YEAR, TODAY), "partner_a")
    groups = {r["title"]: r["group"] for r in a["rows"]}
    assert groups == {
        "Salary": "income",
        "Rent": "fixed",
        "Food": "common",
        "Clothes": "personal",
        "Index fund": "saving",
        "Travel": "pot",
        "Games": "unbudgeted",
    }


def test_pot_replaces_its_categories_and_tracks_spending(world):
    a = _partner(budget_overview.build_budget_overview(YEAR, TODAY), "partner_a")
    travel = _row(a, "Travel")
    assert travel["kind"] == "personal"
    assert travel["budget_year"] == 33000.0
    assert travel["scheduled_year"] == 500.0  # the one June event
    assert travel["last_year_actual"] == 70000.0
    assert travel["spent_ytd"] == 6600.0
    assert not any(r["title"] == "Trips" for r in a["rows"])


def test_savings_transfer_against_what_the_pots_need(world):
    a = _partner(budget_overview.build_budget_overview(YEAR, TODAY), "partner_a")
    assert a["savings_transfer"] == {
        "scheduled_year": 22000.0,
        "months": 11,
        "typical_month": 2000.0,
        "needed_month": 3000.0,
    }
    b = _partner(budget_overview.build_budget_overview(YEAR, TODAY), "partner_b")
    assert b["savings_transfer"]["needed_month"] is None


def test_unbudgeted_lists_last_years_card_spend_but_never_transfers(world):
    a = _partner(budget_overview.build_budget_overview(YEAR, TODAY), "partner_a")
    unbudgeted = [(r["title"], r["last_year_actual"]) for r in a["rows"] if r["group"] == "unbudgeted"]
    assert unbudgeted == [("Games", 4000.0)]


def test_savings_beyond_the_pots_is_extra_saving(world):
    (world / "yearly_pots.json").write_text(
        json.dumps(
            {"year": YEAR, "pots": [{"name": "Travel", "partner_id": "partner_a", "annual": 10000, "category_ids": [TRIPS]}]}
        ),
        encoding="utf-8",
    )
    a = _partner(budget_overview.build_budget_overview(YEAR, TODAY), "partner_a")
    assert a["totals"]["pots_year"] == 10000.0
    assert a["totals"]["extra_saving_year"] == 12000.0


def test_empty_data_dir_builds_an_empty_overview(tmp_private_dir):
    overview = budget_overview.build_budget_overview(YEAR, TODAY)
    assert overview["partners"] == []
    assert overview["months_with_events"] == 0
    assert overview["has_split"] is False


def test_default_year_prefers_a_current_or_future_pots_year(world):
    assert budget_overview.default_year(date(2030, 12, 20)) == YEAR
    assert budget_overview.default_year(date(2033, 1, 5)) == 2033
    (world / "yearly_pots.json").unlink()
    assert budget_overview.default_year(date(2030, 12, 20)) == 2030


def test_endpoint_returns_the_overview_uncached(world, client):
    response = client.get(f"/api/budget/overview?year={YEAR}")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body["year"] == YEAR and body["last_year"] == YEAR - 1
    assert [p["partner_slot"] for p in body["partners"]] == ["a", "b"]


def test_endpoint_rejects_a_bad_year(client):
    assert client.get("/api/budget/overview?year=12").status_code == 400
