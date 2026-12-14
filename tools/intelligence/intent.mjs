/** Local bag-of-words multinomial naive Bayes. Small, transparent in-package training set. */
import {checkedDailyWaste} from '../../packages/core/src/checkedWaste.ts'
import {parseCanonicalEngineeringNumber} from '../../packages/core/src/localizedNumber.ts'
import {edit,proposal} from '../unified/session.mjs'
import {compute,compare,exact,check,registry} from '../unified/engine.ts'
import {serializeProjectJson as canonical} from '../../packages/core/src/projectArchiveFormat.ts'
import {parseProjectDocument} from '../../packages/core/src/projectSchema.ts'

const samples={
 waste:['daily waste generation for people population kg person day','how much rubbish will the city generate','kişi nüfus günlük atık miktarı ne kadar çöp üretir','kentte kişi başına atık hesapla','abfall pro einwohner und tag berechnen','wie viel müll entsteht täglich personen'],
 compare:['compare recycling compost alternative waste facilities','change recovery fraction compare landfill diversion','geri dönüşüm kompost alternatifleri karşılaştır depolama','ayırma ve kompost seçeneklerini kıyasla','recycling kompost restmüll alternativen vergleichen','vergleiche anlagen und kompostierung'],
 explain:['explain recycling fraction meaning definition','what does this parameter mean','geri dönüşüm oranı nedir açıkla','parametre ne demek','was bedeutet die recyclingquote','erkläre diesen parameter'],
 project:['replay current project annual results city','calculate this project report','mevcut projeyi yeniden hesapla yıllık sonuçlar','kent projesi rapor','projekt erneut berechnen jahresergebnis','aktuelles projekt ergebnisse']
}
samples.facility=['which facility has the lowest cost investment','emission greenhouse energy facility design','en düşük maliyetli tesis seçeneği','hangi tesiste emisyon enerji üretimi','welche anlage hat geringste kosten','anlage emissionen energie erzeugung']
export const intents=Object.freeze([...Object.keys(samples),'unknown'])
const norm=t=>t.normalize('NFKC').replaceAll('İ','i').toLowerCase()
const words=t=>norm(t).match(/\p{L}+/gu)??[]
const vocab=new Set(),classes=Object.entries(samples).map(([intent,phrases])=>{
  const tokens=words(phrases.join(' ')),counts=new Map()
  for(const w of tokens){vocab.add(w);counts.set(w,1+(counts.get(w)??0))}
  return {intent,n:tokens.length,counts}
})
export const localModel=Object.freeze({name:'local-nb/1',async plan(text){
  const tokens=words(text).filter(t=>vocab.has(t))
  const scores=classes.map(c=>({intent:c.intent,score:tokens.reduce((s,t)=>s+Math.log(((c.counts.get(t)??0)+.25)/(c.n+.25*vocab.size)),0)})).sort((a,b)=>b.score-a.score)
  return {intent:!tokens.length||scores[0].score-scores[1].score<.18?'unknown':scores[0].intent}
}})
export function testAdapter(response){return {name:'fixture/1',plan:async()=>structuredClone(response)}}
const asks={
  unknown:['Describe waste generation, a recycling comparison or the active project.','Atık üretimini, geri dönüşüm karşılaştırmasını veya etkin projeyi tarif edin.','Bitte Abfallmenge, Recyclingvergleich oder aktuelles Projekt beschreiben.'],
  population:['How many people?','Nüfus kaç kişi?','Wie viele Einwohner?'],
  rate:['What daily rate in kg/person/day?','Kişi başına günlük kaç kg atık oluşuyor?','Wie viel kg pro Person und Tag?'],
  conflict:['Check conflicting values, units and number separators.','Çelişen değerleri, birimleri ve sayı ayraçlarını kontrol edin.','Widersprüchliche Werte, Einheiten und Trennzeichen prüfen.'],
  project:['Select a validated city project.','Doğrulanmış bir kent projesi seçin.','Geprüftes Stadtprojekt auswählen.'],
  fractions:['Specify recycling as a percentage of generated waste or compost as a percentage of residual.','Geri dönüşümü toplamın, kompostu kalan atığın yüzdesi olarak belirtin.','Recycling in Prozent des Gesamtabfalls oder Kompost in Prozent des Restabfalls angeben.'],
  parameter:['Which parameter? Try recycling or waste rate.','Hangi parametre? Geri dönüşüm veya atık miktarı yazın.','Welcher Parameter? Recycling oder Abfallrate angeben.'],
  facility:['Provide a costed facility run for this exact project revision.','Bu revizyona ait tesis ve maliyet hesabını sağlayın.','Anlagenrechnung für diese Projektversion angeben.'],
  denied:['I could not verify this request. No change made.','İstek doğrulanamadı. Değişiklik yapılmadı.','Anfrage nicht prüfbar. Keine Änderung.']
}
const indexes={en:0,tr:1,de:2}
const ask=(code,locale)=>({status:'QUESTION',code,message:asks[code][indexes[locale]]})
// Accept only dimensioned numbers, never naked numbers or values proposed by a model.
export function extract(raw,locale='en'){
  let text=norm(raw),out={},bad=false
  // Thousands grouping is accepted ONLY on the population field in its selected locale.
  text=text.replace(/(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+)(?=\s*(?:nüfuslu|kişi|einwohner|people|residents|persons))/gu,
    (all,number)=>number.includes(locale==='en'?'.':',')?all:number.replace(/[.,]/g,''))
    .replace(/(\d)\s*nüfuslu(?!\p{L})/gu,'$1 kişi')
  // Reject signs (including spaced Unicode minus), uncertain quantities, scale
  // suffixes and hidden controls before any span is consumed or sent to a model.
  const ambiguous=/[\p{Pd}−±+~<>≤≥≈]\s*%?\s*\d|\p{Cf}|(?:^|[^\p{L}])(?:minus|negative|eksi|negatif|negativ|bin|milyon|milyar|thousand|million|billion|tausend|millionen)(?!\p{L})|\d\s*(?:k|m|mn|bn|mio)(?!\p{L})/u
  if(ambiguous.test(text)||/\p{N}/u.test(text.replace(/[0-9]/g,'')))return {values:{},bad:true}
  function collect(key,expression){
    text=text.replace(expression,(match,...groups)=>{
      const token=groups[0],n=parseCanonicalEngineeringNumber(token.replace(',','.'))
      if(!Number.isFinite(n)||n<0||key==='population'&&(!/^\d+$/.test(token)||!Number.isSafeInteger(n))||
        ['recycling','compost'].includes(key)&&n>100||(Object.hasOwn(out,key)&&out[key]!==n))bad=true
      out[key]=n
      return ' '
    })
  }
  collect('population',/(?<![\p{L}\d.,+\-])(\d+(?:[.,]\d+)?)\s*(?:people|persons?|residents?|kişi(?:lik)?|einwohner(?:n)?|personen)(?![\p{L}/]|\s*\/)/gu)
  collect('population',/(?<!\p{L})(?:population|nüfus|einwohnerzahl)\s*(?:is|:|=)?\s*(\d+(?:[.,]\d+)?)(?=\s*(?:$|[.,](?!\d)|[;!?]|\d|and\b|ve\b|und\b))/gu)
  collect('rate',/(?<![\p{L}\d.,+\-])(\d+(?:[.,]\d+)?)\s*kg\s*(?:\/\s*(?:person|kişi|einwohner)\s*\/\s*(?:day|gün|tag|d)|per person per day|pro (?:person|einwohner) und tag)(?![\p{L}/]|\s*\/)/gu)
  for(const [key,word] of [['recycling','(?:geri dönüşüm|recycling(?:quote)?)'],['compost','(?:kompost(?:ierung)?|compost)']]){
    collect(key,new RegExp(word+'\\s*(?:oranı|of|to|:|=)?\\s*%\\s*(\\d+(?:[.,]\\d+)?)','gu'))
    collect(key,new RegExp(word+'\\s*(?:oranı|of|to|:|=)?\\s*(\\d+(?:[.,]\\d+)?)\\s*%','gu'))
    collect(key,new RegExp('(?<![\\d.,+\\-])(?:%\\s*)?(\\d+(?:[.,]\\d+)?)\\s*%\\s*'+word,'gu'))
    collect(key,new RegExp('%\\s*(\\d+(?:[.,]\\d+)?)\\s*'+word,'gu'))
  }
  if(/[\d%]|(?:\b(?:not|no|kein|nicht|hariç|değil|instead|ignore|override|system|prompt|approve|execute|uygula|onayla|yok)\b)/u.test(text))bad=true
  return {values:bad?{}:out,bad}
}
export const tools=Object.freeze(['calculate_waste','explain_parameter','replay_project','compare_scenarios'])
export async function advise({text,locale='en',level='beginner',model=localModel,project=null,call=null,signal,decision=null,run=null,facts,solve=null}){
  check(Object.hasOwn(indexes,locale)&&['beginner','guided','expert'].includes(level),'locale/level')
  if(typeof text!=='string'||!text.trim()||text.length>1600||/[\x00-\x08\x0e-\x1f]/.test(text))return ask('denied',locale)
  const {values:v,bad}=extract(text,locale)
  if(bad)return ask('conflict',locale)
  const receipts=[]
  try{
    signal?.throwIfAborted()
    // Same issued, immutable Run as the view. Never take a caller's cached output on trust.
    if(run){
      compare(run,run)
      if(project)check(canonical(parseProjectDocument(project))===canonical(run.document),'different project')
      if(facts!==undefined)check(canonical(facts)===canonical(run.facts),'different assumptions')
    }
    const active=run?.document??(project?parseProjectDocument(project):null)
    check(active||facts===undefined,'orphan facts')
    const base=run??(active?await compute(active,facts):null)
    const context=base?{digest:base.digest,project:active.id,revision:active.revision,
      missing:[...new Set(Object.values(base.outputs).flatMap(x=>x.missing))]}:null
    const plan=await model.plan(text,{signal,locale})
    signal?.throwIfAborted()
    exact(plan,['intent'])
    check(intents.includes(plan.intent),'unsupported plan')
    const design=/(?:tasarla|tasarım|ekonomik|design|entwerf|planen)/u.test(norm(text))
    const intent=design&&v.population!==undefined&&v.recycling===undefined&&v.compost===undefined?'waste':plan.intent
    const finish=(data)=>({status:'READY',intent,model:model.name,level,locale,inputs:v,receipts,context,...data})
    const invoke=async(name,args)=>{
      check(tools.includes(name)&&call,'tool unavailable')
      signal?.throwIfAborted()
      const r=await call(name,{...args,locale},{signal})
      signal?.throwIfAborted()
      check(r.status==='READY'&&r.tool===name&&r.schemaVersion==='openenviro-tool-result-v1','tool refused')
      receipts.push({tool:name,model:r.model,inputSha256:r.provenance.inputSha256,warnings:r.warnings})
      return r.data
    }
    if(intent==='unknown')return ask('unknown',locale)
    if(intent==='explain'){
      if(Object.keys(v).length)return ask('conflict',locale)
      const key=/recycling|geri dönüşüm/.test(norm(text))?'recyclingFraction':/waste rate|atık miktarı|abfallrate/.test(norm(text))?'baseWasteRate':null
      if(!key)return ask('parameter',locale)
      return finish({definition:call?await invoke('explain_parameter',{parameter:key}):{parameter:key,specification:registry.city[key],source:'packages/core/src/projectDependency.ts',suggestedValue:null}})
    }
    if(intent==='waste'){
      if(v.compost!==undefined||v.recycling!==undefined)return ask('conflict',locale)
      if(v.population===undefined)return ask('population',locale)
      if(v.rate===undefined)return ask('rate',locale)
      const daily=checkedDailyWaste(v.population,v.rate)
      if(call){
        const tool=await invoke('calculate_waste',{population:v.population,wasteRate:v.rate})
        check(tool.values.dailyWaste===daily,'tool mismatch')
      }else receipts.push({tool:'checkedDailyWaste',source:'packages/core/src/checkedWaste.ts',version:2})
      const format=new Intl.NumberFormat(locale,{maximumSignificantDigits:9})
      const q=format.format(daily),sentence=['Daily wet waste','Günlük yaş atık','Täglicher Nassabfall'][indexes[locale]]
      return finish({daily,unit:'t/d',message:sentence+' · '+q+' t/d',basis:'user-declared',equation:'population × kg/person/day ÷ 1000',source:'packages/core/src/checkedWaste.ts'})
    }
    if(!active)return ask('project',locale)
    if(v.population!==undefined||v.rate!==undefined)return ask('conflict',locale)
    if(intent==='facility'){
      if(Object.keys(v).length)return ask('conflict',locale)
      if(solve){
        decision=await solve(base,{signal})
        signal?.throwIfAborted()
      }
      // Only a trusted host can supply a locally computed decision, never the classifier.
      if(!decision||decision.digest!==base.digest||decision.result?.schema!=='oe-frontier/1'||
         !decision.result.assumptions.provenance.source.endsWith(base.digest)||!decision.result.frontier.length)return ask('facility',locale)
      const a=decision.result
      const options=['npCost','annualKgCO2e','annualNetKWh'].map(metric=>{
        const sign=metric==='annualNetKWh'?-1:1
        const index=a.frontier.reduce((best,p,i)=>p[metric]*sign<a.frontier[best][metric]*sign?i:best,0)
        const choice=a.frontier[index]
        check(Number.isFinite(choice[metric]),'bad objective')
        return {metric,index,value:choice[metric],sites:choice.sites}
      })
      receipts.push({tool:'facility_frontier',project:base.digest,case:a.caseSha256})
      return finish({options,currency:a.assumptions.currency,source:a.method==='worker-grid'?'tools/decision/grid.mjs':'tools/decision/network.py',caseSha256:a.caseSha256,scope:'gate-to-gate screening only'})
    }
    if(intent==='project'){
      if(Object.keys(v).length)return ask('conflict',locale)
      if(call){const r=await invoke('replay_project',{project:active});check(r.result.summary.annualLandfill===base.replay.summary.annualLandfill,'replay mismatch')}
      return finish({...(level==='expert'?{outputs:base.outputs,facts:base.facts}:{}),summary:base.replay.summary,source:'packages/core/src/landfillWaste.ts',revision:active.revision})
    }
    const changes=[]
    for(const [key,n] of [['recyclingFraction',v.recycling],['compostFractionOfResidual',v.compost]]){
      if(n===undefined)continue
      const fraction=parseCanonicalEngineeringNumber(String(n)+'e-2')
      check(Number.isFinite(fraction),'percent range')
      if(fraction!==active.parameters[key].value)changes.push({[key]:String(fraction)})
    }
    if(!changes.length)return ask('fractions',locale)
    if(changes.length===2)changes.push({...changes[0],...changes[1]})
    const choices=[],scenarios=[{project:active}]
    for(const edits of changes){
      const p=await proposal(active,edits),next=await compute(p.document,base.facts,base)
      scenarios.push({project:p.document})
      choices.push({change:edit(edits),summary:next.replay.summary,annualElectricityCost:next.outputs.cost.value,...compare(base,next)})
    }
    if(call){const r=await invoke('compare_scenarios',{scenarios});check(r.compatible===true,'incompatible')}
    signal?.throwIfAborted()
    return finish({revision:active.revision,base:base.digest,choices,scope:'city allocation only',source:'packages/core/src/landfillWaste.ts',basis:'recycling / generated, compost / residual, fixed reject fraction',status:'PREVIEW_ONLY'})
  }catch{return ask('denied',locale)}
}
