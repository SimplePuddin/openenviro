/** M13.04: unified Academy catalog. The M13.01-03 single-mission APIs stay compatible.
 * All physical results come from the existing engines; mission limits are training assumptions.
 * This module has no React state, storage, or network access.
 */
import {getEngineeringChallenge, validateChallengeDecisions} from './engineeringChallenge.ts';
import {scoreEngineeringChallenge, getChallengeScoringPolicy, type ChallengeStars, type ChallengeGrade} from './challengeScoring.ts';
import {getChallengeFeedback, type HintLevel} from './challengeFeedback.ts';
import {calculateCityScenario, sakaryaCityScenario} from './cityScenario.ts';
import {compareFleetNetwork, SAKARYA_FLEET_ZONES, SAKARYA_FLEET_ASSUMPTIONS} from './fleetComparison.ts';
import {calculateCompostMix, sakaryaCompostFeed, sakaryaWoodChips} from './compostMix.ts';
import {calculateLandfillGeometry} from './landfillGeometry.ts';
import {calculateLandfillCapacitySchedule} from './landfillCapacity.ts';
import {sakaryaLandfillScenario} from './landfillScenario.ts';
import {calculateGasScenario, sakaryaGasDefaults} from './gasScenario.ts';
import {evaluateComparisonScenario} from './scenarioComparison.ts';

export const ACADEMY_CATALOG_VERSION = 1 as const;
export type AcademyMissionId = 'save-the-city'|'optimize-the-fleet'|'master-the-compost'|'landfill-architect'|'methane-to-megawatts'|'circular-city';
export type AcademyDecisions = Record<string,number>;
export type AcademyMetric = {value:number|null; label:string; unit:string};
export type AcademyDecision = {key:string;label:string;unit:string;min:number;max:number;step:number;initial:number};
export type AcademyGoal = {id:string;label:string;metric:string;operator:'at-most'|'at-least';target:number;unit:string;explanation:string};
export type AcademyBonus = {id:string;label:string;metric:string;unit:string;zeroBonusAt:number;fullBonusAt:number;maximumPoints:number};
export type AcademyMission = {id:AcademyMissionId; title:string; difficulty:'beginner'|'intermediate'|'advanced'|'expert'; description:string;decisions:AcademyDecision[];goals:AcademyGoal[];bonuses:AcademyBonus[];assumptions:string[];concept:string;direction:string;example:AcademyDecisions};
const ids:readonly AcademyMissionId[]=['save-the-city','optimize-the-fleet','master-the-compost','landfill-architect','methane-to-megawatts','circular-city'];
const training='All limits, decision ranges and score benchmarks are educational, not measured capacities, permits, safety approvals or cost estimates.';
const dec=(key:string,label:string,unit:string,min:number,max:number,step:number,initial:number):AcademyDecision=>({key,label,unit,min,max,step,initial});
const goal=(id:string,label:string,metric:string,operator:AcademyGoal['operator'],target:number,unit:string,explanation:string):AcademyGoal=>({id,label,metric,operator,target,unit,explanation});
const bonus=(id:string,label:string,metric:string,unit:string,zeroBonusAt:number,fullBonusAt:number,maximumPoints:number):AcademyBonus=>({id,label,metric,unit,zeroBonusAt,fullBonusAt,maximumPoints});
const m=(value:number|null,label:string,unit:string):AcademyMetric=>({value,label,unit});

/** Fresh definitions prevent accidental mutation of the authoritative rules. */
export function getAcademyMission(id:string):AcademyMission {
  switch(id){
    case 'save-the-city': {
      const d=getEngineeringChallenge(id),p=getChallengeScoringPolicy(id);
      return {id,title:d.title,difficulty:d.difficulty,description:d.description,decisions:d.decisions.map(x=>({...x})),
        goals:d.goals.map(g=>({...g,explanation:'Recycling and residual composting determine the planned waste flows.'})),bonuses:p.quality.map(q=>({...q})),assumptions:[...d.assumptions],concept:'Recycling precedes composting.',direction:'Check all three waste-flow limits.',example:{recyclingPercent:55,compostingPercent:65}};
    }
    case 'optimize-the-fleet': return {id,title:'Optimize the Fleet',difficulty:'intermediate',description:'Serve the fixed 2060 city collection load using an SCS and transfer fleet while limiting trucks, route distance and vehicle size.',
      decisions:[dec('vehicleVolume','SCS vehicle body volume','m3',16,24,2,16),dec('compactionTenths','Compaction factor (tenths; 20 = 2.0)','tenths',15,30,5,15)],
      goals:[goal('fleet-count','Total vehicles','vehicles','at-most',245,'vehicles','The SCS and transfer fleets must both serve their assigned mass; the model rounds vehicle counts upward.'),goal('fleet-distance','Daily modeled route distance','routeKm','at-most',28000,'km/day','More bins per feasible trip can reduce haul trips; the payload and time constraints still apply.'),goal('fleet-size','Vehicle body volume limit','vehicleVolume','at-most',22,'m3','Larger bodies are not always useful when weight or shift time limits loading.')],
      bonuses:[bonus('small-body','Smaller body volume','vehicleVolume','m3',22,16,20),bonus('compaction','Lower compaction requirement','compactionTenths','tenths',30,20,20)],assumptions:[training,'Fixed 2060 total MSW collection load; all three reference zones, transfer vehicles, 8-hour shift and 10 t SCS payload limit are retained. No real road/access or labor assessment.'],concept:'Trip capacity is limited by volume, payload and time, not volume alone.',direction:'Try varying body volume and compaction together; compare the total network distance and count.',example:{vehicleVolume:16,compactionTenths:25}};
    case 'master-the-compost': return {id,title:'Master the Compost',difficulty:'intermediate',description:'Condition the fixed reference compost feed with wood chips and water to reach moisture and C/N targets without overloading the mixer.',
      decisions:[dec('woodTonnes','Wood chips','t/day',0,200,10,0),dec('waterTonnes','Added water','t/day',0,60,10,0)],
      goals:[goal('moisture-min','Minimum wet-basis moisture','moisture','at-least',54,'%','Wood chips reduce moisture; water increases it.'),goal('moisture-max','Maximum wet-basis moisture','moisture','at-most',56,'%','Moisture must remain within both training limits.'),goal('cn-min','Minimum dry-basis C/N','cn','at-least',29,'ratio','Carbon and nitrogen are summed on the dry basis; added water does not change C/N.'),goal('cn-max','Maximum dry-basis C/N','cn','at-most',32,'ratio','Excess wood chips can raise C/N beyond the target.'),goal('mixer-load','Maximum conditioned feed','mixMass','at-most',940,'t/day','External wood chips and added water increase the wet mass handled by the facility.')],
      bonuses:[bonus('wood-saving','Less wood addition','woodTonnes','t/day',150,110,25),bonus('water-saving','Less added water','waterTonnes','t/day',40,0,15)],assumptions:[training,'Fixed Sakarya 2060 reference residual composition and compost feed. Wood and pure water are external inputs. Initial mixing only; no biological reaction, pathogen or compost quality certification.'],concept:'Wet-basis moisture and dry-basis C/N respond differently to amendments.',direction:'Adjust wood first to improve C/N; use water only if the mixture becomes too dry. Recheck mixer load.',example:{woodTonnes:110,waterTonnes:0}};
    case 'landfill-architect': return {id,title:'Landfill Architect',difficulty:'advanced',description:'Fit the fixed 30-year waste schedule and 20% reserve into a constrained conceptual mound site.',
      decisions:[dec('baseWidth','Base width','m',550,750,25,600),dec('height','Mound height','m',15,30,5,20)],
      goals:[goal('reserve','Capacity relative to target airspace','targetCoverage','at-least',100,'%','Target airspace includes the 20% design reserve above occupied waste and cover.'),goal('site','Total site area','siteHa','at-most',85,'ha','Total land includes the fixed support-area allowance.'),goal('height','Height constraint','height','at-most',25,'m','Height is an educational planning limit, not a geotechnical stability assessment.')],
      bonuses:[bonus('land-saving','Smaller total site','siteHa','ha',85,75,35),bonus('height-saving','Lower mound','height','m',25,20,5)],assumptions:[training,'Fixed 1,000 m length, 3H:1V slope, 25% support area, reference density and cover. Gas and stress tests are not part of this exercise; no stability or permit assessment.'],concept:'Height and base area change usable volume together; side slopes reduce upper cross-sections.',direction:'Compare capacity against target airspace, not just occupied volume. Try increasing height within the limit before consuming more land.',example:{baseWidth:600,height:25}};
    case 'methane-to-megawatts': return {id,title:'Methane to Megawatts',difficulty:'advanced',description:'Recover electricity and limit atmospheric methane from the fixed Sakarya landfill schedule with a limited generator size.',
      decisions:[dec('collectionPercent','Effective gas collection','%',50,90,5,50),dec('generatorMW','Installed generator','MW',2,5,0.5,2)],
      goals:[goal('electricity','Cumulative net electricity','electricityGWh','at-least',900,'GWh','Collected methane, engine availability and nameplate power jointly limit electricity.'),goal('methane','Cumulative atmospheric methane','emittedTonnes','at-most',150000,'t CH4','Uncollected methane, cover oxidation and final engine/flare slip determine atmospheric methane.'),goal('nameplate','Generator size limit','generatorMW','at-most',4.5,'MW','Unused collected gas is routed to the modeled flare; nameplate power alone does not guarantee energy.')],
      bonuses:[bonus('methane-saving','Lower methane emissions','emittedTonnes','t CH4',150000,110000,25),bonus('generator-saving','Smaller generator','generatorMW','MW',4.5,3,15)],assumptions:[training,'Fixed Sakarya waste, L0, k, gas composition, collection period 2035-2080, simulation 2031-2110 and other M11 gas/energy assumptions. Sufficient flare capacity assumed. No equipment design or financial feasibility.'],concept:'Gas collection affects both emissions and usable fuel; larger generators may become fuel limited.',direction:'Increase effective collection and compare several generator sizes; keep the methane and nameplate limits satisfied.',example:{collectionPercent:90,generatorMW:3}};
    case 'circular-city': return {id,title:'Circular City',difficulty:'expert',description:'Balance waste diversion, compost feed and downstream methane while managing compost rejects in a fixed city.',
      decisions:[dec('recyclingPercent','Recycling of generated waste','%',30,65,5,30),dec('compostingPercent','Composting of residual waste','%',50,75,5,50),dec('rejectPercent','Compost rejects','%',0,15,5,15)],
      goals:[goal('disposal','Final landfill share','landfillShare','at-most',15,'%','Compost rejects return to landfill; the final share includes them.'),goal('feed-min','Minimum compost feed','dailyCompostFeed','at-least',600,'t/day','High upstream recycling can leave insufficient residual feed for the training target.'),goal('feed-max','Maximum compost feed','dailyCompostFeed','at-most',750,'t/day','Do not overload the modeled compost pathway.'),goal('methane','Cumulative atmospheric methane','emittedMethane','at-most',75000,'t CH4','Modeled landfill emissions depend on planned annual disposed mass and fixed gas assumptions.')],
      bonuses:[bonus('landfill-saving','Lower landfill share','landfillShare','%',15,10,25),bonus('reject-saving','Lower reject fraction','rejectPercent','%',15,0,15)],assumptions:[training,'Fixed city, 2031-2060 acceptance and 2031-2110 gas horizon. Reject fraction is an illustrative process-performance decision, not a guaranteed achievable plant setting. Fixed reference gas chemistry and geometry. Not a whole-system LCA.'],concept:'Upstream recycling, composting and rejects interact; reducing one stream can constrain another.',direction:'Keep compost feed within both limits while reducing rejects and final landfill share. Check downstream methane too.',example:{recyclingPercent:60,compostingPercent:75,rejectPercent:0}};
    default: throw new RangeError('Unknown Academy mission');
  }
}
export function listAcademyMissions(){return ids.map(getAcademyMission);}
export function createAcademyDraft(id:string):AcademyDecisions{return Object.fromEntries(getAcademyMission(id).decisions.map(d=>[d.key,d.initial]));}
export function validateAcademyDecisions(id:string,value:unknown):AcademyDecisions {
  const mission=getAcademyMission(id);
  if(id==='save-the-city')return validateChallengeDecisions(id,value);
  if(typeof value!=='object'||value===null||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw new TypeError('Decisions must be a plain object');
  const obj=value as Record<string,unknown>, keys=Object.keys(obj);
  if(keys.length!==mission.decisions.length||keys.some(k=>!mission.decisions.some(d=>d.key===k)))throw new TypeError('Missing or unknown decision fields');
  return Object.fromEntries(mission.decisions.map(d=>{
    const v=obj[d.key];
    if(!Object.prototype.hasOwnProperty.call(obj,d.key)||typeof v!=='number'||!Number.isFinite(v)||v<d.min||v>d.max||!Number.isInteger((v-d.min)/d.step))throw new RangeError(`Invalid decision: ${d.key}`);
    return [d.key,v];
  }));
}
function evaluateMetrics(id:AcademyMissionId,d:AcademyDecisions):Record<string,AcademyMetric>{
  const city=calculateCityScenario(sakaryaCityScenario());
  switch(id){
    case 'optimize-the-fleet': {
      const a=SAKARYA_FLEET_ASSUMPTIONS;
      const result=compareFleetNetwork(city.design.dailyGenerated,SAKARYA_FLEET_ZONES,{...a,scs:{...a.scs,vehicleVolume:d.vehicleVolume,compactionFactor:d.compactionTenths/10}});
      const r=result.scs;
      return {vehicles:m(r.feasible?r.total.vehicles:null,'Total SCS and transfer vehicles','vehicles'),routeKm:m(r.feasible?r.total.routeKm:null,'Daily network route distance','km/day'),trips:m(r.feasible?r.total.trips:null,'Daily trips','trips/day'),vehicleVolume:m(d.vehicleVolume,'Body volume','m3'),compactionTenths:m(d.compactionTenths,'Compaction factor (tenths)','tenths'),collectionLoad:m(city.design.dailyGenerated,'Daily collection load','t/day')};
    }
    case 'master-the-compost': {
      const r=calculateCompostMix([...sakaryaCompostFeed(city.design.dailyCompostFeed),sakaryaWoodChips(d.woodTonnes),{name:'Water',wetMass:d.waterTonnes,moistureFraction:1,carbonFraction:0,nitrogenFraction:0}]);
      return {moisture:m(r.moistureFraction===null?null:r.moistureFraction*100,'Wet-basis moisture','%'),cn:m(r.carbonNitrogenRatio,'Dry-basis C/N','ratio'),mixMass:m(r.totalWetMass,'Conditioned wet feed','t/day'),woodTonnes:m(d.woodTonnes,'Wood chips','t/day'),waterTonnes:m(d.waterTonnes,'Added water','t/day'),massBalanceError:m(r.massBalanceError,'Mix mass balance error','t/day')};
    }
    case 'landfill-architect': {
      const ref=sakaryaLandfillScenario();
      const g=calculateLandfillGeometry({...ref.geometry,baseLength:1000,baseWidth:d.baseWidth,height:d.height});
      const c=calculateLandfillCapacitySchedule(city.schedule.rows.map(r=>({year:r.year,annualLandfill:r.annualLandfill,compactedDensity:ref.compactedDensity,coverFractionOfWasteVolume:ref.coverFraction})),{reserveFraction:ref.reserveFraction,availableAirspace:g.grossVolume});
      return {targetCoverage:m(g.grossVolume/c.targetAirspace*100,'Capacity / target airspace','%'),siteHa:m(g.totalSiteArea/10000,'Total site area','ha'),height:m(d.height,'Mound height','m'),grossVolume:m(g.grossVolume,'Available airspace','m3'),targetAirspace:m(c.targetAirspace,'Target airspace','m3'),occupiedVolume:m(c.occupiedVolume,'Occupied airspace','m3')};
    }
    case 'methane-to-megawatts': {
      const ref=sakaryaGasDefaults();
      const r=calculateGasScenario({...ref,waste:city.labInputs.gas.waste,management:{...ref.management,collectionFraction:d.collectionPercent/100},energy:{...ref.energy,installedCapacityKW:d.generatorMW*1000}});
      return {electricityGWh:m(r.energy.totals.netElectricityMWh/1000,'Cumulative net electricity','GWh'),emittedTonnes:m(r.climate.totals.emittedMethaneTonnes,'Cumulative atmospheric methane','t CH4'),generatorMW:m(d.generatorMW,'Installed capacity','MW'),climateBenefit:m(r.climate.totals.netClimateBenefitTCO2e,'Modeled climate benefit','tCO2e'),peakGas:m(r.gas.peak?.totalGasVolume??0,'Peak generated gas','m3/year')};
    }
    case 'circular-city': {
      const s=sakaryaCityScenario();
      const r=evaluateComparisonScenario({...s,projection:{...s.projection,recyclingFraction:d.recyclingPercent/100,compostFractionOfResidual:d.compostingPercent/100,compostRejectFraction:d.rejectPercent/100}}).metrics;
      return {landfillShare:m(r.landfillShare,'Final landfill share','%'),dailyCompostFeed:m(r.dailyCompostFeed,'Daily compost feed','t/day'),emittedMethane:m(r.emittedMethane,'Cumulative atmospheric methane','t CH4'),rejectPercent:m(d.rejectPercent,'Compost rejects','%'),totalLandfill:m(r.totalLandfill,'Lifetime deposited mass','t'),totalCompostRejects:m(r.totalCompostRejects,'Lifetime compost rejects','t')};
    }
    default: throw new RangeError('Use the original challenge engine for Save the City');
  }
}
export type AcademyGoalResult=AcademyGoal&{actual:number|null;status:'met'|'not-met'|'unavailable';margin:number|null;points:number;maximumPoints:number};
export type AcademyBonusResult=AcademyBonus&{actual:number|null;points:number;eligible:boolean};
export type AcademyResult={catalogVersion:typeof ACADEMY_CATALOG_VERSION;missionId:AcademyMissionId;decisions:AcademyDecisions;metrics:Record<string,AcademyMetric>;goals:AcademyGoalResult[];bonuses:AcademyBonusResult[];metGoals:number;totalGoals:number;passed:boolean;score:number;stars:ChallengeStars;grade:ChallengeGrade;assumptions:string[]};
const grade=(stars:ChallengeStars):ChallengeGrade=>stars===3?'excellence':stars===2?'advanced':stars===1?'completed':'incomplete';
function ratio(value:number|null,zero:number,full:number){if(value===null||!Number.isFinite(value))return 0;const r=(value-zero)/(full-zero);return r>=1-1e-12?1:r<=1e-12?0:Math.max(0,Math.min(1,r));}
/** Single entry point for all six missions. No caller-supplied scores or metrics. */
export function evaluateAcademyMission(id:string,value:unknown):AcademyResult {
  const mission=getAcademyMission(id),decisions=validateAcademyDecisions(id,value);
  if(id==='save-the-city'){
    const r=scoreEngineeringChallenge(id,decisions);
    const metrics:Record<string,AcademyMetric>={};
    for(const g of mission.goals)metrics[g.metric]=m(r.evaluation.metrics[g.metric as keyof typeof r.evaluation.metrics],g.label,g.unit);
    for(const q of r.quality)metrics[q.metric]=m(q.value,q.label,q.unit);
    return {catalogVersion:ACADEMY_CATALOG_VERSION,missionId:mission.id,decisions,metrics,goals:mission.goals.map((g,i)=>({...g,actual:r.evaluation.goals[i].value,status:r.evaluation.goals[i].status,margin:r.evaluation.goals[i].margin,points:r.objectives[i].points,maximumPoints:r.objectives[i].maximumPoints})),bonuses:r.quality.map(q=>({...q,actual:q.value})),metGoals:r.evaluation.metGoals,totalGoals:r.evaluation.totalGoals,passed:r.passed,score:r.score,stars:r.stars,grade:r.grade,assumptions:[...mission.assumptions]};
  }
  const metrics=evaluateMetrics(mission.id,decisions);
  const goals:AcademyGoalResult[]=mission.goals.map(g=>{
    const v=metrics[g.metric]?.value??null,actual=v!==null&&Number.isFinite(v)?v:null;
    const margin=actual===null?null:g.operator==='at-most'?g.target-actual:actual-g.target;
    const tolerance=1e-10*Math.max(1,Math.abs(g.target));
    const status=margin===null?'unavailable':margin>=-tolerance?'met':'not-met';
    const maximumPoints=60/mission.goals.length;
    return {...g,actual,margin:margin!==null&&Math.abs(margin)<=tolerance?0:margin,status,maximumPoints,points:status==='met'?maximumPoints:0};
  });
  const metGoals=goals.filter(g=>g.status==='met').length,passed=metGoals===goals.length;
  const bonuses=mission.bonuses.map(q=>{const actual=metrics[q.metric]?.value??null;return {...q,actual,eligible:passed,points:passed?q.maximumPoints*ratio(actual,q.zeroBonusAt,q.fullBonusAt):0};});
  const raw=Math.min(100,60*metGoals/goals.length+bonuses.reduce((s,q)=>s+q.points,0));
  const score=Math.floor(raw*100)/100;
  const stars:ChallengeStars=!passed?0:score>=90?3:score>=75?2:1;
  return {catalogVersion:ACADEMY_CATALOG_VERSION,missionId:mission.id,decisions,metrics,goals,bonuses,metGoals,totalGoals:goals.length,passed,score,stars,grade:grade(stars),assumptions:[...mission.assumptions]};
}
/** Other missions use a fixed verified example, not the original nearest-solution search. */
export function getAcademyFeedback(id:string,value:unknown,hintLevel:HintLevel=0){
  if(![0,1,2,3].includes(hintLevel))throw new RangeError('Hint level must be 0 to 3');
  const mission=getAcademyMission(id),result=evaluateAcademyMission(id,value);
  if(id==='save-the-city'){
    const r=getChallengeFeedback(id,value,hintLevel);
    return {result,hintLevel,goals:r.goals.map(g=>({id:g.id,explanation:g.explanation})),hints:r.hints,workedExample:r.workedExample===null?null:evaluateAcademyMission(id,r.workedExample.decisions)};
  }
  const hints:{level:1|2|3;title:string;message:string}[]=[];
  if(hintLevel>=1)hints.push({level:1,title:'Engineering concept',message:mission.concept});
  if(hintLevel>=2)hints.push({level:2,title:'Suggested direction',message:mission.direction});
  const workedExample=hintLevel===3&&result.score<100?evaluateAcademyMission(id,mission.example):null;
  if(workedExample&&!workedExample.passed)throw new Error('Catalog example no longer satisfies the mission');
  if(hintLevel===3)hints.push({level:3,title:'Verified example',message:workedExample?'A verified passing alternative, not necessarily closer to your decisions or higher scoring. Compare its engineering trade-offs.':'Maximum score achieved; explain the constraints and trade-offs.'});
  return {result,hintLevel,goals:result.goals.map(g=>({id:g.id,explanation:`${g.status==='met'?'Training target satisfied.':g.status==='unavailable'?'Result unavailable.':'Training target not satisfied.'} ${g.explanation}`})),hints,workedExample};
}
