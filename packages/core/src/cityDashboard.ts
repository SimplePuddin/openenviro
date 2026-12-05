/** Read-only projections of actual lab outputs. No new engineering equations. */
import type { CityWorkspaceState } from './cityWorkspace.ts';
import type { compareFleetNetwork } from './fleetComparison.ts';
import type { calculateCompostFacility } from './compostFacility.ts';
import type { calculateLandfillScenario } from './landfillScenario.ts';
import type { calculateGasScenario } from './gasScenario.ts';

export type DashboardMetrics = {
  fleet: { hcsVehicles: number | null; scsVehicles: number | null; hcsFeasible: boolean; scsFeasible: boolean; serviceLoad: number };
  compost: { areaHa: number; windrows: number; grossProduct: number };
  landfill: { occupiedM3: number; capacityM3: number; areaHa: number; reserve: number | null; adequate: boolean; targetAdequate: boolean; landAdequate: boolean | null };
  gas: { startYear: number; endYear: number; peakYear: number | null; peakGasM3: number; netElectricityMWh: number; emittedMethaneTonnes: number; climateBenefitTCO2e: number; plannedIntakeOnly: boolean; warnings: string[] };
};
export type DashboardKind = keyof DashboardMetrics;
export type DashboardReport<K extends DashboardKind = DashboardKind> = K extends DashboardKind
  ? { kind: K; status: 'ready'; metrics: DashboardMetrics[K] } | { kind: K; status: 'unavailable'; reason: string }
  : never;
export type DashboardReports = Partial<Record<DashboardKind, { workspace: CityWorkspaceState; report: DashboardReport; signature: string }>>;

export function fleetDashboardReport(r: ReturnType<typeof compareFleetNetwork> | null, error = ''): DashboardReport<'fleet'> {
  return r ? {kind:'fleet',status:'ready',metrics:{hcsVehicles:r.hcs.total.vehicles,scsVehicles:r.scs.total.vehicles,hcsFeasible:r.hcs.feasible,scsFeasible:r.scs.feasible,serviceLoad:r.dailyWaste}}
    : {kind:'fleet',status:'unavailable',reason:error || 'No valid fleet network result.'};
}
export function compostDashboardReport(r: ReturnType<typeof calculateCompostFacility> | null, error = ''): DashboardReport<'compost'> {
  return r ? {kind:'compost',status:'ready',metrics:{areaHa:r.totalAreaHa,windrows:r.totalWindrows,grossProduct:r.product.grossWetProduct}}
    : {kind:'compost',status:'unavailable',reason:error || 'No feasible compost facility result.'};
}
export function landfillDashboardReport(r: ReturnType<typeof calculateLandfillScenario> | null, error = ''): DashboardReport<'landfill'> {
  return r ? {kind:'landfill',status:'ready',metrics:{occupiedM3:r.capacity.occupiedVolume,capacityM3:r.capacity.availableAirspace ?? 0,areaHa:r.totalSiteArea/10000,reserve:r.capacity.actualReserveFraction,adequate:r.capacity.capacityAdequate===true,targetAdequate:r.capacity.targetAdequate===true,landAdequate:r.siteAreaAdequate}}
    : {kind:'landfill',status:'unavailable',reason:error || 'No valid landfill result.'};
}
export function gasDashboardReport(r: ReturnType<typeof calculateGasScenario> | null, capacityAdequate: boolean, error = ''): DashboardReport<'gas'> {
  return r ? {kind:'gas',status:'ready',metrics:{startYear:r.gas.startYear,endYear:r.gas.endYear,peakYear:r.gas.peak?.year ?? null,peakGasM3:r.gas.peak?.totalGasVolume ?? 0,netElectricityMWh:r.energy.totals.netElectricityMWh,emittedMethaneTonnes:r.climate.totals.emittedMethaneTonnes,climateBenefitTCO2e:r.climate.totals.netClimateBenefitTCO2e,plannedIntakeOnly:!capacityAdequate,warnings:[...r.warnings]}}
    : {kind:'gas',status:'unavailable',reason:error || 'No valid gas result.'};
}
/** Update only on changed output; prevent a publication/render feedback loop. */
export function publishDashboardReport(store: DashboardReports, workspace: CityWorkspaceState, report: DashboardReport): DashboardReports {
  if (workspace.mode !== 'connected') return store;
  const signature=JSON.stringify(report);
  const previous=store[report.kind];
  if (previous?.workspace === workspace && previous.signature === signature) return store;
  return {...store,[report.kind]:{workspace,report,signature}};
}
/** Workspace identity invalidates all previous results on Apply or mode changes. */
export function dashboardReport<K extends DashboardKind>(store: DashboardReports, workspace: CityWorkspaceState, kind: K): DashboardReport<K> | null {
  const entry=store[kind];
  if(workspace.mode!=='connected'||!entry||entry.workspace!==workspace||entry.report.kind!==kind) return null;
  return entry.report as DashboardReport<K>;
}
export function cityDashboardSummary(workspace: CityWorkspaceState) {
  const {scenario,design,schedule}=workspace.result;
  const destinations=[
    {key:'recycling',label:'Recycling',tonnesPerDay:design.dailyRecycled},
    {key:'compost',label:'Composting pathway, net of rejects',tonnesPerDay:design.dailyCompostRetained},
    {key:'landfill',label:'Landfill, including rejects',tonnesPerDay:design.dailyLandfill},
  ].map(item=>({...item,fraction:design.dailyGenerated>0?item.tonnesPerDay/design.dailyGenerated:0}));
  return {city:scenario.city, name:scenario.name, designYear:design.year, population:design.population, wasteRate:design.wasteRate,
    dailyGenerated:design.dailyGenerated, dailyCompostFeed:design.dailyCompostFeed,dailyCompostReject:design.dailyCompostReject,
    startYear:schedule.startYear,endYear:schedule.endYear,totalLandfillMass:schedule.totalLandfillMass,
    destinations, annual:schedule.rows, warnings:workspace.result.warnings};
}
