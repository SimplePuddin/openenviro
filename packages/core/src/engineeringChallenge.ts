/** M13.01 - deterministic educational challenges over the existing M12 engines.
 * Only decisions listed by the challenge can change. No persistence, scoring,
 * timers, random numbers, or live lab state. Numeric decisions use whole percent.
 */
import { sakaryaCityScenario, type CityScenario } from './cityScenario.ts';
import { evaluateComparisonScenario, type ComparisonMetric } from './scenarioComparison.ts';

export const CHALLENGE_SCHEMA_VERSION = 1 as const;
export type ChallengeId = 'save-the-city';
export type CityDecisionKey = 'recyclingPercent' | 'compostingPercent';
export type ChallengeDecisions = Record<CityDecisionKey, number>;
export type ChallengeDecision = {
  key: CityDecisionKey; label: string; unit: '%'; min: number; max: number; step: 1; initial: number;
};
export type ChallengeGoal = {
  id: string; label: string; metric: ComparisonMetric; operator: 'at-most' | 'at-least'; target: number; unit: string;
};
export type ChallengeDefinition = {
  schemaVersion: typeof CHALLENGE_SCHEMA_VERSION;
  id: ChallengeId; title: string; description: string; difficulty: 'beginner';
  baseScenario: CityScenario; decisions: readonly ChallengeDecision[]; goals: readonly ChallengeGoal[];
  assumptions: readonly string[];
};

/** A fresh definition on every read prevents accidental mutation of the catalog. */
export function getEngineeringChallenge(id: string): ChallengeDefinition {
  if (id !== 'save-the-city') throw new RangeError('Unknown engineering challenge');
  return {
    schemaVersion: CHALLENGE_SCHEMA_VERSION, id,
    title: 'Save the City', difficulty: 'beginner',
    description: 'Reduce the planned landfill demand without exceeding the training compost feed limit. Keep the city, waste generation and engineering basis fixed.',
    baseScenario: sakaryaCityScenario(),
    decisions: [
      {key:'recyclingPercent', label:'Recycling of generated waste', unit:'%', min:30, max:55, step:1, initial:30},
      {key:'compostingPercent', label:'Composting of residual waste', unit:'%', min:50, max:65, step:1, initial:50},
    ],
    goals: [
      {id:'landfill-share', label:'Limit final landfill share', metric:'landfillShare', operator:'at-most', target:20, unit:'%'},
      {id:'landfill-utilization', label:'Limit fixed landfill utilization', metric:'capacityUtilization', operator:'at-most', target:50, unit:'%'},
      {id:'compost-feed', label:'Keep design-year compost feed within training limit', metric:'dailyCompostFeed', operator:'at-most', target:750, unit:'t/day'},
    ],
    assumptions: [
      'Fixed Sakarya reference population, growth, waste rate and operating years (2031-2060).',
      'Fixed M12.05 reference geometry, density, cover, gas and energy assumptions.',
      'Compost rejects remain at the reference value of zero; no detailed plant feasibility is implied.',
      'Decision bounds and the 750 t/day feed limit are illustrative educational constraints, not measured or permitted capacity.',
      'Landfill share and capacity utilization are related under fixed waste generation; they are not independent environmental impacts.',
      'This exercise is a planning model, not a whole-system life-cycle assessment.',
    ],
  };
}
export function listEngineeringChallenges(): ChallengeDefinition[] {
  return [getEngineeringChallenge('save-the-city')];
}
export function createChallengeDraft(id: string): ChallengeDecisions {
  const definition = getEngineeringChallenge(id);
  return Object.fromEntries(definition.decisions.map(d => [d.key, d.initial])) as ChallengeDecisions;
}

/** Accept decoded data, not an arbitrary scenario or caller-defined constraints. */
export function validateChallengeDecisions(id: string, value: unknown): ChallengeDecisions {
  const definition = getEngineeringChallenge(id);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new TypeError('Challenge decisions must be an object');
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new TypeError('Challenge decisions must be a plain object');
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== definition.decisions.length || keys.some(k => !definition.decisions.some(d => d.key === k))) {
    throw new TypeError('Challenge decisions contain missing or unknown fields');
  }
  const entries = definition.decisions.map(d => {
    if (!Object.prototype.hasOwnProperty.call(record,d.key)) throw new TypeError(`Missing ${d.key}`);
    const n = record[d.key];
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < d.min || n > d.max) {
      throw new RangeError(`${d.label} must be a whole percent between ${d.min} and ${d.max}`);
    }
    return [d.key, n] as const;
  });
  return Object.fromEntries(entries) as ChallengeDecisions;
}

/** Only allowed decisions are applied to a fresh canonical scenario. */
export function buildChallengeScenario(id: string, value: unknown): CityScenario {
  const definition = getEngineeringChallenge(id);
  const decisions = validateChallengeDecisions(id, value);
  return {
    ...definition.baseScenario,
    id: `academy-${definition.id}`,
    name: `${definition.title} - attempt`,
    projection: {...definition.baseScenario.projection,
      recyclingFraction:decisions.recyclingPercent/100,
      compostFractionOfResidual:decisions.compostingPercent/100},
    provenance: {origin:'user-defined', note:`OpenEnviro Academy ${definition.id} v${definition.schemaVersion}; illustrative educational scenario.`},
  };
}

export type GoalStatus = 'met' | 'not-met' | 'unavailable';
/** Tolerance only handles floating-point noise; never round display values before comparing. */
export function evaluateChallengeGoal(goal: ChallengeGoal, value: number | null) {
  if (!Number.isFinite(goal.target) || (goal.operator !== 'at-most' && goal.operator !== 'at-least')) throw new RangeError('Invalid challenge goal');
  if (value === null || !Number.isFinite(value)) return {...goal, value:null, status:'unavailable' as GoalStatus, margin:null};
  const margin = goal.operator === 'at-most' ? goal.target-value : value-goal.target;
  if (!Number.isFinite(margin)) return {...goal, value:null, status:'unavailable' as GoalStatus, margin:null};
  const tolerance = 1e-10*Math.max(1,Math.abs(goal.target));
  return {...goal, value, status:(margin >= -tolerance ? 'met' : 'not-met') as GoalStatus,
    margin:Math.abs(margin)<=tolerance?0:margin};
}

/** Results are deterministic and contain no UI state, score, or saved progress. */
export function evaluateEngineeringChallenge(id: string, value: unknown) {
  const definition = getEngineeringChallenge(id);
  const decisions = validateChallengeDecisions(id,value);
  const scenario = buildChallengeScenario(id,decisions);
  const baseline = evaluateComparisonScenario(definition.baseScenario);
  const attempt = evaluateComparisonScenario(scenario);
  const goals = definition.goals.map(g => evaluateChallengeGoal(g,attempt.metrics[g.metric]));
  const metGoals = goals.filter(g=>g.status==='met').length;
  const unavailableGoals = goals.filter(g=>g.status==='unavailable').length;
  return {
    schemaVersion: CHALLENGE_SCHEMA_VERSION, challengeId:definition.id, decisions, scenario:attempt.scenario,
    baselineMetrics:baseline.metrics, metrics:attempt.metrics, goals, metGoals, totalGoals:goals.length,
    unavailableGoals, passed:goals.length>0 && metGoals===goals.length,
    assumptions:[...definition.assumptions], warnings:[...attempt.warnings],
  };
}
