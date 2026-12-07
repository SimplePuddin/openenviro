/** Keyboard behaviour of the read-only workspace launcher. No storage or calculation changes. */
export type Shortcut = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; repeat: boolean; defaultPrevented: boolean; isComposing: boolean }
export function launcherShortcut(event: Shortcut, editing: boolean, modalOpen: boolean): boolean {
  return !editing && !modalOpen && !event.defaultPrevented && !event.isComposing && !event.repeat &&
    (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k'
}
export function moveLauncherIndex(index: number, count: number, direction: -1 | 1): number {
  if (!Number.isSafeInteger(count) || count <= 0) return 0
  const start = Number.isSafeInteger(index) && index >= 0 && index < count ? index : 0
  return direction === 1 ? (start + 1) % count : (start + count - 1) % count
}
export function activeLauncherIndex(index: number, count: number): number {
  return Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(index) && index >= 0 && index < count ? index : 0
}
