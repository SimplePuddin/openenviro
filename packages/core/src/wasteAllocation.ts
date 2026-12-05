
/**
 * Allocates municipal solid waste between
 * recycling, composting and landfill.
 *
 * Mass unit: tonnes/day
 * Fractions: between 0 and 1
 *
 * Composting fraction applies to residual waste
 * after recycling, not to total waste.
 */
export function allocateWaste(
    totalWaste: number,
    recyclingFraction: number,
    compostFractionOfResidual: number
  ) {
    if (
      !Number.isFinite(totalWaste) ||
      totalWaste < 0
    ) {
      throw new RangeError("Invalid total waste");
    }
  
    const fractions = [
      recyclingFraction,
      compostFractionOfResidual
    ];
  
    if (
      fractions.some(
        value =>
          !Number.isFinite(value) ||
          value < 0 ||
          value > 1
      )
    ) {
      throw new RangeError(
        "Fractions must be between 0 and 1"
      );
    }
  
    const recycled =
      totalWaste * recyclingFraction;
  
    const residual =
      totalWaste - recycled;
  
    const compost =
      residual * compostFractionOfResidual;
  
    const landfill =
      residual - compost;
  
    const massBalanceError =
      totalWaste - (recycled + compost + landfill);
  
    return {
      totalWaste,
      recycled,
      residual,
      compost,
      landfill,
      massBalanceError
    };
  }
  