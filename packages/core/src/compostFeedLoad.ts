/** Select the incoming wet mass. Composition is an independent user input. */
export type CompostFeedSource = 'manual' | 'allocated';
export type CompostLoadSnapshot = { compost: number };

export function resolveCompostFeedLoad(
  source: CompostFeedSource,
  manual: string,
  allocation: CompostLoadSnapshot | null
): number {
  let mass: number;
  if (source === 'manual') {
    if (!manual.trim()) throw new RangeError('Enter an incoming wet feed mass.');
    mass = Number(manual);
  } else if (source === 'allocated') {
    if (allocation === null) throw new RangeError('Correct the Waste Lab inputs first.');
    mass = allocation.compost;
  } else {
    throw new RangeError('Unknown compost feed source.');
  }
  if (!Number.isFinite(mass) || mass < 0) {
    throw new RangeError('Incoming wet feed must be finite and non-negative.');
  }
  return mass;
}
