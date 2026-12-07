import { useCallback, useEffect, useRef, useState } from 'react'
import { useOpenEnviroLanguage } from '../i18n/languageStore'
import { workspaceCopy, workspaceLinks } from '../workspaceNavigation'
import { activeLauncherIndex, launcherShortcut, moveLauncherIndex } from '../workspaceLauncher'
import './workspaceLauncher.css'

const copy = {
  en: {
    launch: 'Find a tool', title: 'Workspace launcher', search: 'Search all tools', hint: 'Type a tool name or engineering keyword. Use the arrow keys and Enter, or choose a result.', close: 'Close launcher', empty: 'No matching tools. Try another search.', results: 'Matching tools', selected: 'Selected', guide: 'Getting started', intro: 'Choose how you want to work with OpenEnviro.', city: 'Model a city', cityText: 'Edit and apply a connected city scenario, then inspect the linked waste and infrastructure results.', independent: 'Explore individual models', independentText: 'Select Independent Labs in the city scenario to work with separate model inputs.', academy: 'Learn by doing', academyText: 'Practice with six engineering missions and see how choices affect results.', openCity: 'Open city scenario', openModels: 'Open model settings', openAcademy: 'Open Academy', safe: 'Your work and model limitations', safeText: 'Calculations run in your browser. Save applied city scenarios and export JSON backups from the scenario library; export Academy progress separately. Unsaved laboratory drafts are kept while navigating, not guaranteed after a reload. This alpha is a screening and education tool, not a certified engineering design.', library: 'Open scenario library', source: 'Source and documentation', releases: 'Published releases', issues: 'Report a problem',
  },
  tr: {
    launch: 'Araç bul', title: 'Çalışma alanı başlatıcısı', search: 'Tüm araçlarda ara', hint: 'Araç adı veya mühendislik terimi yazın. Ok tuşları ve Enter ile ya da bir sonuca tıklayarak açın.', close: 'Başlatıcıyı kapat', empty: 'Eşleşen araç yok. Başka bir arama deneyin.', results: 'Eşleşen araçlar', selected: 'Seçili', guide: 'Başlangıç rehberi', intro: 'OpenEnviro ile nasıl çalışmak istediğinizi seçin.', city: 'Bir şehri modelleyin', cityText: 'Bağlı şehir senaryosunu düzenleyip uygulayın; bağlantılı atık ve altyapı sonuçlarını inceleyin.', independent: 'Bağımsız modelleri keşfedin', independentText: 'Ayrı model girdileriyle çalışmak için şehir senaryosunda Bağımsız Laboratuvarlar seçeneğini kullanın.', academy: 'Uygulayarak öğrenin', academyText: 'Altı mühendislik görevini deneyin ve kararların sonuçlara etkisini görün.', openCity: 'Şehir senaryosunu aç', openModels: 'Model ayarlarını aç', openAcademy: 'Akademiyi aç', safe: 'Verileriniz ve model sınırları', safeText: 'Hesaplamalar tarayıcınızda yapılır. Uygulanan şehir senaryolarını kaydedin ve senaryo kütüphanesinden JSON yedeği alın; Akademi ilerlemesini ayrıca dışa aktarın. Kaydedilmemiş laboratuvar girdileri gezinirken korunur, sayfa yenilemesinden sonra korunması garanti edilmez. Bu alfa sürümü ön değerlendirme ve eğitim aracıdır; onaylı mühendislik projesi değildir.', library: 'Senaryo kütüphanesini aç', source: 'Kaynak kodu ve belgeler', releases: 'Yayımlanan sürümler', issues: 'Sorun bildir',
  },
  de: {
    launch: 'Werkzeug finden', title: 'Arbeitsbereich-Launcher', search: 'Alle Werkzeuge durchsuchen', hint: 'Geben Sie einen Werkzeugnamen oder Fachbegriff ein. Nutzen Sie Pfeiltasten und Enter oder wählen Sie ein Ergebnis.', close: 'Launcher schließen', empty: 'Keine passenden Werkzeuge. Versuchen Sie einen anderen Suchbegriff.', results: 'Passende Werkzeuge', selected: 'Ausgewählt', guide: 'Erste Schritte', intro: 'Wählen Sie, wie Sie mit OpenEnviro arbeiten möchten.', city: 'Eine Stadt modellieren', cityText: 'Bearbeiten und übernehmen Sie ein vernetztes Stadtszenario und prüfen Sie die verknüpften Abfall- und Infrastrukturergebnisse.', independent: 'Einzelne Modelle erkunden', independentText: 'Wählen Sie im Stadtszenario unabhängige Labore, um mit getrennten Modelleingaben zu arbeiten.', academy: 'Durch Anwendung lernen', academyText: 'Üben Sie mit sechs Ingenieurmissionen und sehen Sie die Auswirkungen Ihrer Entscheidungen.', openCity: 'Stadtszenario öffnen', openModels: 'Modelleinstellungen öffnen', openAcademy: 'Akademie öffnen', safe: 'Ihre Daten und Modellgrenzen', safeText: 'Berechnungen erfolgen im Browser. Speichern Sie übernommene Stadtszenarien und exportieren Sie JSON-Sicherungen aus der Szenariobibliothek; sichern Sie den Akademiefortschritt separat. Ungespeicherte Laboreingaben bleiben bei der Navigation erhalten, jedoch nicht garantiert nach einem Neuladen. Diese Alpha ist ein Screening- und Lernwerkzeug, kein zertifizierter Ingenieurentwurf.', library: 'Szenariobibliothek öffnen', source: 'Quellcode und Dokumentation', releases: 'Veröffentlichte Versionen', issues: 'Problem melden',
  },
} as const
const repository = 'https://github.com/SimplePuddin/openenviro'

/** Global keyboard launcher: native modal handles the focus trap and Escape. */
export default function WorkspaceLauncher({connected, onNavigate}: {connected: boolean; onNavigate: (href: string) => boolean}) {
  const language = useOpenEnviroLanguage(), t = copy[language], groups = workspaceCopy[language]
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const previous = useRef<HTMLElement | null>(null)
  const navigating = useRef(false)
  const links = workspaceLinks(language, connected, query)
  const selected = activeLauncherIndex(index, links.length)
  const show = useCallback(() => {
    const d = dialog.current
    if (!d || d.open || typeof d.showModal !== 'function' || document.querySelector('dialog[open]')) return false
    previous.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    navigating.current = false
    setQuery(''); setIndex(0)
    try { d.showModal() } catch { return false }
    window.requestAnimationFrame(() => { if (d.open) search.current?.focus() })
    return true
  }, [])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null
      const editing = !!target?.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"]')
      if (launcherShortcut(event, editing, !!document.querySelector('dialog[open]')) && show()) event.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [show])
  function close() { dialog.current?.close() }
  function restore() {
    if (navigating.current) { navigating.current = false; return }
    const target = previous.current?.isConnected && previous.current.getClientRects().length ? previous.current : trigger.current
    target?.focus({preventScroll: true})
  }
  function choose(href: string) {
    const target = document.getElementById(href.slice(1))
    if (!target) return
    navigating.current = true
    close()
    if (onNavigate(href)) return
    if (window.location.hash !== href) {
      window.history.pushState(null, '', href)
      window.dispatchEvent(new Event('hashchange'))
    }
    window.requestAnimationFrame(() => {
      if (!target.getClientRects().length) { trigger.current?.focus(); return }
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
      target.focus({preventScroll: true})
      target.scrollIntoView({block: 'start', behavior: 'instant'})
    })
  }
  return <>
    <button ref={trigger} type="button" className="oe-launch-trigger" data-oe-launcher-open aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={show}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
      <span>{t.launch}</span><kbd aria-hidden="true">Ctrl / ⌘ K</kbd>
    </button>
    <dialog ref={dialog} id="oe-launcher" className="oe-launch-dialog" aria-labelledby="oe-launch-title" onClose={restore}>
      <div className="oe-launch-heading"><h2 id="oe-launch-title">{t.title}</h2><button type="button" data-oe-launcher-close aria-label={t.close} onClick={close}>×</button></div>
      <label htmlFor="oe-launch-query">{t.search}</label>
      <input ref={search} id="oe-launch-query" type="search" autoComplete="off" aria-describedby="oe-launch-hint" value={query} onChange={e => {setQuery(e.target.value);setIndex(0)}} onKeyDown={e => {
        if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();setIndex(i => moveLauncherIndex(i, links.length, e.key === 'ArrowDown' ? 1 : -1))
          window.requestAnimationFrame(() => dialog.current?.querySelector('[data-oe-launch-active="true"]')?.scrollIntoView({block:'nearest',behavior:'instant'}))
        } else if (e.key === 'Enter' && links[selected]) {e.preventDefault();choose(links[selected].href)}
      }}/>
      <p id="oe-launch-hint" className="oe-launch-hint">{t.hint}</p>
      <p role="status" className="oe-launch-status">{t.results}: {links.length}{links[selected] ? ` · ${t.selected}: ${links[selected].title}` : ''}</p>
      {links.length === 0 ? <p className="oe-launch-empty">{t.empty}</p> : <ul className="oe-launch-results">{links.map((link,i) => <li key={link.id}><button type="button" data-oe-launch-target={link.id} data-oe-launch-active={i===selected} onClick={()=>choose(link.href)}><span><strong>{link.title}</strong><small>{groups[link.group]}</small></span><span aria-hidden="true">↗</span></button></li>)}</ul>}
    </dialog>
  </>
}

export function QuickStart({hidden}: {hidden: boolean}) {
  const t = copy[useOpenEnviroLanguage()]
  return <section className="oe-start" data-oe-page="overview" hidden={hidden} aria-labelledby="oe-start-title">
    <div className="oe-start-head"><div><p className="eyebrow">OPENENVIRO / START</p><h2 id="oe-start-title">{t.guide}</h2><p>{t.intro}</p></div></div>
    <div className="oe-start-grid">{[
      [t.city,t.cityText,t.openCity,'#city-scenario'],[t.independent,t.independentText,t.openModels,'#city-scenario'],[t.academy,t.academyText,t.openAcademy,'#engineering-academy'],
    ].map(([title,description,action,href],i)=><article key={title}><span className="oe-start-number" aria-hidden="true">0{i+1}</span><h3>{title}</h3><p>{description}</p><a href={href}>{action} <span aria-hidden="true">↗</span></a></article>)}</div>
    <details className="oe-start-details"><summary>{t.safe}</summary><p>{t.safeText}</p><a href="#scenario-manager">{t.library} <span aria-hidden="true">↗</span></a></details>
    <div className="oe-start-links"><a href={repository}>{t.source}</a><a href={`${repository}/releases`}>{t.releases}</a><a href={`${repository}/issues`}>{t.issues}</a></div>
  </section>
}
