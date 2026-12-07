/** Narrow, versioned baseline design record. No gas, LCA, or professional design claims. */
import type { LandfillScenarioInput, calculateLandfillScenario } from './landfillScenario.ts';
import { LANDFILL_ENGINE_FINGERPRINT } from './landfillEngineIdentity.ts';
export const LIVE_LANDFILL_MODEL = 'landfill-planning-v1' as const;
export const LIVE_LANDFILL_SCOPE = 'Current effective landfill inputs and baseline occupied airspace, reserve, geometry and annual intake. Not the shared fixed-reference report. Stress inputs are recorded; stress/phase results, gas, economics and site validation are outside this export.';
export type LiveProjectionSource = 'manual' | 'waste-lab' | 'connected-city';
export type LandfillCalculation = ReturnType<typeof calculateLandfillScenario>;
/** Internal producer: pass the actual input and result from the same successful invocation. */
export function captureLiveLandfill(input: LandfillScenarioInput, result: LandfillCalculation, source: LiveProjectionSource) {
  if (!['manual','waste-lab','connected-city'].includes(source)) throw new RangeError('Unknown landfill projection source');
  const {capacity,waste,geometry,siteAreaAdequate,totalSiteArea}=result;
  const summary={totalLandfillMass:waste.totalLandfillMass,occupiedVolume:capacity.occupiedVolume,targetAirspace:capacity.targetAirspace,
    grossVolume:geometry?.grossVolume??0,capacityAdequate:capacity.capacityAdequate,targetAdequate:capacity.targetAdequate,
    totalSiteArea,siteAreaAdequate,occupiedAirspaceMargin:capacity.occupiedAirspaceMargin,targetAirspaceMargin:capacity.targetAirspaceMargin};
  const annual=capacity.rows.map(r=>({year:r.year,annualLandfill:r.annualLandfill,wasteVolume:r.wasteVolume,coverVolume:r.coverVolume,occupiedVolume:r.occupiedVolume,cumulativeOccupiedVolume:r.cumulativeOccupiedVolume}));
  const resolvedGeometry=geometry===null?null:{baseLength:geometry.baseLength,baseWidth:geometry.baseWidth,height:geometry.height,sideSlope:geometry.sideSlope,grossVolume:geometry.grossVolume};
  const record={kind:'openenviro-live-landfill-design' as const,schemaVersion:1 as const,modelVersion:LIVE_LANDFILL_MODEL,engineFingerprint:LANDFILL_ENGINE_FINGERPRINT,scope:LIVE_LANDFILL_SCOPE,
    projectionSource:source,input:structuredClone(input),summary,geometry:resolvedGeometry,annual,
    units:{mass:'metric tonnes',volume:'m3',area:'m2',density:'t/m3',fractions:'0-1 (cover and reserve are ratios of waste and occupied volume, respectively)'},
    limitations:['Conceptual screening only: no geotechnical stability, liner/final cover displacement, settlement, permitting or field validation.','A geometric capacity pass is not a reserve, land-area or phase adequacy certificate.','Inputs may include unverified historical, synthetic or user-supplied assumptions; no independent provenance verification is implied.']};
  // JSON must never turn non-finite engineering outputs into silent nulls.
  JSON.stringify(record,(_key,v:unknown)=>{if(typeof v==='number'&&!Number.isFinite(v))throw new RangeError('Non-finite live landfill record');return v;});
  return record;
}
export type LiveLandfillRecord=ReturnType<typeof captureLiveLandfill>;
