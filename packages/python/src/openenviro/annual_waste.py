"""Annual waste accounting ported from packages/core/src/landfillWaste.ts.

Population in persons, waste rate in kg/person/day, daily flows in t/day,
annual flows in tonnes. Compost rejects refer to incoming wet municipal waste,
not to the conditioned compost mixture or finished product.
"""

from collections.abc import Sequence
from dataclasses import dataclass

from ._validation import finite_number, fraction, nonnegative, represented_days, year as check_year
from .errors import ValidationError


@dataclass(frozen=True, slots=True)
class AnnualWasteInput:
    year: int
    population: float
    waste_rate: float
    recycling_fraction: float
    compost_fraction_of_residual: float
    compost_reject_fraction: float = 0.0
    days_in_year: int = 365


@dataclass(frozen=True, slots=True)
class AnnualWasteResult:
    year: int
    population: float
    waste_rate: float
    recycling_fraction: float
    compost_fraction_of_residual: float
    compost_reject_fraction: float
    days_in_year: int
    daily_generated: float
    daily_recycled: float
    daily_residual: float
    daily_compost_feed: float
    daily_direct_landfill: float
    daily_compost_reject: float
    daily_compost_retained: float
    daily_landfill: float
    annual_generated: float
    annual_recycled: float
    annual_compost_feed: float
    annual_direct_landfill: float
    annual_compost_reject: float
    annual_compost_retained: float
    annual_landfill: float
    effective_landfill_fraction: float | None
    annual_mass_balance_error: float


@dataclass(frozen=True, slots=True)
class AnnualWasteRow(AnnualWasteResult):
    cumulative_landfill: float


@dataclass(frozen=True, slots=True)
class WasteTotals:
    generated: float
    recycled: float
    compost_feed: float
    direct_landfill: float
    compost_reject: float
    compost_retained: float
    landfill: float


@dataclass(frozen=True, slots=True)
class WasteSchedule:
    start_year: int
    end_year: int
    design_years: int
    total_days: int
    rows: tuple[AnnualWasteRow, ...]
    totals: WasteTotals
    total_landfill_mass: float
    average_daily_landfill: float
    peak_daily_landfill: float
    mass_balance_error: float


def calculate_landfill_year(data: AnnualWasteInput) -> AnnualWasteResult:
    """Calculate mutually exclusive destinations and annual waste mass flows."""
    if not isinstance(data, AnnualWasteInput):
        raise ValidationError("Expected AnnualWasteInput")
    y = check_year(data.year)
    p = nonnegative(data.population, "Population")
    rate = nonnegative(data.waste_rate, "Waste generation rate")
    r = fraction(data.recycling_fraction, "Recycling fraction")
    c = fraction(data.compost_fraction_of_residual, "Composting fraction")
    reject = fraction(data.compost_reject_fraction, "Compost reject fraction")
    days = represented_days(data.days_in_year)
    # This order matches landfillWaste.ts (different from daily_waste).
    generated = nonnegative(p * (rate / 1000.0), "Daily generation")
    recycled = generated * r
    residual = generated - recycled
    feed = residual * c
    direct = residual - feed
    rejects = feed * reject
    retained = feed - rejects
    landfill = direct + rejects
    annual = tuple(nonnegative(value * days, "Annual mass") for value in
                   (generated, recycled, feed, direct, rejects, retained, landfill))
    ag, ar, af, ad, aj, at, al = annual
    return AnnualWasteResult(
        y, p, rate, r, c, reject, days, generated, recycled, residual,
        feed, direct, rejects, retained, landfill, ag, ar, af, ad, aj, at, al,
        landfill / generated if generated > 0 else None,
        (ag - ar) - at - al,
    )


def calculate_landfill_schedule(inputs: Sequence[AnnualWasteInput]) -> WasteSchedule:
    """Evaluate consecutive calendar years and cumulative waste destinations."""
    if not isinstance(inputs, Sequence) or isinstance(inputs, (str, bytes, bytearray)) or not 1 <= len(inputs) <= 9999:
        raise ValidationError("Provide a non-empty annual schedule of at most 9999 rows")
    from dataclasses import fields

    rows: list[AnnualWasteRow] = []
    sums = [0.0] * 7
    total_days = 0
    for data in inputs:
        r = calculate_landfill_year(data)
        if rows and r.year != rows[-1].year + 1:
            raise ValidationError("Annual rows must be consecutive and in chronological order")
        total_days += r.days_in_year
        flows = (r.annual_generated, r.annual_recycled, r.annual_compost_feed,
                 r.annual_direct_landfill, r.annual_compost_reject,
                 r.annual_compost_retained, r.annual_landfill)
        sums = [nonnegative(a + b, "Cumulative mass") for a, b in zip(sums, flows)]
        values = {f.name: getattr(r, f.name) for f in fields(AnnualWasteResult)}
        rows.append(AnnualWasteRow(**values, cumulative_landfill=sums[-1]))
    totals = WasteTotals(*sums)
    return WasteSchedule(
        rows[0].year, rows[-1].year, len(rows), total_days, tuple(rows), totals,
        totals.landfill, totals.landfill / total_days,
        max(r.daily_landfill for r in rows),
        (totals.generated - totals.recycled) - totals.compost_retained - totals.landfill,
    )


def project_landfill_schedule(
    *,
    base_year: int,
    base_population: float,
    annual_population_growth: float,
    start_year: int,
    end_year: int,
    base_waste_rate: float,
    recycling_fraction: float,
    compost_fraction_of_residual: float,
    annual_waste_rate_growth: float = 0.0,
    compost_reject_fraction: float = 0.0,
    days_in_year: int = 365,
) -> WasteSchedule:
    """Project annual flows with independent geometric growth of population/rate.

    The start and end years are inclusive. Growth inputs are fractions >= -1.
    A zero base remains zero, even if exponentiation would overflow. A -100%
    growth rate leaves the base year intact and gives zero in subsequent years.
    """
    base = check_year(base_year, "Base year")
    start = check_year(start_year, "Start year")
    end = check_year(end_year, "End year")
    if not base <= start <= end:
        raise ValidationError("Require base year <= start year <= end year")
    p = nonnegative(base_population, "Base population")
    w = nonnegative(base_waste_rate, "Base waste generation rate")
    gp = finite_number(annual_population_growth, "Population growth")
    gw = finite_number(annual_waste_rate_growth, "Waste rate growth")
    if gp < -1 or gw < -1:
        raise ValidationError("Annual growth must be at least -1")
    r = fraction(recycling_fraction, "Recycling fraction")
    c = fraction(compost_fraction_of_residual, "Composting fraction")
    j = fraction(compost_reject_fraction, "Compost reject fraction")
    days = represented_days(days_in_year)

    def project(value: float, growth: float, elapsed: int) -> float:
        if value == 0:
            return 0.0
        try:
            return nonnegative(value * (1.0 + growth) ** elapsed, "Projected value")
        except OverflowError as exc:
            raise ValidationError("Projected value exceeds numerical range") from exc

    return calculate_landfill_schedule([
        AnnualWasteInput(y, project(p, gp, y-base), project(w, gw, y-base), r, c, j, days)
        for y in range(start, end + 1)
    ])
