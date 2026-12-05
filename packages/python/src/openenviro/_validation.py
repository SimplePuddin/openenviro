"""Internal numerical contracts shared by future scientific engines.

The TypeScript core uses IEEE 754 binary64 numbers. Accept Python int/float
values (not bool or strings), convert to finite floats, and enforce explicit
bounds. No silent clipping, string parsing, or integer rounding is performed.
"""

from math import isfinite
from .errors import ValidationError

MAX_SAFE_INTEGER = 2**53 - 1


def finite_number(value: object, label: str) -> float:
    """Return a finite binary64 value, with negative zero normalized to zero."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValidationError(f"{label} must be a finite number")
    try:
        number = float(value)
    except (OverflowError, ValueError) as exc:
        raise ValidationError(f"{label} must be a finite number") from exc
    if not isfinite(number):
        raise ValidationError(f"{label} must be a finite number")
    return 0.0 if number == 0 else number


def nonnegative(value: object, label: str) -> float:
    """Require a finite number greater than or equal to zero."""
    number = finite_number(value, label)
    if number < 0:
        raise ValidationError(f"{label} must be non-negative")
    return number


def positive(value: object, label: str) -> float:
    """Require a finite number strictly greater than zero."""
    number = finite_number(value, label)
    if number <= 0:
        raise ValidationError(f"{label} must be positive")
    return number


def fraction(value: object, label: str) -> float:
    """Require a fraction in the closed interval [0, 1], not a percentage."""
    number = finite_number(value, label)
    if not 0 <= number <= 1:
        raise ValidationError(f"{label} must be a fraction between 0 and 1")
    return number


def safe_integer(
    value: object,
    label: str,
    *,
    minimum: int = -MAX_SAFE_INTEGER,
    maximum: int = MAX_SAFE_INTEGER,
) -> int:
    """Require a whole, JS-safe number within the supplied inclusive bounds."""
    if (
        isinstance(minimum, bool) or isinstance(maximum, bool)
        or not isinstance(minimum, int) or not isinstance(maximum, int)
        or not -MAX_SAFE_INTEGER <= minimum <= maximum <= MAX_SAFE_INTEGER
    ):
        raise ValueError("Invalid safe-integer bounds")
    number = finite_number(value, label)
    if not number.is_integer() or not minimum <= number <= maximum:
        raise ValidationError(f"{label} must be an integer between {minimum} and {maximum}")
    return int(number)


def year(value: object, label: str = "Year") -> int:
    """Require a calendar year in the same range as the city engine."""
    return safe_integer(value, label, minimum=1, maximum=9999)


def represented_days(value: object) -> int:
    """Require 1 through 366 represented operating days."""
    return safe_integer(value, "Represented days", minimum=1, maximum=366)
