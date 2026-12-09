/** V7 contains an unchanged material base and an explicitly optional unchanged water scope. */
import { parseMaterialProject, replayMaterialProject, type MaterialProject, type MaterialResult, type MaterialIssue } from './materialProject.ts';
import { parseWaterProject, replayWaterProject, type WaterProject, type WaterResult, type WaterIssue } from './waterProject.ts';
import { replayProjectDocument } from './projectReplay.ts';
import type { EngineeringProvenance } from './engineeringProject.ts';
import type { LandfillProjectionInput } from './landfillWaste.ts';
import { parseMrfSettings, replayMrfSettings, type MrfSettings, type MrfSettingsResult, type MrfIssue } from './mrfSettings.ts';
import { mrfFail, mrfObject, mrfText, mrfFiniteResult } from './mrfProjectValidation.ts';
import { MRF_PROJECT_MODEL_ID, MRF_PROJECT_MODEL_FINGERPRINT } from './mrfProjectIdentity.ts';
export { MRF_PROJECT_MODEL_ID, MRF_PROJECT_MODEL_FINGERPRINT, MRF_PROJECT_MODEL_SOURCES } from './mrfProjectIdentity.ts';
export * from './mrfSettings.ts';
export * from './mrfLandfillLink.ts';
export const MRF_SCOPE = 'connected-city-mrf-v1' as const;
export const MRF_PROVENANCE_GROUPS = ['mrf', 'revenue', 'landfill'] as const;
export type MrfProvenance = Record<typeof MRF_PROVENANCE_GROUPS[number], EngineeringProvenance>;
export type MrfProject = {
  kind: 'openenviro-mrf-project'; schemaVersion: 1;
  model: { id: typeof MRF_PROJECT_MODEL_ID; fingerprint: string };
  material: MaterialProject; water: WaterProject | null;
  mrf: MrfSettings; provenance: MrfProvenance;
};
export type MrfProjectIssue = { section: MrfIssue['section'] | MaterialIssue['section'] | WaterIssue['section']; code: MrfIssue['code'] | MaterialIssue['code'] | WaterIssue['code']; path?: string };
export type MrfProjectResult = MrfSettingsResult & {
  material: MaterialResult; water: WaterResult | null;
  designYear: number; representedDays: number;
  includedScopes: { material: true; water: boolean };
};
export type MrfReplay = {
  status: 'READY' | 'MISSING_INPUT' | 'INVALID'; issues: MrfProjectIssue[];
  scopes: { material: 'READY' | 'MISSING_INPUT' | 'INVALID'; water: 'EXCLUDED' | 'READY' | 'MISSING_INPUT' | 'INVALID'; mrf: 'READY' | 'MISSING_INPUT' | 'INVALID' };
  result: MrfProjectResult | null;
};
function provenance(value: unknown): EngineeringProvenance {
  const row = mrfObject(value, ['status', 'note'], 'MRF provenance');
  if (row.status !== 'SYNTHETIC' && row.status !== 'HISTORICAL_REFERENCE' && row.status !== 'EDITED_ASSUMPTIONS') return mrfFail('Unsupported source declaration');
  return { status: row.status, note: mrfText(row.note, 2000, 'Source declaration note') };
}
export function parseMrfProject(value: unknown): MrfProject {
  const row = mrfObject(value, ['kind', 'schemaVersion', 'model', 'material', 'water', 'mrf', 'provenance'], 'MRF project');
  if (row.kind !== 'openenviro-mrf-project' || row.schemaVersion !== 1) return mrfFail('Unsupported MRF document version');
  const model = mrfObject(row.model, ['id', 'fingerprint'], 'MRF project model');
  if (model.id !== MRF_PROJECT_MODEL_ID || model.fingerprint !== MRF_PROJECT_MODEL_FINGERPRINT) return mrfFail('Unsupported MRF project numerical identity');
  const material = parseMaterialProject(row.material), water = row.water === null ? null : parseWaterProject(row.water);
  // Both parsers reconstruct deterministic exact-key records before this comparison.
  if (water && JSON.stringify(water.material) !== JSON.stringify(material)) return mrfFail('Included water and MRF projects must share the same complete material base');
  const declarations = mrfObject(row.provenance, MRF_PROVENANCE_GROUPS, 'MRF provenance groups');
  return { kind: 'openenviro-mrf-project', schemaVersion: 1, model: { id: MRF_PROJECT_MODEL_ID, fingerprint: MRF_PROJECT_MODEL_FINGERPRINT },
    material, water, mrf: parseMrfSettings(row.mrf), provenance: { mrf: provenance(declarations.mrf), revenue: provenance(declarations.revenue), landfill: provenance(declarations.landfill) } };
}
export function createMrfProject(material: MaterialProject, water: WaterProject | null, settings: MrfSettings, declarations: MrfProvenance): MrfProject {
  return parseMrfProject({ kind: 'openenviro-mrf-project', schemaVersion: 1, model: { id: MRF_PROJECT_MODEL_ID, fingerprint: MRF_PROJECT_MODEL_FINGERPRINT }, material, water, mrf: settings, provenance: declarations });
}
/** Fresh calculation of every included scope. Numerical readiness of the live,
 * independent settings API does not certify an incomplete portable project. */
export function replayMrfProject(value: MrfProject): MrfReplay {
  const document = parseMrfProject(value), base = replayMaterialProject(document.material);
  const water = document.water ? replayWaterProject(document.water) : null;
  const engineering = document.material.transport.operations.engineering;
  const city = replayProjectDocument(engineering.project);
  const current = replayMrfSettings(document.mrf, {
    material: base.result, designYear: base.result?.designYear ?? null, representedDays: base.result?.representedDays ?? null,
    annual: city.status === 'READY' ? { material: { physical: document.material.physical, elemental: document.material.elemental, biodegradability: document.material.biodegradability }, projection: city.scenario!.projection as Required<LandfillProjectionInput>, landfill: engineering.landfill } : null,
  });
  const scopes: MrfReplay['scopes'] = { material: base.status, water: water?.status ?? 'EXCLUDED', mrf: current.status };
  const issues: MrfProjectIssue[] = [
    ...base.issues.map(issue => ({ ...issue, path: 'material' })),
    ...(water?.issues ?? []).map(issue => ({ ...issue, path: 'water' + (issue.path ? '.' + issue.path : '') })),
    ...current.issues.map(issue => ({ ...issue, path: 'mrf.' + issue.path })),
  ];
  if (Object.values(scopes).some(status => status === 'INVALID')) return { status: 'INVALID', scopes, issues, result: null };
  if (Object.values(scopes).some(status => status === 'MISSING_INPUT')) return { status: 'MISSING_INPUT', scopes, issues, result: null };
  const result: MrfProjectResult = { material: base.result!, water: water?.result ?? null,
    designYear: base.result!.designYear, representedDays: base.result!.representedDays,
    includedScopes: { material: true, water: document.water !== null }, ...current.result!,
    warnings: [...new Set([...base.result!.warnings, ...(water?.result?.warnings ?? []), ...current.result!.warnings])] };
  try { mrfFiniteResult(result); }
  catch { return { status: 'INVALID', scopes: { ...scopes, mrf: 'INVALID' }, issues: [{ section: 'mrf', code: 'CALCULATION', path: 'result' }], result: null }; }
  return { status: 'READY', scopes, issues, result };
}
