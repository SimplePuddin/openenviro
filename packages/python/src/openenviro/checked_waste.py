"""Checked waste boundary v2; original SDK functions and archives remain intact.

Finite binary64 output is required; positive physical flows must not become zero.
This is a conservative guard on historical operation order, not arbitrary precision.
"""
from ._validation import nonnegative
from .annual_waste import WasteSchedule, project_landfill_schedule
from .errors import ValidationError
from .waste import daily_waste

CHECKED_WASTE_VERSION = 2


class WasteNumericRangeError(ValidationError):
    """A physically positive result was lost or a result exceeded binary64."""

    def __init__(self, field: str):
        self.field = field
        super().__init__(f"Waste calculation outside supported numerical range: {field}")


def _checked(value: float, positive: bool, field: str) -> float:
    try:
        result = nonnegative(value, field)
    except ValidationError as exc:
        raise WasteNumericRangeError(field) from exc
    if positive and result == 0:
        raise WasteNumericRangeError(field)
    return result


def checked_daily_waste(population: float, waste_rate: float) -> float:
    """Return t/day; reject lost positive results and nonfinite intermediates."""
    p = nonnegative(population, "Population")
    w = nonnegative(waste_rate, "Waste generation rate")
    try:
        result = daily_waste(p, w)
    except ValidationError as exc:
        raise WasteNumericRangeError("dailyWaste") from exc
    return _checked(result, p > 0 and w > 0, "dailyWaste")


def project_checked_landfill_schedule(
    *, base_year: int, base_population: float, annual_population_growth: float,
    start_year: int, end_year: int, base_waste_rate: float,
    recycling_fraction: float, compost_fraction_of_residual: float,
    annual_waste_rate_growth: float = 0.0, compost_reject_fraction: float = 0.0,
    days_in_year: int = 365,
) -> WasteSchedule:
    """Same projection and mass ledger as v1 with a positive-flow guard."""
    result = project_landfill_schedule(
        base_year=base_year, base_population=base_population,
        annual_population_growth=annual_population_growth, start_year=start_year,
        end_year=end_year, base_waste_rate=base_waste_rate,
        recycling_fraction=recycling_fraction,
        compost_fraction_of_residual=compost_fraction_of_residual,
        annual_waste_rate_growth=annual_waste_rate_growth,
        compost_reject_fraction=compost_reject_fraction, days_in_year=days_in_year,
    )
    for row in result.rows:
        elapsed = row.year - base_year
        p = base_population > 0 and (elapsed == 0 or annual_population_growth > -1)
        w = base_waste_rate > 0 and (elapsed == 0 or annual_waste_rate_growth > -1)
        g = p and w
        residual = g and recycling_fraction < 1
        feed = residual and compost_fraction_of_residual > 0
        direct = residual and compost_fraction_of_residual < 1
        reject = feed and compost_reject_fraction > 0
        retained = feed and compost_reject_fraction < 1
        landfill = direct or reject
        expected = {
            "population": p, "waste_rate": w, "daily_generated": g,
            "daily_recycled": g and recycling_fraction > 0,
            "daily_residual": residual, "daily_compost_feed": feed,
            "daily_direct_landfill": direct, "daily_compost_reject": reject,
            "daily_compost_retained": retained, "daily_landfill": landfill,
            "annual_generated": g, "annual_recycled": g and recycling_fraction > 0,
            "annual_compost_feed": feed, "annual_direct_landfill": direct,
            "annual_compost_reject": reject, "annual_compost_retained": retained,
            "annual_landfill": landfill,
        }
        for field, positive in expected.items():
            _checked(getattr(row, field), positive, f"{row.year}.{field}")
        if g:
            _checked(row.effective_landfill_fraction, landfill, f"{row.year}.effective_landfill_fraction")
    return result
