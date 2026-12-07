import {useEffect,useRef,useState} from 'react'
import {useOpenEnviroLanguage,oeLocale} from '../i18n/languageStore'
import type {LiveLandfillRecord} from '../../../../packages/core/src/liveLandfillRecord'
import {LANDFILL_SHARE_PREFIX,LANDFILL_SHARE_LIMIT,LIVE_RECORD_LIMIT,readLiveLandfillJson,readLandfillShareText,makeLandfillShareURL,type LandfillReplay} from '../../../../packages/core/src/liveLandfillReplay'
import {downloadLandfillSnapshot,type LandfillDownloadFormat} from '../landfillDownload'
import './landfillTransfer.css'
export default function LandfillTransfer({record}:{record:LiveLandfillRecord|null}){
  const lang=useOpenEnviroLanguage(),t=(en:string,tr:string,de:string)=>lang==='tr'?tr:lang==='de'?de:en
  const [draft,setDraft]=useState(''),[generated,setGenerated]=useState(''),[incoming,setIncoming]=useState<LandfillReplay|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[copyState,setCopyState]=useState<'idle'|'copied'|'manual'>('idle')
  const revision=useRef({value:0}),lock=useRef(false),output=useRef<HTMLTextAreaElement>(null)
  const value=(n:number)=>n.toLocaleString(oeLocale(),{maximumFractionDigits:3})
  const yes=(n:boolean|null)=>n===null?t('Not available','Mevcut değil','Nicht verfügbar'):n?t('Yes','Evet','Ja'):t('No','Hayır','Nein')
  useEffect(()=>{
    let frame=0
    const counter=revision.current
    const load=()=>{
      const hash=window.location.hash;if(!hash.startsWith(LANDFILL_SHARE_PREFIX))return
      ++counter.value;setIncoming(null);setError('')
      try{setIncoming(readLandfillShareText(hash,window.location.href))}catch(e){setError(e instanceof Error?e.message:String(e))}
      window.cancelAnimationFrame(frame);frame=window.requestAnimationFrame(()=>{const panel=document.getElementById('oe-landfill-transfer-title');if(panel?.getClientRects().length){panel.focus({preventScroll:true});panel.scrollIntoView({block:'start',behavior:'instant'})}})
    }
    load();window.addEventListener('hashchange',load);window.addEventListener('popstate',load)
    return()=>{++counter.value;window.cancelAnimationFrame(frame);window.removeEventListener('hashchange',load);window.removeEventListener('popstate',load)}
  },[])
  function previewLink(){++revision.current.value;setIncoming(null);setError('');try{setIncoming(readLandfillShareText(draft,window.location.href))}catch(e){setError(e instanceof Error?e.message:String(e))}}
  async function openFile(file:File|undefined){
    const request=++revision.current.value;setIncoming(null);setError('');if(!file)return
    try{if(file.size>LIVE_RECORD_LIMIT)throw new RangeError('Design JSON exceeds 512 KiB');const data=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());if(request===revision.current.value)setIncoming(readLiveLandfillJson(data))}
    catch(e){if(request===revision.current.value)setError(e instanceof Error?e.message:String(e))}
  }
  function generate(snapshot:LiveLandfillRecord){setGenerated('');setCopyState('idle');setError('');try{setGenerated(makeLandfillShareURL(window.location.href,snapshot))}catch(e){setError(e instanceof Error?e.message:String(e))}}
  async function copyLink(){try{await navigator.clipboard.writeText(generated);setCopyState('copied')}catch{output.current?.focus();output.current?.select();setCopyState('manual')}}
  async function download(type:LandfillDownloadFormat){
    if(!incoming||lock.current)return
    const snapshot=incoming.record;lock.current=true;setBusy(true);setError('')
    try{await downloadLandfillSnapshot(snapshot,type,'openenviro-replayed-landfill')}catch(e){setError(e instanceof Error?e.message:String(e))}
    finally{lock.current=false;setBusy(false)}
  }
  const r=incoming?.record
  return <section className="oe-landfill-transfer-panel" aria-labelledby="oe-landfill-transfer-title">
    <h4 id="oe-landfill-transfer-title" tabIndex={-1}>{t('Reproduce a landfill design','Depolama tasarımını yeniden üret','Deponieentwurf reproduzieren')}</h4>
    <p>{t('A link contains effective engineering inputs and a decision summary, not encryption or a signature. Anyone with the link can read the values. No library or other lab data is included by this feature.','Bağlantı etkin mühendislik girdilerini ve karar özetini taşır; şifreleme veya imza değildir. Bağlantıyı alan değerleri okuyabilir. Kütüphane ve diğer laboratuvar verileri aktarılmaz.','Ein Link enthält wirksame technische Eingaben und eine Entscheidungszusammenfassung, keine Verschlüsselung oder Signatur. Jeder mit dem Link kann die Werte lesen. Bibliothek und andere Labordaten sind ausgeschlossen.')}</p>
    <div className="lab-actions"><button type="button" disabled={!record} data-oe-landfill-create-link onClick={()=>{if(record)generate(record)}}>{t('Create current design link','Güncel tasarım bağlantısı oluştur','Aktuellen Entwurfslink erstellen')}</button></div>
    {generated&&<div><label htmlFor="oe-landfill-generated-link">{t('Snapshot link (generate again after edits)','Anlık kayıt bağlantısı (düzenlemeden sonra yeniden oluştur)','Momentaufnahme-Link (nach Änderungen neu erstellen)')}</label><textarea id="oe-landfill-generated-link" ref={output} rows={3} readOnly value={generated}/><div className="lab-actions"><button type="button" onClick={()=>{void copyLink()}}>{t('Copy link','Bağlantıyı kopyala','Link kopieren')}</button></div>{copyState!=='idle'&&<p role="status">{copyState==='copied'?t('Link copied.','Bağlantı kopyalandı.','Link kopiert.'):t('Copy the selected text manually.','Seçili metni elle kopyala.','Markierten Text manuell kopieren.')}</p>}</div>}
    <label htmlFor="oe-landfill-file">{t('Open a current-design JSON file (up to 512 KiB)','Güncel tasarım JSON dosyası aç (en çok 512 KiB)','Aktuelle Entwurfs-JSON öffnen (max. 512 KiB)')}</label><input type="file" id="oe-landfill-file" accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';void openFile(f)}}/>
    <label htmlFor="oe-landfill-link">{t('Paste a design link or fragment','Tasarım bağlantısını veya parçasını yapıştır','Entwurfslink oder Fragment einfügen')}</label><textarea id="oe-landfill-link" value={draft} rows={3} maxLength={LANDFILL_SHARE_LIMIT+2048} onChange={e=>setDraft(e.target.value)}/>
    <div className="lab-actions"><button type="button" data-oe-landfill-preview-link disabled={!draft.trim()} onClick={previewLink}>{t('Recalculate link','Bağlantıyı yeniden hesapla','Link neu berechnen')}</button></div>
    {error&&<p className="error-message" role="alert" data-oe-landfill-transfer-error>{error}</p>}
    {incoming&&r&&<div data-oe-landfill-replay="READY" data-oe-landfill-verification={incoming.verification} data-oe-landfill-match={incoming.numericMatch} aria-live="polite">
      <h4>{t('Recalculated design — read only','Yeniden hesaplanan tasarım — salt okunur','Neu berechneter Entwurf — schreibgeschützt')}</h4>
      <p>{t('No active inputs or saved scenarios were changed. Source denotes the original projection context; replay does not reconnect the live labs.','Etkin girdiler veya kayıtlı senaryolar değişmedi. Köken, önceki projeksiyon bağlamıdır; tekrar hesaplama canlı laboratuvarlara bağlanmaz.','Aktive Eingaben und gespeicherte Szenarien blieben unverändert. Herkunft bezeichnet den ursprünglichen Projektionskontext, ohne aktuelle Labore zu verbinden.')}</p>
      <p>{incoming.verification==='legacy-model-only'?t('Legacy record: no original source fingerprint. Model and results checked only.','Eski kayıt: özgün kaynak parmak izi yok. Yalnız model ve sonuçlar kontrol edildi.','Altbestand: kein ursprünglicher Quellfingerabdruck. Nur Modell und Ergebnisse geprüft.'):t('Engine source-set identity matches.','Motor kaynak kümesi kimliği eşleşiyor.','Identität des Engine-Quellsatzes stimmt überein.')} {incoming.numericMatch==='exact'?t('All transported result values match exactly.','Aktarılan bütün sonuç değerleri birebir eşleşiyor.','Alle übertragenen Ergebniswerte stimmen exakt überein.'):t('Numeric results match within the documented tolerance; all decisions match exactly.','Sonuçlar belgelenen sayısal tolerans içinde; tüm kararlar birebir aynı.','Numerische Ergebnisse innerhalb der dokumentierten Toleranz; alle Entscheidungen exakt gleich.')}</p>
      <p>{r.input.projection.startYear}–{r.input.projection.endYear} · {r.input.compactedDensity} t/m³ · {r.projectionSource}</p>
      <div className="lab-grid">
        <div className="lab-stat"><small>{t('Occupied airspace','Gereken hacim','Beanspruchtes Volumen')}</small><h3 data-oe-replay-occupied={r.summary.occupiedVolume}>{value(r.summary.occupiedVolume)} m³</h3></div>
        <div className="lab-stat"><small>{t('Gross capacity','Brüt kapasite','Bruttokapazität')}</small><h3 data-oe-replay-gross={r.summary.grossVolume}>{value(r.summary.grossVolume)} m³</h3></div>
        <div className="lab-stat"><small>{t('Geometric capacity adequate','Geometrik kapasite yeterli','Geometrische Kapazität ausreichend')}</small><h3 data-oe-replay-adequate={String(r.summary.capacityAdequate)}>{yes(r.summary.capacityAdequate)}</h3></div>
        <div className="lab-stat"><small>{t('Target reserve adequate','Hedef rezerv yeterli','Zielreserve ausreichend')}</small><h3 data-oe-replay-reserve={String(r.summary.targetAdequate)}>{yes(r.summary.targetAdequate)}</h3></div>
        <div className="lab-stat"><small>{t('Site area adequate','Saha alanı yeterli','Standortfläche ausreichend')}</small><h3>{yes(r.summary.siteAreaAdequate)}</h3></div>
        <div className="lab-stat"><small>{t('Total landfill mass','Toplam depolanan kütle','Gesamte Deponiemasse')}</small><h3>{value(r.summary.totalLandfillMass)} t</h3></div>
      </div>
      <details><summary>{t('Effective inputs and source identity','Etkin girdiler ve kaynak kimliği','Wirksame Eingaben und Quellidentität')}</summary><pre>{JSON.stringify({modelVersion:r.modelVersion,engineFingerprint:r.engineFingerprint,input:r.input,geometry:r.geometry},null,2)}</pre></details>
      <details><summary>{t('Annual baseline results','Yıllık temel sonuçlar','Jährliche Basisergebnisse')}</summary><div className="allocation-table-wrapper"><table className="allocation-table"><thead><tr><th scope="col">{t('Year','Yıl','Jahr')}</th><th scope="col">t</th><th scope="col">m³</th><th scope="col">{t('Cumulative m³','Kümülatif m³','Kumulativ m³')}</th></tr></thead><tbody>{r.annual.map(row=><tr key={row.year}><th scope="row">{row.year}</th><td>{value(row.annualLandfill)}</td><td>{value(row.occupiedVolume)}</td><td>{value(row.cumulativeOccupiedVolume)}</td></tr>)}</tbody></table></div></details>
      <p>{t('Conceptual screening only. No site validation, stress/phase results, gas or climate ranking.','Yalnız kavramsal ön değerlendirme. Saha doğrulaması, stres/faz sonucu, gaz veya iklim sıralaması yok.','Nur konzeptionelle Vorprüfung. Keine Standortvalidierung, Stress-/Phasenergebnisse, Gas- oder Klimarangfolge.')}</p>
      <div className="lab-actions">{(['json','html','xlsx'] as const).map(f=><button key={f} type="button" disabled={busy} data-oe-replay-download={f} onClick={()=>{void download(f)}}>{t('Download','İndir','Herunterladen')} {f.toUpperCase()}</button>)}<button type="button" data-oe-replay-link onClick={()=>generate(r)}>{t('Create replayed design link','Yeniden hesaplanan tasarım bağlantısı','Link für neu berechneten Entwurf')}</button><button type="button" data-oe-replay-dismiss onClick={()=>{++revision.current.value;setIncoming(null);setError('')}}>{t('Dismiss','Kapat','Schließen')}</button></div>
    </div>}
  </section>
}
