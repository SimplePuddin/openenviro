import type {TransportProject,TransportResult} from '../../../packages/core/src/transportProject.ts'
import type {TransportMode} from '../../../packages/core/src/transportRoutes.ts'
import {operationsLabel} from './operationsWorkspaceCopy.ts'
import {transportOwnLabel} from './transportWorkspaceCopy.ts'
export type TransportReviewRow={path:string;labels:string[];value:string|number|boolean|null;unit:string}
const units:Record<string,string>={dailyWaste:'t/day',nominalPayload:'t',utilization:'fraction',pickupMinutes:'min',unloadingMinutes:'min',loadingMinutes:'min',siteMinutes:'min',localDistanceKm:'km',localA:'h',localB:'h/km',haulOneWayKm:'km',haulA:'h',haulB:'h/km',shiftHours:'h/day',offRouteFraction:'fraction',depotMinutes:'min/day',containerVolume:'m3',looseDensity:'t/m3',vehicleVolume:'m3',compactionFactor:'ratio',maxPayload:'t',serviceMinutes:'min',betweenMinutes:'min',betweenDistanceKm:'km',kind:'category',stream:'category',share:'fraction',payload:'t',localHours:'h/trip',pickupHours:'h/trip',roundTripKm:'km/trip',haulHours:'h/trip',tripHours:'h/trip',availableHours:'h/day',requiredTrips:'trip/day',tripsPerVehicle:'trip/(vehicle day)',feasible:'boolean',requiredVehicles:'vehicle',capacityPerVehicle:'t/(vehicle day)',requiredRouteKmPerDay:'km/day',binVolume:'m3',binMass:'t',looseVehicleVolume:'m3',volumeLimit:'container/trip',massLimit:'container/trip',maxBins:'container/trip',requiredBins:'container/day',binsPerTrip:'container/trip',binsPerVehicle:'container/(vehicle day)',fullLoadVolume:'m3/trip',fullLoadMass:'t/trip',dailyRouteKm:'km/day',lastTripBins:'container'}
function rows(value:unknown,prefix:string,labels:string[]=[]):TransportReviewRow[]{
 if(value!==null&&typeof value==='object')return Object.entries(value).flatMap(([k,v])=>rows(v,prefix+'.'+k,[...labels,k]))
 const unit=units[labels.at(-1)!];if(!unit)throw new RangeError('Missing transport unit '+prefix)
 if(value!==null&&typeof value!=='number'&&typeof value!=='boolean'&&typeof value!=='string')throw new RangeError('Invalid transport leaf')
 return [{path:prefix,labels,value,unit}]
}
export function transportInputRows(document:TransportProject,mode:TransportMode){return rows(document.routes[mode],'routes.'+mode)}
export function transportResultRows(result:TransportResult,mode:TransportMode){return rows(result.routes[mode],'routes.'+mode)}
export function transportLabel(language:'en'|'tr'|'de',key:string){return transportOwnLabel(language,key)??operationsLabel(language,key)}
