/** Small UI/engine contract: no runtime solver import. */
export const sensitivityMetrics = ['annualMethane', 'peakMethane', 'cumulativeMethane', 'annualElectricity', 'annualClimate'] as const;
export type SensitivityMetric = typeof sensitivityMetrics[number];
export const sensitivityRanges = [10,20,30,50,100] as const;
