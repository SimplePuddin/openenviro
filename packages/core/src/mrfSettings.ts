/** Live independent or explicitly material-bound MRF settings. No example fallback. */
import { calculateMrf, estimateMrfRevenue, MRF_LIMITS, MRF_ELEMENTS,
  type MrfComponent, type MrfInput, type MrfStageInput, type MrfPricing, type MrfResult, type MrfRevenueResult } from './mrf.ts';
import { replayMaterialCharacterization, type MaterialCharacterizationResult } from './materialCharacterization.ts';
import type { MaterialLoadStream } from './materialLoad.ts';
import { parseMrfLandfillLink, calculateMrfLandfillAlternative, type MrfAnnualContext, type MrfLandfillLinkSettings, type MrfLandfillAlternative } from './mrfLandfillLink.ts';
import { mrfFail, mrfFiniteResult, mrfId, mrfNumber, mrfObject, mrfRows, mrfText } from './mrfProjectValidation.ts';

export type NullableMrfNumbers<T> = T extends number ? number | null : T extends readonly (infer U)[] ? NullableMrfNumbers<U>[] : T extends object ? { -readonly [K in keyof T]: NullableMrfNumbers<T[K]> } : T;
export type MrfComponentSettings = NullableMrfNumbers<MrfComponent>;
export type MrfStageSettings = NullableMrfNumbers<MrfStageInput>;
export type MrfPricingSettings = NullableMrfNumbers<MrfPricing>;
export type MrfFeedSource = { kind: 'manual'; components: MrfComponentSettings[] } | { kind: 'material'; componentIds: string[] };
export type MrfDeclaredSource = { kind: 'MEASURED' | 'PUBLISHED' | 'ASSUMPTION' | 'SYNTHETIC'; citation: string; location: string; periodOfRecord: string; retrievedAt: string; note: string };
export type MrfSettings = {
  periodDays: number | null; source: MrfFeedSource; stages: MrfStageSettings[];
  pricing: MrfPricingSettings | null; landfill: MrfLandfillLinkSettings | null;
  metadata: { feed: MrfDeclaredSource; process: MrfDeclaredSource };
};
export type MrfReplayContext = {
  material: MaterialCharacterizationResult | null;
  annual: MrfAnnualContext | null;
  designYear: number | null; representedDays: number | null;
};
export type MrfIssue = { section: 'mrf' | 'revenue' | 'landfill-link'; code: 'MISSING_INPUT' | 'INVALID_INPUT' | 'SOURCE_UNAVAILABLE' | 'SOURCE_MISMATCH' | 'CALCULATION'; path: string };
export type MrfResolvedSource = {
  kind: MrfFeedSource['kind']; componentIds: string[]; periodDays: number;
  sourceUnit: 't/period' | 't/day'; processUnit: 'tonnes/period';
  stream: MaterialLoadStream | null; share: number | null;
  availableDailyWetMass: number | null; selectedDailyWetMass: number | null;
  designYear: number | null; representedDays: number | null;
};
export type MrfSettingsResult = { source: MrfResolvedSource; process: MrfResult; revenue: MrfRevenueResult | null; landfill: MrfLandfillAlternative | null; warnings: string[] };
export type MrfSettingsReplay = { status: 'READY' | 'MISSING_INPUT' | 'INVALID'; issues: MrfIssue[]; result: MrfSettingsResult | null };
export const MRF_COMPONENT_NUMBERS = ['wetMass', 'waterMass', 'dryMass', 'uncharacterizedDryMass', 'biodegradableDryMass', 'remainingDryMass'] as const;
export const MRF_STAGE_NUMBERS = ['capacityTonnesPerHour', 'operatingHours', 'availabilityFraction'] as const;

function numbers<K extends string>(row: Record<string, unknown>, keys: readonly K[]): Record<K, number | null> {
  return Object.fromEntries(keys.map(key => [key, mrfNumber(row[key], key)])) as Record<K, number | null>;
}
function component(value: unknown): MrfComponentSettings {
  const row = mrfObject(value, ['id', ...MRF_COMPONENT_NUMBERS, 'elementMasses'], 'MRF component');
  return { id: mrfId(row.id), ...numbers(row, MRF_COMPONENT_NUMBERS), elementMasses: numbers(mrfObject(row.elementMasses, MRF_ELEMENTS, 'Six element masses'), MRF_ELEMENTS) };
}
function ids(value: unknown, maximum = MRF_LIMITS.components): string[] { return mrfRows(value, maximum, 'Component identifiers').map(mrfId); }
function allocations(value: unknown) {
  return mrfRows(value, MRF_LIMITS.components, 'Component allocation matrix').map(value => {
    const row = mrfObject(value, ['componentId', 'fraction'], 'Component allocation');
    return { componentId: mrfId(row.componentId), fraction: mrfNumber(row.fraction, 'Allocation fraction') };
  });
}
function stage(value: unknown): MrfStageSettings {
  const row = mrfObject(value, ['id', ...MRF_STAGE_NUMBERS, 'products', 'otherOutflow'], 'MRF stage');
  const other = mrfObject(row.otherOutflow, ['id', 'allocations'], 'Named other outflow');
  return { id: mrfId(row.id), ...numbers(row, MRF_STAGE_NUMBERS),
    products: mrfRows(row.products, MRF_LIMITS.productsPerStage, 'Stage products').map(value => {
      const product = mrfObject(value, ['id', 'targetComponentIds', 'allocations'], 'Stage product');
      return { id: mrfId(product.id), targetComponentIds: ids(product.targetComponentIds), allocations: allocations(product.allocations) };
    }), otherOutflow: { id: mrfId(other.id), allocations: allocations(other.allocations) } };
}
function declaration(value: unknown): MrfDeclaredSource {
  const row = mrfObject(value, ['kind', 'citation', 'location', 'periodOfRecord', 'retrievedAt', 'note'], 'Declared input source');
  if (!['MEASURED', 'PUBLISHED', 'ASSUMPTION', 'SYNTHETIC'].includes(row.kind as string)) return mrfFail('Unknown declared source kind');
  return { kind: row.kind as MrfDeclaredSource['kind'], citation: mrfText(row.citation, 2000, 'Source citation'),
    location: mrfText(row.location, 240, 'Source location'), periodOfRecord: mrfText(row.periodOfRecord, 240, 'Source period'),
    retrievedAt: mrfText(row.retrievedAt, 240, 'Retrieval date'), note: mrfText(row.note, 2000, 'Source note') };
}
function pricing(value: unknown): MrfPricingSettings | null {
  if (value === null) return null;
  const row = mrfObject(value, ['currency', 'priceDate', 'source', 'products'], 'Potential product pricing');
  const source = mrfObject(row.source, ['kind', 'citation'], 'Price source');
  if (!['MEASURED', 'PUBLISHED', 'ASSUMPTION', 'SYNTHETIC'].includes(source.kind as string)) return mrfFail('Unknown price source kind');
  return { currency: mrfText(row.currency, 3, 'Currency label'), priceDate: mrfText(row.priceDate, 10, 'Price date'),
    source: { kind: source.kind as MrfPricing['source']['kind'], citation: mrfText(source.citation, 2000, 'Price citation') },
    products: mrfRows(row.products, MRF_LIMITS.stages * MRF_LIMITS.productsPerStage, 'Product prices').map(value => {
      const product = mrfObject(value, ['productId', 'marketedFraction', 'pricePerTonne'], 'Product price');
      return { productId: mrfId(product.productId), marketedFraction: mrfNumber(product.marketedFraction, 'Marketed fraction'), pricePerTonne: mrfNumber(product.pricePerTonne, 'Price per wet product tonne') };
    }) };
}
export function parseMrfSettings(value: unknown): MrfSettings {
  const row = mrfObject(value, ['periodDays', 'source', 'stages', 'pricing', 'landfill', 'metadata'], 'MRF settings');
  if (!row.source || typeof row.source !== 'object') return mrfFail('Explicit feed source required');
  const descriptor = Object.getOwnPropertyDescriptor(row.source, 'kind');
  if (!descriptor || !('value' in descriptor)) return mrfFail('Feed source kind cannot be missing or an accessor');
  let source: MrfFeedSource;
  if (descriptor.value === 'manual') {
    const feed = mrfObject(row.source, ['kind', 'components'], 'Manual feed');
    source = { kind: 'manual', components: mrfRows(feed.components, MRF_LIMITS.components, 'Manual components').map(component) };
  } else {
    const feed = mrfObject(row.source, ['kind', 'componentIds'], 'Material feed');
    if (feed.kind !== 'material') return mrfFail('Unsupported feed source');
    source = { kind: 'material', componentIds: ids(feed.componentIds) };
  }
  const metadata = mrfObject(row.metadata, ['feed', 'process'], 'MRF source metadata');
  return { periodDays: mrfNumber(row.periodDays, 'Represented period days'), source,
    stages: mrfRows(row.stages, MRF_LIMITS.stages, 'Serial MRF stages').map(stage), pricing: pricing(row.pricing), landfill: parseMrfLandfillLink(row.landfill),
    metadata: { feed: declaration(metadata.feed), process: declaration(metadata.process) } };
}
export const createMrfSettings = parseMrfSettings;
const containsNull = (value: unknown): boolean => value === null || (typeof value === 'object' && value !== null && Object.values(value).some(containsNull));
function blocked(status: 'MISSING_INPUT' | 'INVALID', section: MrfIssue['section'], code: MrfIssue['code'], path: string): MrfSettingsReplay {
  return { status, issues: [{ section, code, path }], result: null };
}
function fromMaterial(material: MaterialCharacterizationResult, periodDays: number): MrfComponent[] {
  return material.streams.map(row => ({ id: row.name,
    wetMass: row.wetMass * periodDays, waterMass: row.waterMass * periodDays, dryMass: row.dryMass * periodDays,
    elementMasses: Object.fromEntries(MRF_ELEMENTS.map(element => [element, row.elementMasses[element] * periodDays])) as MrfComponent['elementMasses'],
    uncharacterizedDryMass: row.uncharacterizedDryMass * periodDays, biodegradableDryMass: row.biodegradableDryMass * periodDays, remainingDryMass: row.remainingDryMass * periodDays }));
}
/** Uses only active, supplied settings; disabled optional scopes do not introduce requirements. */
export function replayMrfSettings(value: MrfSettings, context: Partial<MrfReplayContext> = {}): MrfSettingsReplay {
  const settings = parseMrfSettings(value);
  if (settings.periodDays === null || !settings.stages.length || containsNull(settings.stages) ||
      (settings.source.kind === 'manual' && (!settings.source.components.length || containsNull(settings.source.components))) ||
      (settings.source.kind === 'material' && !settings.source.componentIds.length)) return blocked('MISSING_INPUT', 'mrf', 'MISSING_INPUT', 'process');
  if (settings.source.kind === 'material' && !context.material) return blocked('MISSING_INPUT', 'mrf', 'SOURCE_UNAVAILABLE', 'source');
  const linked = settings.source.kind === 'material' ? context.material! : null;
  if (settings.source.kind === 'material' && JSON.stringify(settings.source.componentIds) !== JSON.stringify(linked!.streams.map(row => row.name))) return blocked('INVALID', 'mrf', 'SOURCE_MISMATCH', 'source.componentIds');
  let process: MrfResult;
  let input: MrfInput;
  try {
    input = { periodDays: settings.periodDays, components: linked ? fromMaterial(linked, settings.periodDays) : (settings.source as { kind: 'manual'; components: MrfComponent[] }).components,
      stages: settings.stages as MrfStageInput[] };
    process = calculateMrf(input);
    mrfFiniteResult(process);
  } catch { return blocked('INVALID', 'mrf', 'CALCULATION', 'process'); }
  let revenue: MrfRevenueResult | null = null;
  if (settings.pricing !== null) {
    if (!settings.pricing.currency.trim() || !settings.pricing.priceDate.trim() || !settings.pricing.source.citation.trim() || containsNull(settings.pricing.products)) return blocked('MISSING_INPUT', 'revenue', 'MISSING_INPUT', 'pricing');
    try { revenue = estimateMrfRevenue({ process: input, pricing: settings.pricing as MrfPricing }); mrfFiniteResult(revenue); }
    catch { return blocked('INVALID', 'revenue', 'CALCULATION', 'pricing'); }
  }
  let landfill: MrfLandfillAlternative | null = null;
  if (settings.landfill !== null) {
    if (settings.landfill.startYear === null || settings.landfill.endYear === null || settings.landfill.assumption === null || !settings.landfill.routes.length || settings.landfill.routes.some(route => route.destination === null)) return blocked('MISSING_INPUT', 'landfill-link', 'MISSING_INPUT', 'landfill');
    if (settings.source.kind !== 'material') return blocked('INVALID', 'landfill-link', 'SOURCE_MISMATCH', 'source');
    if (!context.annual) return blocked('MISSING_INPUT', 'landfill-link', 'SOURCE_UNAVAILABLE', 'landfill');
    const annual = context.annual;
    if (annual.material.physical.load.stream !== 'municipal.directLandfill' || linked!.source.stream !== 'municipal.directLandfill' ||
        annual.material.physical.load.share !== linked!.source.share ||
        JSON.stringify(annual.material.physical.components.map(row => row.name)) !== JSON.stringify(settings.source.componentIds)) return blocked('INVALID', 'landfill-link', 'SOURCE_MISMATCH', 'landfill.source');
    try {
      landfill = calculateMrfLandfillAlternative(settings.landfill, annual, (_year, representedDays, dailyDirectLandfill) => {
        const material = replayMaterialCharacterization({ physical: annual.material.physical, elemental: annual.material.elemental, biodegradability: annual.material.biodegradability }, { 'municipal.directLandfill': dailyDirectLandfill });
        if (material.status !== 'READY') return mrfFail('Annual material characterization failed');
        const current = calculateMrf({ periodDays: representedDays, components: fromMaterial(material.result!, representedDays),
          stages: input.stages.map(stage => ({ ...stage, operatingHours: (stage.operatingHours / input.periodDays) * representedDays })) });
        const categories = { product: 'product', other: 'other', 'capacity-bypass': 'bypass', 'final-reject': 'reject' } as const;
        return { inputWetMass: current.totals.input.wetMass, massBalanceError: current.totals.balanceErrors.wetMass,
          terminalStreams: current.terminalStreams.map(stream => ({ key: stream.key, category: categories[stream.kind], wetMass: stream.totals.wetMass })) };
      });
    } catch { return blocked('INVALID', 'landfill-link', 'CALCULATION', 'landfill'); }
  }
  const source: MrfResolvedSource = { kind: settings.source.kind, componentIds: input.components.map(row => row.id), periodDays: input.periodDays,
    sourceUnit: linked ? 't/day' : 't/period', processUnit: 'tonnes/period', stream: linked?.source.stream ?? null, share: linked?.source.share ?? null,
    availableDailyWetMass: linked?.source.availableWetMass ?? null, selectedDailyWetMass: linked?.source.effectiveWetMass ?? null,
    designYear: linked ? context.designYear ?? null : null, representedDays: linked ? context.representedDays ?? null : null };
  const warnings = ['DECLARED_MRF_INPUTS_NOT_INDEPENDENTLY_VERIFIED', 'MECHANICAL_ROUTING_NOT_REACTION_OR_MARKET_CERTIFICATION', 'NO_AD_WTE_OR_RECIRCULATION_MODEL', ...process.warnings, ...(revenue?.warnings ?? []), ...(landfill?.warnings ?? [])];
  for (const [kind, declared] of Object.entries(settings.metadata)) if (declared.kind === 'PUBLISHED' && !declared.citation.trim()) warnings.push('PUBLISHED_' + kind.toUpperCase() + '_CITATION_MISSING');
  const result = { source, process, revenue, landfill, warnings: [...new Set(warnings)] };
  try { mrfFiniteResult(result); } catch { return blocked('INVALID', 'mrf', 'CALCULATION', 'result'); }
  return { status: 'READY', issues: [], result };
}

/** Original explicitly selected teaching example; never used as a missing-value default. */
export function syntheticMrfSettings(): MrfSettings {
  const components: MrfComponent[] = [
    { id: 'Fibre', wetMass: 60, waterMass: 12, dryMass: 48, elementMasses: { C: 19.2, H: 2.88, O: 16.8, N: 0.48, S: 0.24, P: 0.24 }, uncharacterizedDryMass: 8.16, biodegradableDryMass: 24, remainingDryMass: 24 },
    { id: 'Organics', wetMass: 40, waterMass: 20, dryMass: 20, elementMasses: { C: 9, H: 1.2, O: 7.6, N: 0.6, S: 0.1, P: 0.1 }, uncharacterizedDryMass: 1.4, biodegradableDryMass: 15, remainingDryMass: 5 },
  ];
  const allocation = (first: number, second: number) => [{ componentId: 'Fibre', fraction: first }, { componentId: 'Organics', fraction: second }];
  const declared = (): MrfDeclaredSource => ({ kind: 'SYNTHETIC', citation: 'Original analytic MRF teaching example', location: '', periodOfRecord: 'One explicit represented day', retrievedAt: '', note: 'Synthetic mass ledger and separation assumptions; no measured facility or sale guarantee.' });
  return parseMrfSettings({ periodDays: 1, source: { kind: 'manual', components }, stages: [
    { id: 'primary', capacityTonnesPerHour: 20, operatingHours: 5, availabilityFraction: 1,
      products: [{ id: 'fibre-product', targetComponentIds: ['Fibre'], allocations: allocation(0.8, 0.1) }], otherOutflow: { id: 'primary-other', allocations: allocation(0.02, 0.02) } },
    { id: 'secondary', capacityTonnesPerHour: 10, operatingHours: 5, availabilityFraction: 1,
      products: [{ id: 'organics-product', targetComponentIds: ['Organics'], allocations: allocation(0.05, 0.7) }], otherOutflow: { id: 'secondary-other', allocations: allocation(0, 0.03) } },
  ], pricing: null, landfill: null, metadata: { feed: declared(), process: declared() } });
}
