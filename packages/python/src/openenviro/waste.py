"""Municipal waste generation and allocation in metric tonnes per day."""

from dataclasses import dataclass

from ._validation import fraction, nonnegative


@dataclass(frozen=True, slots=True)
class WasteAllocation:
    """Daily flows; ``residual`` includes compost and landfill, not an extra destination."""

    total_waste: float
    recycled: float
    residual: float
    compost: float
    landfill: float
    mass_balance_error: float


def daily_waste(population: float, waste_rate: float) -> float:
    """Return tonnes/day from persons and kg/person/day.

    Keep the evaluation order of the TypeScript daily-waste function.
    Non-finite intermediate products are rejected as a Python SDK guard.
    """
    p = nonnegative(population, "Population")
    rate = nonnegative(waste_rate, "Waste generation rate")
    return nonnegative(p * rate / 1000.0, "Daily waste")


def allocate_waste(
    total_waste: float,
    recycling_fraction: float,
    compost_fraction_of_residual: float,
) -> WasteAllocation:
    """Allocate waste to recycling, then compost a fraction of the residual.

    Fractions are in [0, 1]. Compost rejects are handled by the annual model,
    not by this simple three-destination calculator.
    """
    total = nonnegative(total_waste, "Total waste")
    recycling = fraction(recycling_fraction, "Recycling fraction")
    composting = fraction(compost_fraction_of_residual, "Composting fraction")
    recycled = total * recycling
    residual = total - recycled
    compost = residual * composting
    landfill = residual - compost
    # The JS implementation sums destination flows first. Preserve that order
    # but explicitly reject numerical overflow rather than expose infinity.
    destination_sum = nonnegative(recycled + compost + landfill, "Destination mass")
    return WasteAllocation(total, recycled, residual, compost, landfill, total - destination_sum)
