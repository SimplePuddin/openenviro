import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useOpenEnviroLanguage } from '../i18n/languageStore'
import { activeWorkspaceLink, workspaceCopy, workspaceGroups, workspaceLinks, type WorkspaceIcon } from '../workspaceNavigation'

const paths: Record<WorkspaceIcon, string> = {
  overview:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  scenario:'M8 3v18 M16 3v18 M3 7h10 M11 16h10 M5 5v4 M19 14v4',
  library:'M3 5h18v15H3z M3 9h18 M9 13h6 M7 2v3 M17 2v3',
  population:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M16 4a4 4 0 0 1 0 8 M20 21v-2a4 4 0 0 0-3-3.8 M10 3a4 4 0 1 0 0 8a4 4 0 0 0 0-8z',
  waste:'M3 6h18 M8 6V3h8v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
  composition:'M12 3v9h9 A9 9 0 1 1 12 3z M15 2a9 9 0 0 1 7 7h-7z',
  fleet:'M3 5h11v12H3z M14 9h4l3 4v4h-7 M6 17a2 2 0 1 0 4 0 M15 17a2 2 0 1 0 4 0',
  compost:'M20 4C8 3 3 8 5 15c2 6 15 5 15-11z M3 21L16 9',
  landfill:'M2 19l6-9 4 5 4-10 6 14z M2 22h20',
  gas:'M12 2c3 5 6 7 6 12a6 6 0 0 1-12 0c0-3 2-6 3-7 0 3 2 4 3 4z M12 14c-3 3-2 5 0 5s3-2 0-5z',
  mrf:'M3 4h18l-6 7v5l-6 4v-9z M3 22h18',
  ad:'M5 9a7 7 0 0 1 14 0v11H5z M12 2v4 M8 13h8 M8 17h8',
  water:'M12 2C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-13z M8 15c0 2 1 3 3 3',
  academy:'M2 9l10-6 10 6-10 6z M6 12v6l6 3 6-3v-6 M22 9v8',
}
function Glyph({name}:{name:WorkspaceIcon}) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>
}
export default function WorkspaceNavigation({connected,onNavigate}:{connected:boolean;onNavigate?:(href:string)=>boolean}) {
  const language = useOpenEnviroLanguage(), t = workspaceCopy[language]
  const [expanded,setExpanded] = useState(false)
  const [query,setQuery] = useState('')
  const [hash,setHash] = useState(() => window.location.hash)
  const toggle = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const links = workspaceLinks(language,connected,query)
  const current = activeWorkspaceLink(hash,connected)
  useEffect(() => {
    const update = () => setHash(window.location.hash)
    window.addEventListener('hashchange',update)
    window.addEventListener('popstate',update)
    return () => {window.removeEventListener('hashchange',update);window.removeEventListener('popstate',update)}
  },[])
  function go(href:string) {
    if (onNavigate?.(href)) {setHash(href);setExpanded(false);setQuery('');return true}
    const target = document.getElementById(href.slice(1))
    if (!target || !target.getClientRects().length) return false
    // Native fragment history remains available; focus moves to the actual lab, not to a hidden menu.
    if (window.location.hash!==href) {window.history.pushState(null,'',href);window.dispatchEvent(new Event('hashchange'))}
    setHash(href)
    setExpanded(false)
    setQuery('')
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex','-1')
    window.requestAnimationFrame(() => {
      target.focus({preventScroll:true})
      target.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
    })
    return true
  }
  function navigate(event:MouseEvent<HTMLAnchorElement>,href:string) {
    if (event.button!==0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (go(href)) event.preventDefault()
  }
  return <aside className="oe-workspace-sidebar" aria-label={t.navigation}>
    <button ref={toggle} type="button" className="oe-menu-toggle" aria-expanded={expanded} aria-controls="oe-workspace-nav-body" onClick={()=>setExpanded(old=>!old)}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>{t.menu}</span><span aria-hidden="true">{expanded?'−':'+'}</span></button>
    <div id="oe-workspace-nav-body" className="oe-sidebar-inner" data-expanded={expanded} onKeyDown={event=>{if(event.key==='Escape'&&expanded){setExpanded(false);toggle.current?.focus()}}}>
      <div className="oe-sidebar-mode"><span className="oe-mode-dot" aria-hidden="true"/><div><small>{t.mode}</small><strong>{connected?t.connected:t.independent}</strong></div></div>
      <div className="oe-tool-search"><label htmlFor="oe-tool-query">{t.search}</label><div className="oe-search-field"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg><input ref={search} id="oe-tool-query" type="search" autoComplete="off" value={query} placeholder={t.search} onChange={event=>setQuery(event.target.value)} onKeyDown={event=>{if(event.key==='Enter'&&links.length===1&&go(links[0].href))event.preventDefault()}} />{query&&<button type="button" aria-label={t.clear} onClick={()=>{setQuery('');search.current?.focus()}}>×</button>}</div></div>
      <nav aria-label={t.navigation}>
        {query.trim()&&<p role="status" className="oe-search-status">{t.results}: {links.length}</p>}
        {links.length===0&&<p className="oe-no-tools">{t.empty}</p>}
        {workspaceGroups.map(group=>{const entries=links.filter(item=>item.group===group);return entries.length>0&&<div className="oe-nav-group" key={group}><h2>{t[group]}</h2><ul>{entries.map(item=><li key={item.id}><a href={item.href} data-oe-nav={item.id} aria-current={current===item.id?'location':undefined} onClick={event=>navigate(event,item.href)}><Glyph name={item.icon}/><span>{item.title}</span><span className="oe-nav-chevron" aria-hidden="true">›</span></a></li>)}</ul></div>})}
      </nav>
      <a data-oe-studios-link href={`${import.meta.env.BASE_URL}studios/`} target="_blank" rel="noopener noreferrer" className="oe-source-link"><span>{language === "tr" ? "Karar stüdyoları (çevrimiçi)" : language === "de" ? "Entscheidungsstudios (online)" : "Decision studios (online)"}</span><span aria-hidden="true">↗</span></a>
      <a href="https://github.com/SimplePuddin/openenviro" className="oe-source-link"><span>GitHub</span><span aria-hidden="true">↗</span></a>
    </div>
  </aside>
}
