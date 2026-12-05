/** M13.02 - versioned, deterministic training scores over canonical challenge evaluations.
 * No caller-supplied metrics, storage, timers, attempt penalties, or physical equations.
 * Scores are educational rubric points, not costs, feasibility ratings, or LCA scores.
 */
import { CHALLENGE_SCHEMA_VERSION, evaluateEngineeringChallenge, getEngineeringChallenge } from './engineeringChallenge.ts';

export const CHALLENGE_SCORING_VERSION = 1 as const;
export type ChallengeStars = 0 | 1 | 2 | 3;
export type ChallengeGrade = 'incomplete' | 'completed' | 'advanced' | 'excellence';

/** Return a fresh policy; the training benchmarks are explicit, not field measurements. */
export function getChallengeScoringPolicy(id: string) {
  const challenge = getEngineeringChallenge(id);
  // Each future mission needs its own explicitly reviewed rubric.
  if (challenge.id !== 'save-the-city' || challenge.schemaVersion !== CHALLENGE_SCHEMA_VERSION) {
    throw new RangeError('No scoring policy for this challenge version');
  }
  return {
    version: CHALLENGE_SCORING_VERSION,
    challengeId: challenge.id,
    challengeSchemaVersion: challenge.schemaVersion,
    maximumPoints: 100,
    objectivePoints: 60,
    quality: [
      { id: 'landfill-headroom', label: 'Extra landfill diversion', metric: 'landfillShare' as const,
        unit: '%', zeroBonusAt: 20, fullBonusAt: 15.75, maximumPoints: 25 },
      { id: 'compost-headroom', label: 'Extra compost feed headroom', metric: 'dailyCompostFeed' as const,
        unit: 't/day', zeroBonusAt: 750, fullBonusAt: 650, maximumPoints: 15 },
    ],
    starThresholds: { one: 60, two: 75, three: 90 },
    assumptions: [
      'All mandatory goals must be satisfied before any quality bonus or star is awarded.',
      'The 15.75% landfill share is reachable within the allowed decision bounds.',
      'The 650 t/day full compost bonus benchmark is an illustrative training target, not measured plant capacity.',
      'A higher score reflects this mission rubric only, not total environmental or economic performance.',
      'Repeated attempts do not incur a penalty. No attempt history or progress is stored here.',
    ],
  };
}

function lowerIsBetter(value: number | null, zeroAt: number, fullAt: number): number {
  if (value === null || !Number.isFinite(value)) return 0;
  const ratio = (zeroAt - value) / (zeroAt - fullAt);
  // Snap only endpoint-scale floating-point noise, not rounded display values.
  if (ratio <= 1e-12) return 0;
  if (ratio >= 1 - 1e-12) return 1;
  return Math.max(0, Math.min(1, ratio));
}

/** Score only the canonical, validated engineering result. Extra caller fields are rejected
 * by the existing challenge validator; a caller cannot submit a fabricated score or metrics.
 */
export function scoreEngineeringChallenge(id: string, decisions: unknown) {
  const policy = getChallengeScoringPolicy(id);
  const evaluation = evaluateEngineeringChallenge(id, decisions);
  const passed = evaluation.passed && evaluation.unavailableGoals === 0 &&
    evaluation.totalGoals > 0 && evaluation.metGoals === evaluation.totalGoals;
  const objectives = evaluation.goals.map(goal => ({
    id: goal.id, label: goal.label, status: goal.status,
    maximumPoints: policy.objectivePoints / evaluation.totalGoals,
    points: goal.status === 'met' ? policy.objectivePoints / evaluation.totalGoals : 0,
  }));
  const objectivePoints = objectives.reduce((sum, goal) => sum + goal.points, 0);
  const quality = policy.quality.map(rule => ({ ...rule,
    value: evaluation.metrics[rule.metric],
    eligible: passed,
    points: passed ? rule.maximumPoints * lowerIsBetter(evaluation.metrics[rule.metric], rule.zeroBonusAt, rule.fullBonusAt) : 0,
  }));
  const qualityPoints = quality.reduce((sum, rule) => sum + rule.points, 0);
  const rawScore = Math.max(0, Math.min(policy.maximumPoints, objectivePoints + qualityPoints));
  // Truncate to two decimals; displayed scores never promote an attempt across a threshold.
  const score = Math.floor(rawScore * 100) / 100;
  const stars: ChallengeStars = !passed ? 0 : score >= policy.starThresholds.three ? 3 : score >= policy.starThresholds.two ? 2 : 1;
  const grade: ChallengeGrade = stars === 3 ? 'excellence' : stars === 2 ? 'advanced' : stars === 1 ? 'completed' : 'incomplete';
  return { scoringVersion: policy.version, challengeSchemaVersion: evaluation.schemaVersion,
    challengeId: evaluation.challengeId, passed, score, rawScore, maximumPoints: policy.maximumPoints,
    stars, grade, objectivePoints, qualityPoints, objectives, quality, evaluation,
    assumptions: [...policy.assumptions] };
}
