import { useOpenEnviroLanguage } from '../i18n/languageStore'
import { canonicalDecimalDraft, displayDecimalDraft, parseCanonicalEngineeringNumber, decimalInputHint } from '../../../../packages/core/src/localizedNumber'

type Props = {
  id: string
  value: string
  onValueChange: (value: string) => void
  disabled?: boolean
  'aria-invalid'?: boolean
  'aria-label'?: string
  'aria-describedby'?: string
  'data-oe-project-field'?: string
}

/** Parent drafts remain canonical. Invalid text stays visible for correction. */
export default function LocalizedNumberInput(props: Props) {
  const language = useOpenEnviroLanguage()
  const hint = decimalInputHint(language)
  const invalid = props['aria-invalid'] || !Number.isFinite(parseCanonicalEngineeringNumber(props.value))
  return <input id={props.id} type="text" inputMode="decimal" autoComplete="off" spellCheck={false}
    disabled={props.disabled} aria-label={props['aria-label']} aria-invalid={invalid} aria-describedby={props['aria-describedby']} data-oe-project-field={props['data-oe-project-field']}
    aria-description={hint} title={hint} value={displayDecimalDraft(props.value, language)}
    onChange={event => props.onValueChange(canonicalDecimalDraft(event.target.value, language))} />
}

export function LocalizedNumberHint() {
  const language = useOpenEnviroLanguage()
  return <p className="lab-description">{decimalInputHint(language)}</p>
}
