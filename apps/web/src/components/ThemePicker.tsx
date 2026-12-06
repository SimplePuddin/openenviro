import { useEffect, useState } from 'react'
import { useOpenEnviroLanguage } from '../i18n/languageStore'
import { readTheme, saveTheme, resolveTheme, themes, themeCopy, THEME_KEY } from '../themePreference'
function storage() { try { return window.localStorage } catch { return null } }
export default function ThemePicker() {
  const language = useOpenEnviroLanguage()
  const t = themeCopy[language]
  const [theme, setTheme] = useState(() => readTheme(storage()))
  const [failed, setFailed] = useState(false)
  useEffect(() => { document.documentElement.dataset.oeTheme = theme }, [theme])
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) { setTheme(readTheme(storage())); setFailed(false) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  return <div className="oe-theme-control">
    <label htmlFor="oe-theme-select">{t.label}</label>
    <select id="oe-theme-select" value={theme} onChange={event => {
      const next = resolveTheme(event.target.value)
      setTheme(next); setFailed(!saveTheme(storage(), next))
    }}>{themes.map(value => <option key={value} value={value}>{t[value]}</option>)}</select>
    {failed && <small role="status">{t.unavailable}</small>}
  </div>
}
