import { useEffect, useState } from 'react'
import { useOpenEnviroLanguage } from '../i18n/languageStore'

type Status = 'preparing' | 'ready' | 'waiting' | 'unavailable'
type InstallPrompt = Event & { prompt(): Promise<unknown>; userChoice: Promise<{outcome: string}> }
const copy = {
  en: {heading:'Offline application', preparing:'Preparing offline files…', ready:'Offline files are ready on this device.', waiting:'An update is ready. Save your scenario, close all OpenEnviro tabs and reopen to activate it.', unavailable:'Offline preparation is unavailable. Online calculations still work.', offline:'Offline connection.', online:'Online connection.', install:'Install OpenEnviro', instruction:'Use the browser menu to install this app if supported.'},
  tr: {heading:'Çevrimdışı uygulama', preparing:'Çevrimdışı dosyalar hazırlanıyor…', ready:'Çevrimdışı dosyalar bu cihazda hazır.', waiting:'Güncelleme hazır. Senaryonuzu kaydedin, tüm OpenEnviro sekmelerini kapatıp yeniden açın.', unavailable:'Çevrimdışı hazırlık kullanılamıyor. Çevrimiçi hesaplamalar çalışmaya devam eder.', offline:'İnternet bağlantısı yok.', online:'İnternet bağlantısı var.', install:'OpenEnviro’yu kur', instruction:'Destekleniyorsa tarayıcı menüsünden uygulamayı kurabilirsiniz.'},
  de: {heading:'Offline-Anwendung', preparing:'Offline-Dateien werden vorbereitet…', ready:'Offline-Dateien sind auf diesem Gerät bereit.', waiting:'Ein Update ist bereit. Speichern Sie Ihr Szenario, schließen Sie alle OpenEnviro-Tabs und öffnen Sie die App erneut.', unavailable:'Offline-Vorbereitung nicht verfügbar. Online-Berechnungen funktionieren weiterhin.', offline:'Keine Internetverbindung.', online:'Internetverbindung verfügbar.', install:'OpenEnviro installieren', instruction:'Installieren Sie die App über das Browsermenü, sofern unterstützt.'},
} as const
export default function OfflineStatus() {
  const language = useOpenEnviroLanguage()
  const t = copy[language] ?? copy.en
  const [status, setStatus] = useState<Status>('preparing')
  const [online, setOnline] = useState(() => navigator.onLine)
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  useEffect(() => {
    if (!import.meta.env.PROD) return
    let alive = true
    let reg: ServiceWorkerRegistration | undefined
    const cleanup: (() => void)[] = []
    const set = (next: Status) => { if (alive) setStatus(next) }
    const capture = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPrompt) }
    const installed = () => setPrompt(null)
    const connection = () => { setOnline(navigator.onLine); if (navigator.onLine && reg) void reg.update().catch(() => undefined) }
    window.addEventListener('online', connection)
    window.addEventListener('offline', connection)
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', installed)
    if (!('serviceWorker' in navigator) || !window.isSecureContext) {
      void Promise.resolve().then(() => set('unavailable'))
    } else {
      const sw = navigator.serviceWorker
      const refresh = () => {
        if (reg?.waiting && sw.controller) set('waiting')
        else if (sw.controller) set('ready')
      }
      sw.addEventListener('controllerchange', refresh)
      cleanup.push(() => sw.removeEventListener('controllerchange', refresh))
      const watch = (worker: ServiceWorker | null) => {
        if (!worker) return
        const change = () => {
          if (worker.state === 'redundant' && !sw.controller) set('unavailable')
          else refresh()
        }
        worker.addEventListener('statechange', change)
        cleanup.push(() => worker.removeEventListener('statechange', change))
      }
      const base = new URL(import.meta.env.BASE_URL, window.location.origin)
      void sw.register(new URL('sw.js', base), {scope: base.pathname, updateViaCache:'none'}).then(value => {
        if (!alive) return
        reg = value
        const update = () => watch(value.installing)
        value.addEventListener('updatefound', update)
        cleanup.push(() => value.removeEventListener('updatefound', update))
        watch(value.installing)
        refresh()
        void sw.ready.then(refresh)
      }).catch(() => set(sw.controller ? 'ready' : 'unavailable'))
    }
    return () => {
      alive = false
      for (const dispose of cleanup) dispose()
      window.removeEventListener('online', connection)
      window.removeEventListener('offline', connection)
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])
  if (!import.meta.env.PROD) return null
  const install = async () => {
    if (!prompt) return
    try { await prompt.prompt(); await prompt.userChoice } catch { /* browser cancelled */ }
    finally { setPrompt(null) }
  }
  return <aside className="oe-offline-panel" aria-label={t.heading}>
    <strong>{t.heading}</strong>
    <p id="oe-offline-status" role="status" data-state={status}>{t[status]} {online ? t.online : t.offline}</p>
    {prompt ? <button type="button" onClick={() => void install()}>{t.install}</button> : <p>{t.instruction}</p>}
  </aside>
}
