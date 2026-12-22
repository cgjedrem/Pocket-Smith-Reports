"""Budget router — GET /api/budget/overview[?year=YYYY].

Pure local read: the synced calendar, yearly_pots.json and posted
transactions. Never syncs, never calls PocketSmith. No-store via the
allow-list in main.py.
"""

from __future__ import annotations

from datetime import date

from fastapi import APIRouter, HTTPException, Query

from budget_api.models.budget import BudgetOverview
from budget_api.services import budget_overview

router = APIRouter()


@router.get("/budget/overview", response_model=BudgetOverview)
def overview(year: int | None = Query(None, ge=2000, le=2100)) -> dict:
    today = date.today()
    try:
        return budget_overview.build_budget_overview(
            year if year is not None else budget_overview.default_year(today), today
        )
    except Exception:
        # No raw data, paths or exception text in the response.
        raise HTTPException(500, "internal error building the budget overview") from None
