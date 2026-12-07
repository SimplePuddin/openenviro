"""Endpoint-based population projections (persons, years, annual fractions)."""

from dataclasses import dataclass

from ._validation import nonnegative, positive, finite_number, year, safe_integer
from .errors import ValidationError


@dataclass(frozen=True, slots=True)
class PopulationProjection:
    """Unrounded projected populations and fitted annual growth rates."""

    arithmetic: float
    geometric: float
    arithmetic_growth: float
    geometric_growth: float


def project_population(
    historical_year: int,
    historical_population: int | float,
    base_year: int,
    base_population: int | float,
    target_year: int,
) -> PopulationProjection:
    """Fit arithmetic and geometric growth to two positive whole-person observations.

    Historical observations must be positive safe integers (integral floats
    are allowed). Calendar years are integers in 1..9999, matching TypeScript.

    ``geometric_growth`` is a compound annual fraction, not the mean of
    individual year-over-year growth rates. Results are not rounded to persons.
    A negative arithmetic forecast is rejected, not silently clipped to zero.
    """
    y0 = year(historical_year, "Historical year")
    y1 = year(base_year, "Base year")
    yt = year(target_year, "Target year")
    p0 = safe_integer(historical_population, "Historical population", minimum=1)
    p1 = safe_integer(base_population, "Base population", minimum=1)
    if y1 <= y0:
        raise ValidationError("Base year must be after historical year")
    if yt < y1:
        raise ValidationError("Target year must not precede base year")
    duration = y1 - y0
    elapsed = yt - y1
    try:
        arithmetic_growth = finite_number((p1 - p0) / duration, "Arithmetic growth")
        ratio = positive(p1 / p0, "Population ratio")
        geometric_growth = finite_number(ratio ** (1.0 / duration) - 1.0, "Geometric growth")
        arithmetic = nonnegative(p1 + arithmetic_growth * elapsed, "Arithmetic projection")
        geometric = nonnegative(p1 * (1.0 + geometric_growth) ** elapsed, "Geometric projection")
    except OverflowError as exc:
        raise ValidationError("Population projection exceeds numerical range") from exc
    return PopulationProjection(arithmetic, geometric, arithmetic_growth, geometric_growth)
