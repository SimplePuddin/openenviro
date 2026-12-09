/**
 * Read-only project tools. The nine parsers, replayers and archive
 * readers remain the numerical and portable-format authorities. No filesystem,
 * network, example defaults, imported result cache or application state is used.
 */
import { parseProjectDocument } from '../../core/src/projectSchema.ts';
import { replayProjectDocument } from '../../core/src/projectReplay.ts';
import { PROJECT_PARAMETERS } from '../../core/src/projectContracts.ts';
import { encodeProjectArchive, inspectProjectArchive, projectReplaySnapshot, PROJECT_ARCHIVE_SCOPE } from '../../core/src/projectArchive.ts';
import { parseEngineeringProject, replayEngineeringProject } from '../../core/src/engineeringProject.ts';
import { encodeEngineeringArchive, inspectEngineeringArchive, ENGINEERING_ARCHIVE_SCOPE } from '../../core/src/engineeringArchive.ts';
import { parseOperationsProject, replayOperationsProject, OPERATIONS_FLOW_UNITS } from '../../core/src/operationsProject.ts';
import { encodeOperationsArchive, inspectOperationsArchive, OPERATIONS_ARCHIVE_SCOPE } from '../../core/src/operationsArchive.ts';
import { parseTransportProject, replayTransportProject } from '../../core/src/transportProject.ts';
import { encodeTransportArchive, inspectTransportArchive, TRANSPORT_ARCHIVE_SCOPE } from '../../core/src/transportArchive.ts';
import { parseMaterialProject, replayMaterialProject } from '../../core/src/materialProject.ts';
import { encodeMaterialArchive, inspectMaterialArchive, MATERIAL_ARCHIVE_SCOPE } from '../../core/src/materialArchive.ts';
import { parseWaterProject, replayWaterProject } from '../../core/src/waterProject.ts';
import { encodeWaterArchive, inspectWaterArchive, WATER_ARCHIVE_SCOPE } from '../../core/src/waterArchive.ts';
import { parseMrfProject, replayMrfProject } from '../../core/src/mrfProject.ts';
import { encodeMrfArchive, inspectMrfArchive, MRF_ARCHIVE_SCOPE } from '../../core/src/mrfArchive.ts';
import { MRF_AMOUNT_FIELDS, MRF_ELEMENT_FIELDS } from './mrfModels.mjs';
import { parseAdProject, replayAdProject } from '../../core/src/adProject.ts';
import { encodeAdArchive, inspectAdArchive, AD_ARCHIVE_SCOPE } from '../../core/src/adArchive.ts';
import { AD_FIELD_UNITS } from './adModels.mjs';
import { parseWteProject, replayWteProject } from '../../core/src/wteProject.ts';
import { encodeWteArchive, inspectWteArchive, WTE_ARCHIVE_SCOPE } from '../../core/src/wteArchive.ts';
import { WTE_FIELD_UNITS } from './wteModels.mjs';
import { WATER_AMOUNT_FIELDS, TREATMENT_WATER_FIELDS, TREATMENT_LOAD_FIELDS, TREATMENT_CONCENTRATION_FIELDS } from './waterModels.mjs';
import { decodeProjectZip, readProjectJson, projectSha256, PROJECT_ARCHIVE_MAX_BYTES } from '../../core/src/projectArchiveFormat.ts';

export const PROJECT_TOOL_LIMITS = Object.freeze({
  projectBytes: 1024 * 1024,
  archiveBytes: PROJECT_ARCHIVE_MAX_BYTES,
  archiveBase64Characters: 4 * Math.ceil(PROJECT_ARCHIVE_MAX_BYTES / 3),
  depth: 64,
  nodes: 50000,
  scenarios: 8,
  outputBytes: 8 * 1024 * 1024,
});
const encoder = new TextEncoder();
const locales = ['en', 'tr', 'de'];
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);
const FORMATS = [
  { version: 1, kind: 'openenviro-project', scope: PROJECT_ARCHIVE_SCOPE, parse: parseProjectDocument, replay: replayProjectDocument, inspect: inspectProjectArchive, encode: encodeProjectArchive },
  { version: 2, kind: 'openenviro-engineering-project', scope: ENGINEERING_ARCHIVE_SCOPE, parse: parseEngineeringProject, replay: replayEngineeringProject, inspect: inspectEngineeringArchive, encode: encodeEngineeringArchive },
  { version: 3, kind: 'openenviro-operations-project', scope: OPERATIONS_ARCHIVE_SCOPE, parse: parseOperationsProject, replay: replayOperationsProject, inspect: inspectOperationsArchive, encode: encodeOperationsArchive },
  { version: 4, kind: 'openenviro-transport-project', scope: TRANSPORT_ARCHIVE_SCOPE, parse: parseTransportProject, replay: replayTransportProject, inspect: inspectTransportArchive, encode: encodeTransportArchive },
  { version: 5, kind: 'openenviro-material-project', scope: MATERIAL_ARCHIVE_SCOPE, parse: parseMaterialProject, replay: replayMaterialProject, inspect: inspectMaterialArchive, encode: encodeMaterialArchive },
  { version: 6, kind: 'openenviro-water-project', scope: WATER_ARCHIVE_SCOPE, parse: parseWaterProject, replay: replayWaterProject, inspect: inspectWaterArchive, encode: encodeWaterArchive },
  { version: 7, kind: 'openenviro-mrf-project', scope: MRF_ARCHIVE_SCOPE, parse: parseMrfProject, replay: replayMrfProject, inspect: inspectMrfArchive, encode: encodeMrfArchive },
  { version: 8, kind: 'openenviro-ad-project', scope: AD_ARCHIVE_SCOPE, parse: parseAdProject, replay: replayAdProject, inspect: inspectAdArchive, encode: encodeAdArchive },
  { version: 9, kind: 'openenviro-wte-project', scope: WTE_ARCHIVE_SCOPE, parse: parseWteProject, replay: replayWteProject, inspect: inspectWteArchive, encode: encodeWteArchive },
];

function fail(code, message) {
  const error = new RangeError(message);
  error.code = code;
  throw error;
}

/** Inspect descriptors before reading values: getters and toJSON are not run. */
function plainRecord(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    fail('INVALID_ARGUMENT', `${label}: a plain object is required`);
  }
  for (const key of Reflect.ownKeys(value)) {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || forbiddenKeys.has(key) || !property || !('value' in property) || !property.enumerable) {
      fail('INVALID_ARGUMENT', `${label}: unsupported object property`);
    }
  }
  return value;
}

function jsonCopy(value, { maxBytes, maxNodes = PROJECT_TOOL_LIMITS.nodes, code = 'INVALID_ARGUMENT' }) {
  let nodes = 0;
  const active = new Set();
  function visit(item, depth) {
    if (++nodes > maxNodes || depth > PROJECT_TOOL_LIMITS.depth) fail(code === 'OUTPUT_LIMIT' ? code : 'INPUT_LIMIT', 'JSON depth or node limit exceeded');
    if (item === null || typeof item === 'boolean') return item;
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) fail(code, 'Nonfinite numerical value is not supported');
      return item === 0 ? 0 : item;
    }
    if (typeof item === 'string') {
      if (item.length > maxBytes) fail(code === 'OUTPUT_LIMIT' ? code : 'INPUT_LIMIT', 'JSON string exceeds the byte limit');
      if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff]/u.test(item)) fail(code, 'Invalid JSON text');
      return item;
    }
    if (typeof item !== 'object') fail(code, 'Only finite JSON data is supported');
    if (active.has(item)) fail(code, 'Cyclic JSON data is not supported');
    active.add(item);
    let copy;
    if (Array.isArray(item)) {
      if (Reflect.ownKeys(item).length !== item.length + 1 || item.length > maxNodes) fail(code, 'Sparse or extended arrays are not supported');
      copy = [];
      for (let index = 0; index < item.length; index += 1) {
        const property = Object.getOwnPropertyDescriptor(item, String(index));
        if (!property || !('value' in property) || !property.enumerable) fail(code, 'Accessor or missing array entry');
        copy.push(visit(property.value, depth + 1));
      }
    } else {
      plainRecord(item, 'JSON');
      copy = {};
      for (const key of Object.keys(item)) copy[key] = visit(Object.getOwnPropertyDescriptor(item, key).value, depth + 1);
    }
    active.delete(item);
    return copy;
  }
  const copy = visit(value, 0);
  if (encoder.encode(JSON.stringify(copy)).length > maxBytes) fail(code === 'OUTPUT_LIMIT' ? code : 'INPUT_LIMIT', 'JSON byte limit exceeded');
  return copy;
}

function checkedOutput(value) {
  // The output may include eight bounded scenarios; this is not an input limit.
  return jsonCopy(value, { maxBytes: PROJECT_TOOL_LIMITS.outputBytes, maxNodes: PROJECT_TOOL_LIMITS.nodes * PROJECT_TOOL_LIMITS.scenarios, code: 'OUTPUT_LIMIT' });
}

function exactArguments(args, extra = []) {
  plainRecord(args, 'Arguments');
  const allowed = new Set(['project', 'archiveBase64', 'locale', ...extra]);
  if (Object.keys(args).some(key => !allowed.has(key))) fail('INVALID_ARGUMENT', 'Unsupported argument');
  if (Object.hasOwn(args, 'locale') && !locales.includes(args.locale)) fail('INVALID_ARGUMENT', 'Unsupported locale');
  if (Number(Object.hasOwn(args, 'project')) + Number(Object.hasOwn(args, 'archiveBase64')) !== 1) {
    fail('INVALID_ARGUMENT', 'Provide exactly one of project or archiveBase64');
  }
}

function toBase64(bytes) {
  let binary = '';
  const chunkSize = 16384;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  return btoa(binary);
}

function fromBase64(value) {
  if (typeof value !== 'string' || !value.length || value.length % 4 !== 0) fail('INVALID_ARGUMENT', 'Canonical padded base64 is required');
  if (value.length > PROJECT_TOOL_LIMITS.archiveBase64Characters) fail('INPUT_LIMIT', 'Archive base64 exceeds the supported archive size');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value)) fail('INVALID_ARGUMENT', 'Canonical padded base64 is required');
  const binary = atob(value);
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  if (bytes.length > PROJECT_TOOL_LIMITS.archiveBytes) fail('INPUT_LIMIT', 'Archive exceeds the supported byte size');
  if (toBase64(bytes) !== value) fail('INVALID_ARGUMENT', 'Noncanonical base64 padding bits');
  return bytes;
}

function projectLayers(document) {
  const layers = [];
  let current = document;
  let path = '';
  while (current) {
    const format = FORMATS.find(entry => entry.kind === current.kind);
    if (!format) fail('INVALID_PROJECT', 'Unsupported nested project kind');
    layers.push({ document: current, format, path: path || '$' });
    // V7 has an explicit optional water branch sharing the exact material base.
    // Record its identity/provenance once, then traverse the common material chain.
    if (format.version === 7 && current.water) layers.push({ document: current.water, format: FORMATS[5], path: path ? `${path}.water` : 'water' });
    if (format.version === 9) { path = path ? `${path}.base.document` : 'base.document'; current = current.base.document; continue; }
    const child = ({ 2: 'project', 3: 'engineering', 4: 'operations', 5: 'transport', 6: 'material', 7: 'material', 8: 'mrf' })[format.version];
    if (!child) break;
    path = path ? `${path}.${child}` : child;
    current = current[child];
  }
  return layers;
}

function resultLayers(item) {
  const results = new Map();
  let result = item.replay.result;
  for (const layer of item.layers) {
    const version = layer.format.version;
    if (version === 1) break;
    if (item.format.version >= 7 && version === 6) { results.set(6, results.get(7)?.water ?? null); continue; }
    results.set(version, result);
    // V9 has a tagged V7/V8 input but flattens mrf and optional ad results.
    if (version === 9) { if (item.document.base.kind === 'ad') { result = result ? {mrf:result.mrf,ad:result.ad} : null; } else result = result?.mrf ?? null; continue; }
    const child = ({ 3: 'engineering', 4: 'operations', 5: 'transport', 6: 'material', 7: 'material', 8: 'mrf' })[version];
    if (!child) break;
    result = result?.[child] ?? null;
  }
  return results;
}

function metadataFor(item) {
  const city = item.layers.at(-1).document;
  const mrfDocument = item.layers.find(layer => layer.format.version === 7)?.document;
  const adDocument = item.layers.find(layer => layer.format.version === 8)?.document;
  const mrfReplay = mrfDocument ? (item.format.version === 7 ? item.replay : replayMrfProject(mrfDocument)) : null;
  const adReplay = adDocument ? (item.format.version === 8 ? item.replay : replayAdProject(adDocument)) : null;
  const declaredLayers = item.layers.filter(layer => layer.format.version > 1).map(layer => ({
    path: layer.path, scope: layer.format.scope, declarations: layer.document.provenance,
    ...(layer.format.version === 6 ? { declaredInputMetadata: layer.document.metadata } : {}),
    ...(layer.format.version === 7 ? { declaredInputMetadata: layer.document.mrf.metadata, declaredPricing: layer.document.mrf.pricing ? { currency: layer.document.mrf.pricing.currency, priceDate: layer.document.mrf.pricing.priceDate, source: layer.document.mrf.pricing.source } : null, declaredAnnualAssumption: layer.document.mrf.landfill ? { startYear: layer.document.mrf.landfill.startYear, endYear: layer.document.mrf.landfill.endYear, assumption: layer.document.mrf.landfill.assumption, citation: layer.document.mrf.landfill.citation, note: layer.document.mrf.landfill.note } : null } : {}),
  }));
  return {
    archiveVersion: item.format.version,
    scope: item.format.scope,
    documentKind: item.document.kind,
    model: item.document.model,
    modelChain: item.layers.map(layer => ({ path: layer.path, ...layer.document.model })),
    projectIdentity: { id: city.id, title: city.title, location: city.location, revision: city.revision },
    calendar: Object.fromEntries(['baseYear', 'startYear', 'endYear', 'designYear', 'daysInYear'].map(key => [key, city.parameters[key].value])),
    declaredProvenance: {
      status: 'DECLARED_NOT_INDEPENDENTLY_VERIFIED',
      parameters: Object.fromEntries(Object.entries(city.parameters).map(([key, value]) => [key, { source: value.source, sourceId: value.sourceId }])),
      sources: city.sources,
      layers: declaredLayers,
    },
    integrity: item.integrity,
    scientificStatus: {
      referenceStatus: item.format.version >= 2 ? 'OPEN_REFERENCE_DISCREPANCY' : 'NOT_APPLICABLE_TO_SHARED_CITY_SCOPE',
      stableAcceptance: 'BLOCKED_EXTERNAL_ACCEPTANCE',
      integrityIsScientificCertification: false,
      ...(mrfDocument ? { mrf: 'CONCEPTUAL_MRF', includedScopeStatus: mrfReplay.scopes, revenue: mrfDocument.mrf.pricing === null ? 'EXCLUDED' : 'POTENTIAL_GROSS_REVENUE_ONLY', landfillAlternative: mrfDocument.mrf.landfill === null ? 'EXCLUDED' : 'EXPLICIT_REPEATED_ASSUMPTIONS', optionalWater: mrfDocument.water === null ? 'EXCLUDED' : 'CONCEPTUAL_NOT_HELP' } : {}),
      ...(adReplay ? { ad: 'CONCEPTUAL_STEADY_DAILY_AD', adScopeStatus: adReplay.scopes, annualAd: 'NOT_MODELED', diversionCredit: 'NOT_MODELED', downstreamDigestate: 'NOT_MODELED' } : {}),
      ...(item.format.version === 9 ? { wte: 'CONCEPTUAL_COMPLETE_OXIDATION', wteScopeStatus: item.replay.scopes, annualWte: 'NOT_MODELED', diversionCredit: 'NOT_MODELED', residueDestination: 'NOT_MODELED', combinedPlantTotals: 'NOT_MODELED', compliance: 'NOT_MODELED' } : {}),
    },
  };
}

async function resolveProject(args, extra = []) {
  exactArguments(args, extra);
  let document, replay, format, integrity;
  if (Object.hasOwn(args, 'project')) {
    const raw = jsonCopy(args.project, { maxBytes: PROJECT_TOOL_LIMITS.projectBytes });
    plainRecord(raw, 'Project');
    format = FORMATS.find(entry => entry.kind === raw.kind);
    if (!format) fail('INVALID_PROJECT', 'Unsupported project kind');
    try {
      document = format.parse(raw);
      replay = format.replay(document);
    } catch (error) {
      fail('INVALID_PROJECT', `Project validation failed: ${error.message}`);
    }
    integrity = { status: 'NOT_APPLICABLE', resultStatus: 'FRESH_REPLAY', archiveSha256: null };
  } else {
    const bytes = fromBase64(args.archiveBase64);
    try {
      // Explicit V1 dispatch is essential: connected archive dispatchers start at V2.
      const manifest = readProjectJson(decodeProjectZip(bytes)['manifest.json']);
      format = FORMATS.find(entry => entry.version === manifest?.version);
      if (!format) fail('INVALID_ARCHIVE', 'Unsupported project archive version');
      const inspected = await format.inspect(bytes);
      document = inspected.document;
      replay = inspected.replay;
      integrity = { status: inspected.integrity, resultStatus: inspected.resultStatus, archiveSha256: await projectSha256(bytes) };
    } catch (error) {
      fail('INVALID_ARCHIVE', `Archive validation failed: ${error.message}`);
    }
  }
  // A solver returning Infinity or undefined cannot be serialized as successful data.
  checkedOutput(replay);
  const item = { document, replay, format, integrity, layers: projectLayers(document) };
  item.metadata = metadataFor(item);
  item.warnings = [...new Set([
    'DECLARED_PROVENANCE_NOT_INDEPENDENT_VERIFICATION',
    'STABLE_ACCEPTANCE_BLOCKED_EXTERNAL',
    ...(replay.result?.warnings ?? []),
  ])];
  return item;
}

function baseOutcome(item) {
  return { status: item.replay.status, issues: item.replay.issues, metadata: item.metadata, warnings: item.warnings };
}

function numericalResult(item) {
  if (item.replay.status !== 'READY') return null;
  return item.format.version === 1 ? projectReplaySnapshot(item.replay) : item.replay.result;
}

function comparisonBasis(item) {
  const layers = new Map(item.layers.map(layer => [layer.format.version, layer.document]));
  const engineering = layers.get(2), operations = layers.get(3), transport = layers.get(4), material = layers.get(5), water = layers.get(6), mrf = layers.get(7)?.mrf;
  const results = resultLayers(item);
  const adDocument = layers.get(8);
  const wte = layers.get(9)?.wte;
  const wteResult = results.get(9)?.wte;
  return {
    scope: item.format.scope,
    models: item.metadata.modelChain,
    calendar: item.metadata.calendar,
    gasEndYear: results.get(2)?.summary.gas.endYear ?? null,
    gasPotentialMode: engineering?.gas.potentialMode ?? null,
    operationsOperatingDays: operations?.economics.operatingDays ?? null,
    operationsFlowBasis: results.get(3)?.flowBasis ?? null,
    routeLoadBindings: transport ? Object.fromEntries(Object.entries(transport.routes).map(([mode, route]) => [mode, route.load.kind === 'stream' ? { kind: 'stream', stream: route.load.stream } : { kind: 'manual' }])) : null,
    materialStream: material?.physical.load.stream ?? null,
    materialReferenceElement: material?.elemental.reference ?? null,
    materialComponentNames: material ? material.physical.components.map(component => component.name) : null,
    ...(water ? { water: {
      timeStep: water.hydrology?.timeStep ?? null,
      calendar: water.hydrology?.periods.map(({year, month}) => ({year, month})) ?? null,
      surfaceIds: water.hydrology?.surfaces.map(s => s.id) ?? null,
      areaBindings: water.hydrology?.periods.map(p => p.surfaces.map(s => ({id:s.id, state:s.state, kind:s.area.kind, phase:s.area.kind === 'landfill-phase' ? s.area.phase : null}))) ?? null,
      qualitySource: water.quality?.source ?? null,
      qualityEnabled: water.quality !== null,
      treatmentEnabled: water.treatment !== null,
      pollutantIds: water.quality?.periods[0]?.pollutants.map(p => p.id) ?? null,
      treatmentSource: water.treatment?.source ?? null,
    } } : {}),
    ...(mrf ? { mrf: {
      periodDays: mrf.periodDays, massUnit: 'tonnes/period', sourceKind: mrf.source.kind,
      componentIds: mrf.source.kind === 'material' ? mrf.source.componentIds : mrf.source.components.map(c => c.id),
      stages: mrf.stages.map(s => ({ id: s.id, products: s.products.map(p => ({ id: p.id, targetComponentIds: p.targetComponentIds })), otherOutflowId: s.otherOutflow.id })),
      pricing: mrf.pricing ? { currency: mrf.pricing.currency, priceDate: mrf.pricing.priceDate, productIds: mrf.pricing.products.map(p => p.productId) } : null,
      annual: mrf.landfill ? { startYear: mrf.landfill.startYear, endYear: mrf.landfill.endYear, assumption: mrf.landfill.assumption, terminalKeys: mrf.landfill.routes.map(r => r.key) } : null,
      waterIncluded: Boolean(water),
    } } : {}),
    ...(adDocument ? { ad: { sourceKind: adDocument.ad?.kind ?? null, streamKey: adDocument.ad?.kind === 'mrf-terminal' ? adDocument.ad.streamKey : null, feedIds: adDocument.ad?.kind === 'manual' ? Array.isArray(adDocument.ad.input.feeds) ? adDocument.ad.input.feeds.map(f => f?.id ?? null) : null : adDocument.ad?.declarations.map(d => d?.id ?? null) ?? null, timeBasis: 'steady daily', gasVolumeBasis: 'dry ideal gas at 0 C and 101.325 kPa; CH4 and CO2 only' } } : {}),
    ...(item.format.version === 9 ? { wte: { baseKind: item.document.base.kind, sourceKind: wte?.kind ?? null, streamKey: wte?.kind === 'mrf-terminal' ? wte.streamKey : null, periodDays: wteResult?.link?.periodDays ?? null, feedIds: wteResult?.result.feeds.map(f=>f.id) ?? null, heatingValueBases: wteResult ? (wte.kind === 'manual' ? wte.input.feeds : wte.declarations).map(f=>f.heatingValue.basis) : null, auxiliaryFuel: wteResult?.result.auxiliaryFuel ? {id:wteResult.result.auxiliaryFuel.id,basis:(wte.kind === 'manual' ? wte.input.auxiliaryFuel : wte.settings.auxiliaryFuel).heatingValue.basis} : null, timeBasis: 'calendar day', gasVolumeBasis: 'dry ideal normal gas; no regulatory correction' } } : {}),
  };
}

/** Only listed, explicitly dimensioned metrics receive deltas. Full replays stay available. */
function comparisonMetrics(item) {
  if (item.replay.status !== 'READY') return [];
  const metrics = [];
  function add(id, unit, value) {
    if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) fail('OUTPUT_LIMIT', 'Invalid comparison metric');
    metrics.push({ id, unit, value });
  }
  const results = resultLayers(item);
  const city = item.format.version === 1 ? item.replay.summary : results.get(2).summary.city;
  for (const [key, unit] of Object.entries({ population: 'person', dailyGenerated: 't/day', annualGenerated: 't/year', annualLandfill: 't/year', lifetimeLandfill: 't', operatingYears: 'year' })) add(`city.${key}`, unit, city[key]);
  const engineering = results.get(2);
  if (engineering) {
    const landfill = engineering.summary.landfill;
    const units = { totalLandfillMass: 't', wasteVolume: 'm3', coverVolume: 'm3', occupiedVolume: 'm3', reserveVolume: 'm3', targetAirspace: 'm3', availableAirspace: 'm3', occupiedAirspaceMargin: 'm3', targetAirspaceMargin: 'm3', actualReserveFraction: 'fraction', totalSiteArea: 'm2', liftCount: 'count' };
    for (const [key, unit] of Object.entries(units)) add(`landfill.${key}`, unit, landfill[key]);
    const gas = engineering.summary.gas;
    for (const [key, unit] of Object.entries({ totalAcceptedMass: 't', ultimateMethanePotential: 'm3 CH4', cumulativeMethaneVolume: 'm3 CH4', peakTotalGasVolume: 'm3/year' })) add(`gas.${key}`, unit, gas[key]);
  }
  const operations = results.get(3);
  if (operations) for (const [key, unit] of Object.entries(OPERATIONS_FLOW_UNITS)) add(`operations.flows.${key}`, unit, operations.flows[key]);
  const transport = results.get(4);
  if (transport) {
    for (const [mode, route] of Object.entries(transport.routes)) {
      const units = mode === 'scs'
        ? { requiredBins: 'count/day', requiredTrips: 'trip/day', requiredVehicles: 'count', dailyRouteKm: 'km/day', fullLoadMass: 't/trip' }
        : { payload: 't/trip', requiredTrips: 'trip/day', requiredVehicles: 'count', capacityPerVehicle: 't/day', requiredRouteKmPerDay: 'km/day' };
      add(`transport.${mode}.effectiveDailyWaste`, 't/day', route.effectiveInput.dailyWaste);
      for (const [key, unit] of Object.entries(units)) add(`transport.${mode}.${key}`, unit, route.result[key]);
    }
  }
  const material = results.get(5);
  if (material) {
    for (const [id, value] of Object.entries({ selectedWetMass: material.source.effectiveWetMass, waterMass: material.physical.totalWater, dryMass: material.physical.totalDry, uncharacterizedDryMass: material.elemental.uncharacterizedDryMass, biodegradableDryMass: material.biodegradability.biodegradableDryMass, remainingDryMass: material.biodegradability.remainingDryMass })) add(`material.${id}`, 't/day', value);
    for (const [element, value] of Object.entries(material.elemental.elementMasses)) add(`material.elementMasses.${element}`, 't/day', value);
    for (const [index, stream] of material.streams.entries()) {
      for (const key of ['wetMass', 'waterMass', 'dryMass', 'uncharacterizedDryMass', 'biodegradableDryMass', 'remainingDryMass']) add(`material.components[${index}].${key}`, stream.unit, stream[key]);
      for (const [element, value] of Object.entries(stream.elementMasses)) add(`material.components[${index}].elementMasses.${element}`, stream.unit, value);
    }
  }
  const water = results.get(6);
  if (water) {
    add('water.days', 'day', water.hydrology.totals.days);
    for (const key of WATER_AMOUNT_FIELDS) add(`water.hydrology.${key}`, 'm3', water.hydrology.totals[key]);
    if (water.quality) {
      add('water.quality.volumeM3', 'm3', water.quality.totals.volumeM3);
      for (const [i, pollutant] of water.quality.totals.pollutants.entries()) {
        add(`water.quality.pollutants[${i}].loadKg`, 'kg', pollutant.loadKg);
        add(`water.quality.pollutants[${i}].flowWeightedConcentrationMgL`, 'mg/L', pollutant.flowWeightedConcentrationMgL);
      }
    }
    if (water.treatment) {
      for (const key of TREATMENT_WATER_FIELDS) add(`water.treatment.${key}`, 'm3', water.treatment.totals[key]);
      add('water.treatment.operatingDays', 'day', water.treatment.totals.operatingDays);
      for (const [i, pollutant] of water.treatment.totals.pollutants.entries()) {
        for (const key of TREATMENT_LOAD_FIELDS) add(`water.treatment.pollutants[${i}].${key}`, 'kg', pollutant[key]);
        for (const key of TREATMENT_CONCENTRATION_FIELDS) add(`water.treatment.pollutants[${i}].${key}`, 'mg/L', pollutant[key]);
      }
    }
  }
  const mrf = results.get(7);
  if (mrf) {
    add('mrf.periodDays', 'day', mrf.process.periodDays);
    add('mrf.productYieldFraction', 'fraction', mrf.process.productYieldFraction);
    for (const [branch, values] of Object.entries(mrf.process.totals)) {
      for (const field of MRF_AMOUNT_FIELDS) add(`mrf.totals.${branch}.${field}`, 'tonnes/period', values[field]);
      for (const field of MRF_ELEMENT_FIELDS) add(`mrf.totals.${branch}.elementMasses.${field}`, 'tonnes/period', values.elementMasses[field]);
    }
    for (const [i, stage] of mrf.process.stages.entries()) for (const [j, product] of stage.products.entries()) {
      for (const field of ['targetWetMass', 'nonTargetWetMass', 'originalTargetWetMass', 'processedTargetWetMass']) add(`mrf.stages[${i}].products[${j}].${field}`, 'tonnes/period', product[field]);
      for (const field of ['purityFraction', 'targetRecoveryFraction', 'processedRecoveryFraction']) add(`mrf.stages[${i}].products[${j}].${field}`, 'fraction', product[field]);
    }
    if (mrf.revenue) {
      for (const field of ['producedWetMass', 'marketedWetMass', 'unmarketedWetMass']) add(`mrf.revenue.${field}`, 'tonnes/period', mrf.revenue.totals[field]);
      add('mrf.revenue.potentialRevenue', mrf.revenue.currency + '/period', mrf.revenue.totals.potentialRevenue);
    }
    if (mrf.landfill) {
      for (const [field, value] of Object.entries(mrf.landfill.totals)) add(`mrf.annual.${field}`, 'tonnes over city schedule', value);
      for (const [field, unit] of Object.entries({landfillMass:'tonnes over city schedule',occupiedVolume:'m3',targetAirspace:'m3',siteArea:'m2'})) add(`mrf.annual.delta.${field}`, unit, mrf.landfill.delta[field]);
    }
  }
  const ad = results.get(8)?.ad?.result;
  if (ad) for (const branch of ['feedTotals','reactor','gas','digestate','digestate.cake','digestate.liquid','methaneManagement','energy','balances']) {
    const values = branch.split('.').reduce((value, key) => value[key], ad);
    for (const [field, unit] of Object.entries(AD_FIELD_UNITS[branch])) add(`ad.${branch}.${field}`, unit, values[field]);
  }
  const wte = results.get(9)?.wte;
  if (wte) {
    for (const branch of ['throughput','energy','combustion','combustion.rawGas','cleaning','cleaning.stackGas','balances']) {
      const values=branch.split('.').reduce((value,key)=>value[key],wte.result);
      for(const [field,unit] of Object.entries(WTE_FIELD_UNITS[branch])) add(`wte.${branch}.${field}`,unit,values[field]);
    }
    for(const [index,feed] of wte.result.feeds.entries()) for(const [field,unit] of Object.entries(WTE_FIELD_UNITS['feeds[]'])) add(`wte.feeds[${index}].${field}`,unit,feed[field]);
    if(wte.result.auxiliaryFuel) for(const [field,unit] of Object.entries(WTE_FIELD_UNITS.auxiliaryFuel)) add(`wte.auxiliaryFuel.${field}`,unit,wte.result.auxiliaryFuel[field]);
    if(wte.link) for(const [index,row] of wte.link.allocations.entries()) for(const field of ['availableWetKgPerDay','adReservedWetKgPerDay','wteReservedWetKgPerDay','wteProcessedWetKgPerDay','wteUnprocessedWetKgPerDay','unassignedWetKgPerDay','balanceErrorKgPerDay','adRouteFraction','wteRouteFraction']) add(`wte.allocations[${index}].${field}`,field.endsWith('Fraction')?'fraction':'kg/day',row[field]);
  }
  return metrics;
}

function metricDelta(baseline, scenario) {
  if (baseline === null || scenario === null) return { absolute: null, relativePercent: null, status: 'UNAVAILABLE', relativeStatus: 'UNAVAILABLE' };
  const absolute = scenario - baseline;
  if (!Number.isFinite(absolute)) return { absolute: null, relativePercent: null, status: 'NUMERICAL_RANGE', relativeStatus: 'NUMERICAL_RANGE' };
  if (baseline <= 0) return { absolute, relativePercent: null, status: 'AVAILABLE', relativeStatus: 'NON_POSITIVE_BASELINE' };
  const relativePercent = (absolute / baseline) * 100;
  return { absolute, relativePercent: Number.isFinite(relativePercent) ? relativePercent : null, status: 'AVAILABLE', relativeStatus: Number.isFinite(relativePercent) ? 'AVAILABLE' : 'NUMERICAL_RANGE' };
}

function differencePaths(a, b, path = '') {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(key => differencePaths(a[key], b[key], path ? `${path}.${key}` : key));
  }
  return [path || 'basis'];
}

async function compareScenarios(args) {
  plainRecord(args, 'Arguments');
  if (Object.keys(args).some(key => !['scenarios', 'locale'].includes(key))) fail('INVALID_ARGUMENT', 'Unsupported comparison argument');
  if (Object.hasOwn(args, 'locale') && !locales.includes(args.locale)) fail('INVALID_ARGUMENT', 'Unsupported locale');
  if (!Array.isArray(args.scenarios) || args.scenarios.length < 2 || args.scenarios.length > PROJECT_TOOL_LIMITS.scenarios || Reflect.ownKeys(args.scenarios).length !== args.scenarios.length + 1) fail('INVALID_ARGUMENT', 'Provide two to eight explicit scenarios');
  const items = [];
  for (let index = 0; index < args.scenarios.length; index += 1) {
    const property = Object.getOwnPropertyDescriptor(args.scenarios, String(index));
    if (!property || !('value' in property)) fail('INVALID_ARGUMENT', 'Invalid scenario entry');
    items.push(await resolveProject(property.value));
  }
  const bases = items.map(comparisonBasis), metrics = items.map(comparisonMetrics);
  const scenarios = items.map((item, index) => ({ index, ...baseOutcome(item), basis: bases[index] }));
  const warnings = [...new Set(items.flatMap(item => item.warnings).concat([
    'COMPARISON_REPLAYS_SUPPLIED_PROJECTS_ONLY',
    'FIXED_SUMMARY_METRICS_NO_SERIES_INTERPOLATION_OR_RANKING',
    'NO_CURRENCY_CONVERSION_OR_WHOLE_SYSTEM_CLIMATE_RANKING',
  ]))];
  const unavailable = items.flatMap((item, scenario) => item.replay.status === 'READY' ? [] : [{ scenario, code: item.replay.status, issues: item.replay.issues }]);
  if (unavailable.length) return checkedOutput({ status: items.some(item => item.replay.status === 'INVALID') ? 'INVALID' : 'MISSING_INPUT', issues: unavailable, compatible: false, baseline: 0, scenarios, comparisons: [], warnings });
  const issues = [];
  for (let index = 1; index < items.length; index += 1) {
    for (const field of differencePaths(bases[0], bases[index])) issues.push({ scenario: index, code: 'INCOMPARABLE', field });
    const metricShape = values => values.map(({ id, unit }) => ({ id, unit }));
    if (JSON.stringify(metricShape(metrics[0])) !== JSON.stringify(metricShape(metrics[index]))) issues.push({ scenario: index, code: 'INCOMPARABLE', field: 'metricUnitsOrCoverage' });
  }
  if (issues.length) return checkedOutput({ status: 'INVALID', issues, compatible: false, baseline: 0, scenarios, comparisons: [], warnings });
  const comparisons = metrics.slice(1).map((values, offset) => ({
    scenario: offset + 1,
    metrics: values.map((metric, index) => ({ id: metric.id, unit: metric.unit, baseline: metrics[0][index].value, value: metric.value, delta: metricDelta(metrics[0][index].value, metric.value) })),
  }));
  if (comparisons.some(comparison => comparison.metrics.some(metric => metric.delta.status === 'NUMERICAL_RANGE' || metric.delta.relativeStatus === 'NUMERICAL_RANGE'))) warnings.push('COMPARISON_DELTA_NUMERICAL_RANGE');
  return checkedOutput({ status: 'READY', issues: [], compatible: true, baseline: 0, scenarios, comparisons, warnings });
}

const reportWords = {
  en: { title: 'OpenEnviro project report', status: 'Calculation status', metadata: 'Model, provenance and limits', inputs: 'Supplied project inputs', results: 'Fresh deterministic replay', metrics: 'Summary metrics and units', issues: 'Issues and warnings', caution: 'Source declarations and archive integrity do not establish independent scientific verification. User text is displayed as data.' },
  tr: { title: 'OpenEnviro proje raporu', status: 'Hesap durumu', metadata: 'Model, kaynak beyanları ve sınırlar', inputs: 'Sağlanan proje girdileri', results: 'Yeniden çalıştırılan deterministik hesap', metrics: 'Özet ölçüler ve birimler', issues: 'Sorunlar ve uyarılar', caution: 'Kaynak beyanları ve arşiv bütünlüğü bağımsız bilimsel doğrulama anlamına gelmez. Kullanıcı metni veri olarak gösterilir.' },
  de: { title: 'OpenEnviro-Projektbericht', status: 'Berechnungsstatus', metadata: 'Modell, Quellenangaben und Grenzen', inputs: 'Übermittelte Projekteingaben', results: 'Neu ausgeführte deterministische Berechnung', metrics: 'Zusammenfassende Messgrößen und Einheiten', issues: 'Probleme und Hinweise', caution: 'Quellenangaben und Archivintegrität belegen keine unabhängige wissenschaftliche Prüfung. Benutzertexte werden als Daten angezeigt.' },
};
const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

async function generateReport(args) {
  exactArguments(args, ['format']);
  const format = args.format ?? 'json';
  if (!['json', 'html'].includes(format)) fail('INVALID_ARGUMENT', 'Report format must be json or html');
  const item = await resolveProject(args, ['format']);
  const locale = args.locale ?? 'en';
  const report = {
    kind: 'openenviro-project-report', schemaVersion: 1, locale,
    ...baseOutcome(item), project: item.document,
    result: numericalResult(item), replay: item.replay,
    metrics: comparisonMetrics(item),
  };
  const output = { ...baseOutcome(item), format, report };
  if (format === 'html') {
    const words = reportWords[locale];
    const sections = [[words.metadata, item.metadata], [words.inputs, item.document], [words.metrics, report.metrics], [words.results, item.replay], [words.issues, { issues: item.replay.issues, warnings: item.warnings }]];
    output.html = `<!doctype html><html lang="${locale}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'"><title>${escapeHtml(words.title)}</title></head><body><h1>${escapeHtml(words.title)}</h1><h2>${escapeHtml(item.metadata.projectIdentity.title)}</h2><p>${escapeHtml(words.status)}: ${escapeHtml(item.replay.status)}</p><p>${escapeHtml(words.caution)}</p>${sections.map(([title, value]) => `<section><h2>${escapeHtml(title)}</h2><pre>${escapeHtml(JSON.stringify(value, null, 2))}</pre></section>`).join('')}</body></html>`;
  }
  return checkedOutput(output);
}

const parameterSchema = Object.fromEntries(Object.entries(PROJECT_PARAMETERS).map(([key, spec]) => {
  const value = { type: key === 'basePopulation' ? 'number' : spec.integer ? 'integer' : 'number', minimum: spec.minimum };
  if (key !== 'basePopulation') value.maximum = spec.maximum;
  return [key, { type: 'object', additionalProperties: false, required: ['value', 'source', 'sourceId'], properties: { value: { anyOf: [value, { type: 'null' }] }, source: { enum: ['missing', 'user', 'synthetic', 'legacy', 'published'] }, sourceId: { type: ['string', 'null'] } } }];
}));
const modelSchema = { type: 'object', additionalProperties: false, required: ['id', 'fingerprint'], properties: { id: { type: 'string', maxLength: 160 }, fingerprint: { type: 'string', maxLength: 160 } } };
const documentProperties = [
  { id: { type: 'string', maxLength: 80 }, title: { type: 'string', maxLength: 120 }, location: { type: 'object', additionalProperties: false, required: ['city', 'country'], properties: { city: { type: 'string', maxLength: 120 }, country: { type: 'string', maxLength: 120 } } }, revision: { type: 'integer', minimum: 1, maximum: 1e9 }, parameters: { type: 'object', additionalProperties: false, required: Object.keys(parameterSchema), properties: parameterSchema }, sources: { type: 'array', maxItems: 32, items: { type: 'object' } } },
  { project: { type: 'object' }, landfill: { type: 'object' }, gas: { type: 'object' }, provenance: { type: 'object' } },
  { engineering: { type: 'object' }, fleet: { type: 'object' }, economics: { type: 'object' }, compost: { type: 'object' }, provenance: { type: 'object' } },
  { operations: { type: 'object' }, routes: { type: 'object' }, provenance: { type: 'object' } },
  { transport: { type: 'object' }, physical: { type: 'object' }, elemental: { type: 'object' }, biodegradability: { type: 'object' }, provenance: { type: 'object' } },
  { material: { type: 'object' }, hydrology: { type: ['object','null'] }, quality: { type: ['object','null'] }, treatment: { type: ['object','null'] }, metadata: { type: 'object' }, provenance: { type: 'object' } },
  { material: { type: 'object' }, water: { type: ['object','null'] }, mrf: { type: 'object' }, provenance: { type: 'object' } },
  { mrf: { type: 'object' }, ad: { type: ['object','null'] }, provenance: { type: 'object' } },
  { base: { type:'object',additionalProperties:false,required:['kind','document'],properties:{kind:{enum:['mrf','ad']},document:{type:'object'}} }, wte: { type: ['object','null'] }, provenance: { type: 'object' } },
];
const documentSchema = {
  description: 'An explicit canonical V1–V9 project document. Nested model-specific sections and exact model fingerprints are validated by the original core parser; no example inputs are filled in.',
  oneOf: FORMATS.map((format, index) => ({ type: 'object', additionalProperties: false, required: ['kind', 'schemaVersion', 'model', ...Object.keys(documentProperties[index])], properties: { kind: { const: format.kind }, schemaVersion: { const: 1 }, model: modelSchema, ...documentProperties[index] } })),
};
function sourceSchema(extra = {}) {
  return {
    type: 'object', additionalProperties: false,
    properties: {
      project: documentSchema,
      archiveBase64: { type: 'string', minLength: 4, maxLength: PROJECT_TOOL_LIMITS.archiveBase64Characters, description: 'Canonical padded base64 of one existing .openenviro archive, at most 1 MiB decoded. No path or URL is accepted.' },
      locale: { enum: locales },
      ...extra,
    },
    // Branch-local declarations satisfy Ajv strictRequired; the sibling
    // properties above remain the authoritative schemas for either source.
    oneOf: [{ properties: { project: {} }, required: ['project'] }, { properties: { archiveBase64: {} }, required: ['archiveBase64'] }],
  };
}

export const projectTools = {
  validate_scenario: {
    description: 'Validate and freshly replay an explicit V1–V9 project or archive. Missing active inputs remain MISSING_INPUT; declarations are not independent source verification.',
    inputSchema: sourceSchema(),
    async run(args) {
      const item = await resolveProject(args);
      return checkedOutput({ ...baseOutcome(item), schemaValid: true, calculationReady: item.replay.status === 'READY' });
    },
  },
  inspect_project: {
    description: 'Read and validate supplied project data, model identities and provenance; archives additionally require integrity and reproduced stored results. No workspace state is changed.',
    inputSchema: sourceSchema(),
    async run(args) {
      const item = await resolveProject(args);
      return checkedOutput({ ...baseOutcome(item), project: item.document, replay: item.replay });
    },
  },
  replay_project: {
    description: 'Run the actual deterministic solvers for a supplied V1–V9 project. Missing or invalid inputs return no numerical result; imported stored results are never used as a cache.',
    inputSchema: sourceSchema(),
    async run(args) {
      const item = await resolveProject(args);
      return checkedOutput({ ...baseOutcome(item), result: numericalResult(item), replay: item.replay });
    },
  },
  compare_scenarios: {
    description: 'Replay two to eight supplied projects and compare explicitly dimensioned summary/flow metrics against the first. Scope, model, calendar, day and load boundaries must agree. No examples, interpolation or ranking are inferred.',
    inputSchema: { type: 'object', additionalProperties: false, required: ['scenarios'], properties: { scenarios: { type: 'array', minItems: 2, maxItems: PROJECT_TOOL_LIMITS.scenarios, items: sourceSchema() }, locale: { enum: locales } } },
    run: compareScenarios,
  },
  generate_report: {
    description: 'Generate a structured report from verified supplied inputs and a fresh deterministic replay. Optional HTML escapes all user text and contains no executable content, remote assets or filesystem writes.',
    inputSchema: sourceSchema({ format: { enum: ['json', 'html'] } }),
    run: generateReport,
  },
  export_project: {
    description: 'Produce canonical .openenviro archive bytes as base64 plus SHA-256, using the original encoder for the supplied V1–V9 scope. This returns data and never writes a file.',
    inputSchema: sourceSchema(),
    async run(args) {
      const item = await resolveProject(args);
      let bytes;
      try { bytes = await item.format.encode(item.document); }
      catch (error) { fail('INVALID_ARCHIVE', `Archive encoding failed: ${error.message}`); }
      return checkedOutput({ ...baseOutcome(item), archiveBase64: toBase64(bytes), sha256: await projectSha256(bytes), bytes: bytes.length, mimeType: 'application/vnd.openenviro.project+zip' });
    },
  },
};
