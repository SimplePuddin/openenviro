/** WasteStream/1. Annual feeds, before conversion. See the JSON Schema for bases. */
export const streamBasis = 't_wet/y;water/wet;solids/dry;MJ/kg_wet;Nm3_CH4/t_VS';
const sources = ['official_public', 'regional_proxy', 'measurement', 'scenario_assumption',
  'literature_range', 'derived'] as const;
export type StreamSource = {source_type: typeof sources[number]; reference: string};
export type WasteFraction = {
  id: string; mass_wet: number; moisture: number; VS: number; ash: number;
  C_bio: number; C_fos: number; N: number; LHV: number; provenance: StreamSource;
} & ({BMP: number; fd: null} | {BMP: null; fd: number});
export type WasteStream = {
  schema: 'WasteStream/1'; id: string; year: number; basis: typeof streamBasis;
  boundary: 'generated' | 'collected' | 'facility_gate';
  provenance: {mass: StreamSource; composition: StreamSource; routing: StreamSource};
  fractions: WasteFraction[];
};
export type StreamRoutes = Record<string, Record<string, number>>;
const solids = ['VS', 'ash', 'C_bio', 'C_fos', 'N'] as const;

function check(ok: unknown, message: string) {
  if (!ok) throw new RangeError(message);
}
function fields(value: object, names: string[]) {
  check(value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k)),
  'Expected fields: ' + names.join(' '));
}
function identifier(value: string) {
  check(typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,79}$/.test(value), 'Invalid identifier');
}
function number(x: number, maximum = 1) {
  check(Number.isFinite(x) && x >= 0 && x <= maximum, 'Out-of-range number');
  return x;
}
function source(value: StreamSource) {
  fields(value, ['source_type', 'reference']);
  check(sources.includes(value.source_type) && typeof value.reference === 'string' &&
    value.reference.trim(), 'Missing or invalid provenance');
}

export function streamTotals(stream: WasteStream) {
  fields(stream, ['schema', 'id', 'year', 'basis', 'boundary', 'fractions', 'provenance']);
  identifier(stream.id);
  check(stream.schema === 'WasteStream/1' && stream.basis === streamBasis, 'Schema or basis');
  check(['generated', 'collected', 'facility_gate'].includes(stream.boundary), 'Invalid boundary');
  check(Number.isInteger(stream.year) && stream.year >= 1 && stream.year <= 9999, 'Year');
  fields(stream.provenance, ['mass', 'composition', 'routing']);
  Object.values(stream.provenance).forEach(source);
  check(Array.isArray(stream.fractions) && stream.fractions.length >= 1 &&
    stream.fractions.length <= 256, 'Invalid fractions');
  const seen = new Set<string>();
  const total = {mass_wet: 0, water: 0, dry: 0, VS: 0, ash: 0, C_bio: 0, C_fos: 0, N: 0, energy_GJ: 0};
  for (const row of stream.fractions) {
    fields(row, ['id', 'mass_wet', 'moisture', ...solids, 'LHV', 'BMP', 'fd', 'provenance']);
    identifier(row.id);
    check(!seen.has(row.id), 'Duplicate fraction');
    seen.add(row.id);
    source(row.provenance);
    number(row.moisture);
    for (const key of solids) number(row[key]);
    check(Math.abs(row.VS + row.ash - 1) <= 1e-12, 'Dry solids do not close');
    check(row.C_bio + row.C_fos + row.N <= row.VS + 1e-12, 'Element budget');
    check((row.BMP === null) !== (row.fd === null), 'Supply exactly one of net BMP or fd');
    if (row.BMP === null) number(row.fd);
    else number(row.BMP, 2000);
    const wet = number(row.mass_wet, 1e12), water = wet * row.moisture, dry = wet - water;
    const energy = wet * number(row.LHV, 100);
    check(!energy || dry * row.VS > 0, 'Energy without combustible solids');
    total.mass_wet += wet;
    total.water += water;
    total.dry += dry;
    for (const key of solids) total[key] += dry * row[key];
    total.energy_GJ += energy;
  }
  return {...total, LHV: total.mass_wet ? total.energy_GJ / total.mass_wet : null};
}

export function splitStream(stream: WasteStream, routes: StreamRoutes, provenance: StreamSource) {
  streamTotals(stream);
  source(provenance);
  check(routes && typeof routes === 'object' && !Array.isArray(routes) &&
    Object.keys(routes).length >= 1 && Object.keys(routes).length <= 256, 'Invalid routes');
  const ids = stream.fractions.map(row => row.id);
  for (const [name, shares] of Object.entries(routes)) {
    identifier(name);
    fields(shares, ids);
  }
  for (const id of ids) {
    const sum = Object.values(routes).reduce((v, shares) => v + number(shares[id]), 0);
    check(Math.abs(sum - 1) <= 1e-12, 'Fraction missing or allocated twice: ' + id);
  }
  return Object.fromEntries(Object.entries(routes).map(([id, shares]) => {
    const feed: WasteStream = {...stream, id, boundary: 'facility_gate',
      provenance: {...stream.provenance, routing: provenance},
      fractions: stream.fractions.map(r => ({...r, mass_wet: r.mass_wet * shares[r.id]}))};
    streamTotals(feed);
    return [id, structuredClone(feed)] as const;
  }));
}
