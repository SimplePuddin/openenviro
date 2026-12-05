import { useEffect, useState } from 'react'
import { LANGUAGE_METADATA, SUPPORTED_LANGUAGES, translate } from '../../../../packages/core/src/i18n'
import { useOpenEnviroLanguage, setOpenEnviroLanguage } from './languageStore'
import './presentation.css'

export default function LanguagePicker() {
  const language = useOpenEnviroLanguage()
  const [failed, setFailed] = useState(false)
  useEffect(() => { document.documentElement.lang = language }, [language])
  return <div className="oe-language-control">
    <label htmlFor="oe-language-select">{translate(language, 'language.label')}</label>
    <select id="oe-language-select" value={language} onChange={event => setFailed(!setOpenEnviroLanguage(event.target.value))}>
      {SUPPORTED_LANGUAGES.map(code => <option key={code} value={code} lang={code}>{LANGUAGE_METADATA[code].nativeName}</option>)}
    </select>
    {failed && <small role="status">{translate(language, 'language.storageUnavailable')}</small>}
  </div>
}
