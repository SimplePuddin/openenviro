/** Full template menu is used only by the lazy guided workflow. */
import {DEFAULT_SYNTHETIC_PROFILE,teachingProjectDraft,type ProjectDraft} from './projectTemplateBase.ts';
export {blankProjectDraft,completeProjectDraftScenario} from './projectTemplateBase.ts';
export type {DraftValue,ProjectDraft} from './projectTemplateBase.ts';
const profileDefinitions=Object.freeze([
  Object.freeze({id:'rural',label:'Rural Community',population:5000,rate:.65,growth:0,recycling:.12,compost:.30,reject:.06}),
  Object.freeze({id:'small',label:'Small City',population:50000,rate:.8,growth:.005,recycling:.25,compost:.45,reject:.08}),
  DEFAULT_SYNTHETIC_PROFILE,
  Object.freeze({id:'large',label:'Large City',population:1000000,rate:1.2,growth:.015,recycling:.42,compost:.60,reject:.14}),
  Object.freeze({id:'metro',label:'Metropolitan Area',population:5000000,rate:1.35,growth:.02,recycling:.48,compost:.65,reject:.18}),
] as const);
export const SYNTHETIC_PROFILES=profileDefinitions;
export type SyntheticProfileId=typeof SYNTHETIC_PROFILES[number]['id'];
export function syntheticProjectDraft(profile:SyntheticProfileId,id:string):ProjectDraft {const p=profileDefinitions.find(v=>v.id===profile);if(!p)throw new RangeError('Unknown synthetic profile');return teachingProjectDraft(p,id)}
