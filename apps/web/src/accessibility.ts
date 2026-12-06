/** Browser-facing helpers. No scientific model or persisted state changes. */
const COPY = Object.freeze({
  en: Object.freeze({ skipLabs: 'Skip to engineering labs' }),
  tr: Object.freeze({ skipLabs: 'Mühendislik laboratuvarlarına geç' }),
  de: Object.freeze({ skipLabs: 'Zu den Ingenieurlaboren springen' }),
})

export function accessibilityCopy(language: unknown): Readonly<{ skipLabs: string }> {
  return COPY[language === 'tr' ? 'tr' : language === 'de' ? 'de' : 'en']
}

export function preferredScrollBehavior(reducedMotion: boolean): ScrollBehavior {
  return reducedMotion ? 'instant' : 'smooth'
}

type NavigationTarget = Pick<HTMLElement, 'focus' | 'scrollIntoView'>

/** Focus the heading before scrolling; the next Tab continues into the lab links. */
export function focusNavigationTarget(target: NavigationTarget | null, reducedMotion: boolean): boolean {
  if (!target) return false
  target.focus({ preventScroll: true })
  target.scrollIntoView({ behavior: preferredScrollBehavior(reducedMotion), block: 'start' })
  return true
}

/** Same validation contract as the existing independent Waste Lab form. */
export function validWasteDraftNumber(value: string, integer: boolean): boolean {
  if (value.trim() === '') return false
  const parsed = Number(value)
  return parsed >= 0 && (integer ? Number.isSafeInteger(parsed) : Number.isFinite(parsed))
}
