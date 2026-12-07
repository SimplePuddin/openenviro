import {useEffect,useState} from 'react'
import {useOpenEnviroLanguage} from '../i18n/languageStore'
import type {CityScenario} from '../../../../packages/core/src/cityScenario'
import {isShareFragment,makeShareURL,readShareText,SHARE_LIMIT} from '../scenarioShare'
import './scenarioShare.css'
const copy={
 en:{title:'Share a city scenario',warning:'A link contains the complete city input snapshot, including its name and provenance note. It is not encrypted. Anyone with the link can read it. It excludes saved library records, lab drafts, training history and calculated outputs. Use JSON for long links.',applied:'Create applied-scenario link',saved:'Create selected-record link',generated:'Generated link (select and copy)',copy:'Copy link',copied:'Link copied.',paste:'Paste a link from this application or a share fragment',preview:'Preview link',incoming:'Incoming scenario — not applied or saved',save:'Save as a new local copy',dismiss:'Dismiss preview',invalid:'Invalid, oversized or incompatible scenario link.',savedNote:'Saved as a new record. Load it from the library to apply it.',unavailable:'Cannot create a share link here; use JSON export.',manual:'Copy the selected text manually.',dirty:'Unapplied edits are excluded.',review:'Review every input before saving. Saving does not change the active scenario.'},
 tr:{title:'Şehir senaryosunu paylaş',warning:'Bağlantı şehir girdilerinin tamamını, adını ve kaynak notunu içerir. Şifrelenmez; bağlantıya sahip herkes okuyabilir. Kayıtlı kütüphane, laboratuvar taslakları, eğitim geçmişi ve hesap sonuçları dahil değildir. Uzun bağlantılar için JSON kullan.',applied:'Uygulanan senaryo bağlantısı oluştur',saved:'Seçili kayıt bağlantısı oluştur',generated:'Oluşturulan bağlantı (seç ve kopyala)',copy:'Bağlantıyı kopyala',copied:'Bağlantı kopyalandı.',paste:'Bu uygulamadan bir bağlantı veya paylaşım parçası yapıştır',preview:'Bağlantıyı önizle',incoming:'Gelen senaryo — uygulanmadı veya kaydedilmedi',save:'Yeni yerel kopya olarak kaydet',dismiss:'Önizlemeyi kapat',invalid:'Geçersiz, fazla uzun veya uyumsuz senaryo bağlantısı.',savedNote:'Yeni kayıt oluşturuldu. Uygulamak için kütüphaneden yükle.',unavailable:'Bağlantı oluşturulamadı; JSON çıktısını kullan.',manual:'Seçili metni elle kopyala.',dirty:'Uygulanmamış değişiklikler dahil değildir.',review:'Kaydetmeden önce tüm girdileri incele. Kaydetmek etkin senaryoyu değiştirmez.'},
 de:{title:'Stadtszenario teilen',warning:'Der Link enthält alle Stadteingaben, den Namen und den Herkunftshinweis. Er ist nicht verschlüsselt. Jeder mit dem Link kann ihn lesen. Bibliothek, Laborentwürfe, Lernverlauf und Berechnungsergebnisse sind ausgeschlossen. Für lange Links JSON verwenden.',applied:'Link für aktives Szenario erstellen',saved:'Link für ausgewählten Datensatz erstellen',generated:'Erstellter Link (auswählen und kopieren)',copy:'Link kopieren',copied:'Link kopiert.',paste:'Link dieser Anwendung oder Freigabefragment einfügen',preview:'Link prüfen',incoming:'Empfangenes Szenario — nicht angewendet oder gespeichert',save:'Als neue lokale Kopie speichern',dismiss:'Vorschau schließen',invalid:'Ungültiger, zu langer oder inkompatibler Szenariolink.',savedNote:'Als neuer Datensatz gespeichert. Zum Anwenden aus der Bibliothek laden.',unavailable:'Link nicht verfügbar; JSON-Export verwenden.',manual:'Ausgewählten Text manuell kopieren.',dirty:'Nicht angewendete Änderungen sind ausgeschlossen.',review:'Vor dem Speichern alle Eingaben prüfen. Das aktive Szenario bleibt unverändert.'}
} as const
function incomingFromHash(){
 const hash=window.location.hash
 if(!isShareFragment(hash))return {incoming:null,invalid:false}
 try{return {incoming:readShareText(hash,window.location.href),invalid:false}}catch{return {incoming:null,invalid:true}}
}
export default function ScenarioSharePanel({scenario,selected,dirty,locked,onSave}:{scenario:CityScenario;selected:CityScenario|null;dirty:boolean;locked:boolean;onSave:(incoming:CityScenario)=>boolean}){
 const lang=useOpenEnviroLanguage(),t=copy[lang]
 const [generated,setGenerated]=useState<{value:string;source:CityScenario}|null>(null)
 const [initial]=useState(incomingFromHash)
 const [draft,setDraft]=useState(''),[incoming,setIncoming]=useState<CityScenario|null>(initial.incoming)
 const [opened,setOpened]=useState(()=>isShareFragment(window.location.hash))
 const [message,setMessage]=useState<keyof typeof copy.en|null>(null)
 const [invalid,setInvalid]=useState(initial.invalid)
 useEffect(()=>{
  let frame=0
  const reveal=()=>{window.cancelAnimationFrame(frame);frame=window.requestAnimationFrame(()=>{const panel=document.getElementById('oe-share-panel');if(panel?.getClientRects().length){panel.scrollIntoView({block:'start',behavior:'instant'});panel.querySelector('summary')?.focus({preventScroll:true})}})}
  const load=()=>{
   const hash=window.location.hash
   if(!isShareFragment(hash)){setIncoming(null);setInvalid(false);return}
   setOpened(true);setMessage(null);reveal()
   try{setIncoming(readShareText(hash,window.location.href));setInvalid(false)}catch{setIncoming(null);setInvalid(true)}
  }
  if(isShareFragment(window.location.hash))reveal()
  window.addEventListener('hashchange',load);window.addEventListener('popstate',load)
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener('hashchange',load);window.removeEventListener('popstate',load)}
 },[])
 const generate=(value:CityScenario)=>{setMessage(null);try{setGenerated({value:makeShareURL(window.location.href,value),source:value})}catch{setGenerated(null);setMessage('unavailable')}}
 // Generated links are immutable snapshots; do not silently relabel them as the current scenario.
 const preview=()=>{setMessage(null);try{setIncoming(readShareText(draft,window.location.href));setInvalid(false)}catch{setIncoming(null);setInvalid(true)}}
 const clearHash=()=>{if(isShareFragment(window.location.hash)){window.history.replaceState(window.history.state,'','#scenario-manager');window.dispatchEvent(new Event('hashchange'))}}
 const dismiss=()=>{setIncoming(null);setInvalid(false);setDraft('');setMessage(null);clearHash()}
 const save=()=>{if(incoming&&!locked&&onSave(incoming)){dismiss();setMessage('savedNote')}}
 const copyLink=async()=>{if(!generated)return;try{await navigator.clipboard.writeText(generated.value);setMessage('copied')}catch{document.getElementById('oe-share-generated')?.focus();(document.getElementById('oe-share-generated') as HTMLTextAreaElement|null)?.select();setMessage('manual')}}
 return <details id="oe-share-panel" className="oe-share-panel" open={opened} onToggle={e=>setOpened(e.currentTarget.open)}>
  <summary>{t.title}</summary><div className="oe-share-content"><p>{t.warning}</p>{dirty&&<p>{t.dirty}</p>}
  <div className="oe-share-actions"><button type="button" data-oe-share="generate" onClick={()=>generate(scenario)}>{t.applied}</button><button type="button" data-oe-share="generate-selected" disabled={!selected} onClick={()=>selected&&generate(selected)}>{t.saved}</button></div>
  {generated&&<div><label htmlFor="oe-share-generated">{t.generated} — {generated.source.name}</label><textarea id="oe-share-generated" readOnly value={generated.value} rows={3}/><button type="button" onClick={()=>void copyLink()}>{t.copy}</button></div>}
  <label htmlFor="oe-share-input">{t.paste}</label><textarea id="oe-share-input" rows={3} maxLength={SHARE_LIMIT+2048} value={draft} onChange={e=>{setDraft(e.target.value);setIncoming(null);setInvalid(false);setMessage(null)}}/>
  <div className="oe-share-actions"><button type="button" data-oe-share="preview" disabled={!draft.trim()} onClick={preview}>{t.preview}</button></div>
  {invalid&&<p role="alert" data-oe-share-error>{t.invalid}</p>}
  {(incoming||invalid)&&<div className="oe-share-preview">{incoming&&<><h4>{t.incoming}</h4><p>{t.review}</p><strong data-oe-share-name>{incoming.name}</strong><pre data-oe-share-json>{JSON.stringify(incoming,null,2)}</pre><button type="button" data-oe-share="save" disabled={locked} onClick={save}>{t.save}</button></>}<button type="button" data-oe-share="dismiss" onClick={dismiss}>{t.dismiss}</button></div>}
  {message&&<p role="status" data-oe-share-message>{t[message]}</p>}</div>
 </details>
}
