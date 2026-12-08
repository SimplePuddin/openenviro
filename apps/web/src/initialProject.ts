/** Small startup adapter; validation and guided editing remain in their lazy modules. */
import {DEFAULT_SYNTHETIC_PROFILE,teachingProjectDraft,completeProjectDraftScenario} from '../../../packages/core/src/projectTemplateBase.ts'
import {PROJECT_PARAMETER_KEYS,type ProjectParameter} from '../../../packages/core/src/projectContracts.ts'
export function initialDemoDraft(){return teachingProjectDraft(DEFAULT_SYNTHETIC_PROFILE,'synthetic-start-medium')}
export function initialDemoScenario(){const d=initialDemoDraft(),values=Object.fromEntries(PROJECT_PARAMETER_KEYS.map(k=>[k,d.parameters[k].value])) as Record<ProjectParameter,number>;return completeProjectDraftScenario(d,values,PROJECT_PARAMETER_KEYS)}
