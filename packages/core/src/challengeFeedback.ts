/** M13.03: deterministic educational feedback, based on the canonical scoring engine.
 * No external service, storage, score penalty, or physical model duplication.
 * Text is authored for the Save the City rubric v1, not field design advice.
 */
import {scoreEngineeringChallenge, CHALLENGE_SCORING_VERSION} from './challengeScoring.ts';
import {getEngineeringChallenge, CHALLENGE_SCHEMA_VERSION, type ChallengeDecisions} from './engineeringChallenge.ts';

export const CHALLENGE_FEEDBACK_VERSION = 1 as const;
export type HintLevel = 0 | 1 | 2 | 3;
type Score = ReturnType<typeof scoreEngineeringChallenge>;
type Goal = Score['evaluation']['goals'][number];
export type FeedbackItem = {
  id: string; status: Goal['status']; label: string; unit: string;
  actual: number | null; target: number; margin: number | null;
  explanation: string;
};

function validateHintLevel(value: unknown): HintLevel {
  if (value !== 0 && value !== 1 && value !== 2 && value !== 3) throw new RangeError('Hint level must be 0, 1, 2, or 3');
  return value;
}

const concept: Record<string,string> = {
  'landfill-share': 'Recycling removes material before composting. Composting acts on the remaining waste, not on the original total.',
  'landfill-utilization': 'With density, cover and geometry fixed, depositing less waste reduces occupied airspace and capacity utilization.',
  'compost-feed': 'Compost feed depends on both the residual waste after recycling and the fraction sent to composting.',
};
function describeGoal(goal: Goal): FeedbackItem {
  const principle = concept[goal.id];
  if (!principle) throw new RangeError(`No feedback rule for goal ${goal.id}`);
  const explanation = goal.status === 'unavailable' ? 'This result is unavailable; the objective cannot be confirmed.' :
    goal.status === 'met' ? `The training limit is satisfied. ${principle}` :
    `The training limit is exceeded. ${principle}`;
  return {id:goal.id, label:goal.label, unit:goal.unit, status:goal.status,
    actual:goal.value, target:goal.target, margin:goal.margin, explanation};
}

function conceptHint(score: Score): string {
  if (score.evaluation.unavailableGoals > 0) return 'An unavailable result cannot establish compliance. Review the inputs and model warnings before submitting.';
  if (score.passed) return 'All mandatory limits are satisfied. Extra points reward lower landfill share and spare compost feed capacity within this training rubric.';
  const unmet = score.evaluation.goals.filter(g=>g.status==='not-met');
  return unmet.some(g=>g.id==='compost-feed') ?
    'A higher composting fraction can divert waste from landfill but can also overload the compost facility. Recycling upstream reduces the residual load.' :
    'A lower final landfill share reduces occupied airspace under the fixed geometry, density, and cover assumptions.';
}
function directionHint(score: Score): string {
  const d=score.evaluation.decisions;
  const [r,c]=getEngineeringChallenge(score.challengeId).decisions;
  const compostOver=score.evaluation.goals.some(g=>g.id==='compost-feed'&&g.status==='not-met');
  if(score.evaluation.unavailableGoals>0)return 'Check the model warning and restore valid inputs; do not assume that missing values equal zero.';
  if(score.score===score.maximumPoints)return 'No score improvement is required. Try explaining why your choices satisfy each objective.';
  if(compostOver){
    if(d.recyclingPercent<r.max)return 'Try increasing recycling first. This reduces both compost feed and landfill demand with composting held fixed. Recheck all three goals.';
    return 'Try reducing composting within its allowed range. This reduces feed but increases landfill demand, so recheck all three goals.';
  }
  if(!score.passed){
    if(d.recyclingPercent<r.max)return 'Try increasing recycling while holding composting fixed, then recheck landfill share, utilization and compost feed.';
    if(d.compostingPercent<c.max)return 'Try increasing composting while holding recycling fixed. Check whether the additional compost feed stays within its limit.';
    return 'Reconsider both decisions within their allowed bounds and check every mandatory goal.';
  }
  if(d.recyclingPercent<r.max)return 'Try increasing recycling to gain landfill diversion and compost feed headroom. Keep all mandatory goals satisfied.';
  if(d.compostingPercent<c.max)return 'Try a higher composting fraction to improve landfill diversion. Monitor compost feed and its headroom bonus.';
  return 'Review the quality bonus benchmarks and compare another valid solution.';
}

/** Level 3 only. Search canonical integer decisions by Manhattan distance from the
 * current attempt. At the first distance with an eligible candidate, prefer the
 * highest displayed score, then lexicographically smaller decisions (stable tie).
 * A failed attempt needs a passing example; a passed attempt needs a strictly
 * higher displayed score. No search for unavailable results or a perfect score.
 */
function findWorkedExample(score: Score) {
  if(score.evaluation.unavailableGoals>0||score.score===score.maximumPoints)return null;
  const current=score.evaluation.decisions;
  const [r,c]=getEngineeringChallenge(score.challengeId).decisions;
  const candidates:{decisions:ChallengeDecisions;distance:number}[]=[];
  for(let rv=r.min;rv<=r.max;rv+=r.step){
    for(let cv=c.min;cv<=c.max;cv+=c.step){
      const distance=Math.abs(rv-current.recyclingPercent)+Math.abs(cv-current.compostingPercent);
      if(distance>0)candidates.push({decisions:{recyclingPercent:rv,compostingPercent:cv},distance});
    }
  }
  candidates.sort((a,b)=>a.distance-b.distance||a.decisions.recyclingPercent-b.decisions.recyclingPercent||a.decisions.compostingPercent-b.decisions.compostingPercent);
  let best:Score|null=null;
  let bestDistance:number|null=null;
  for(const candidate of candidates){
    if(bestDistance!==null&&candidate.distance>bestDistance)break;
    const next=scoreEngineeringChallenge(score.challengeId,candidate.decisions);
    if(!next.passed||(score.passed&&next.score<=score.score))continue;
    if(best===null||next.score>best.score){best=next;bestDistance=candidate.distance;}
  }
  if(best===null||bestDistance===null)return null;
  return {decisions:{...best.evaluation.decisions},distancePercentagePoints:bestDistance,
    score:best.score,stars:best.stars,passed:best.passed,
    goals:best.evaluation.goals.map(g=>({id:g.id,actual:g.value,target:g.target,unit:g.unit,status:g.status})),
    explanation:score.passed ? 'This nearby verified example earns a higher training score while meeting every mandatory objective.' :
      'This nearby verified example meets every mandatory objective. It is not necessarily the highest-scoring or only valid solution.'};
}

/** Always evaluates validated decisions itself: no caller-supplied scores or metrics. */
export function getChallengeFeedback(id: string, decisions: unknown, hintLevel: unknown=0) {
  const level=validateHintLevel(hintLevel);
  const score=scoreEngineeringChallenge(id,decisions);
  if(score.challengeId!=='save-the-city'||score.challengeSchemaVersion!==CHALLENGE_SCHEMA_VERSION||score.scoringVersion!==CHALLENGE_SCORING_VERSION){
    throw new RangeError('No feedback policy for this challenge version');
  }
  const goals=score.evaluation.goals.map(describeGoal);
  const hints:{level:1|2|3;title:string;message:string}[]=[];
  if(level>=1)hints.push({level:1,title:'Engineering concept',message:conceptHint(score)});
  if(level>=2)hints.push({level:2,title:'Suggested direction',message:directionHint(score)});
  const workedExample=level===3?findWorkedExample(score):null;
  if(level===3)hints.push({level:3,title:'Verified example',message:workedExample?.explanation??
    (score.score===score.maximumPoints?'You already achieved the maximum training score. No higher-scoring example is needed.':'No eligible example was found. Review the model results and decision constraints.')});
  return {feedbackVersion:CHALLENGE_FEEDBACK_VERSION,challengeId:score.challengeId,
    hintLevel:level,result:score,goals,hints,workedExample,
    summary:score.passed?'All mandatory objectives achieved.':`${score.evaluation.metGoals} of ${score.evaluation.totalGoals} mandatory objectives achieved.`,
    qualityFeedback:score.quality.map(q=>({id:q.id,label:q.label,points:q.points,maximumPoints:q.maximumPoints,
      actual:q.value,unit:q.unit,eligible:q.eligible,fullBonusAt:q.fullBonusAt,
      explanation:!q.eligible?'Quality points are locked until all mandatory objectives are met.':q.points===q.maximumPoints?'Full bonus achieved.':'Lower values up to the stated full-bonus benchmark can improve this training bonus.'})),
    assumptions:['Hints never alter the submitted decisions, score, or active city scenario.',
      'Worked examples use the same fixed engineering basis and educational bounds; they are not field recommendations.',
      'Distance is the sum of absolute percentage-point changes in the two allowed decisions. No cost or whole-system environmental optimization is implied.']};
}
