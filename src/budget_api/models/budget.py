"""Budget overview response contract (GET /api/budget/overview)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class BudgetRow(BaseModel):
    """One budget line; every amount is the partner's own part."""

    key: str
    title: str
    group: Literal["income", "fixed", "saving", "common", "personal", "pot", "unbudgeted"]
    # Pots and unbudgeted rows only: whether the categories are in the common split.
    kind: Literal["common", "personal", "mixed"] | None = None
    rhythm: Literal["monthly", "yearly"]
    months_scheduled: int
    typical_month: float | None
    budget_year: float
    scheduled_year: float
    last_year_actual: float
    spent_ytd: float


class BudgetTotals(BaseModel):
    income_year: float
    fixed_year: float
    saving_year: float
    common_year: float
    personal_year: float
    pots_year: float
    extra_saving_year: float
    unallocated_year: float


class SavingsTransfer(BaseModel):
    """Scheduled transfers to the savings account, against what the pots need."""

    scheduled_year: float
    months: int
    typical_month: float
    needed_month: float | None


class BudgetPartner(BaseModel):
    partner_id: str
    partner_slot: Literal["a", "b", ""]
    label: str
    share_percent: float | None
    totals: BudgetTotals
    savings_transfer: SavingsTransfer
    rows: list[BudgetRow]


class BudgetOverview(BaseModel):
    year: int
    last_year: int
    as_of: str
    months_with_events: int
    has_split: bool
    partners: list[BudgetPartner]
