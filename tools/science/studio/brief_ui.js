// Keep both files in memory. An edit or a detached form revokes the current selection.
export function briefPanel(study,request,ui,title,money) {
  const {element:el,t,lang,same,row} = ui
  function tag(id,node) { node.id='ob-'+id;return node }
  function control(id,text) {
    const b=tag(id,el('button','',text))
    b.type='button'
    return b
  }
  // The input-only comparator intentionally rejects arrays. Reports include ordered ties.
  const matches=(a,b)=>{
    if(a===b)return true
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false
    return Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>Object.hasOwn(a,k)&&matches(a[k],b[k]))
  }
  const panel=tag('panel',el('section'))
  const heading=tag('title',el('h4','',t('Prepare a decision brief','Karar özeti hazırla','Entscheidungsblatt erstellen')))
  panel.setAttribute('aria-labelledby',heading.id)
  const selector=(id,caption)=>{
    const select=tag(id,el('select'))
    panel.append(el('label','',caption,select))
    return select
  }
  const blank=()=>new Option(t('Choose…','Seç…','Auswählen…'),'')
  panel.append(heading,el('p','',t(
    'Choose one row and, where applicable, one of its equally priced starts. You may document an alternative.',
    'Bir plan ve gerekiyorsa eşit maliyetli başlangıçlardan birini seç. Diğer seçenekler için de özet alabilirsin.',
    'Eine Zeile und ggf. eines ihrer gleich teuren Startjahre auswählen. Auch Alternativen lassen sich dokumentieren.')))
  const plan=selector('plan',t('Fixed plan','Sabit plan','Fester Plan'))
  plan.append(blank())
  study.rows.forEach((p,i)=>{
    const label=title({...p,starts:[]})+' · '+money(p.worst)+(p.winner?t(' · Best',' · En iyi',' · Beste'):'')
    plan.append(new Option(label,String(i)))
  })
  const label=tag('selection',el('small'))
  plan.setAttribute('aria-describedby',label.id)
  panel.append(label)
  const year=selector('start',t('Start year','Başlangıç yılı','Startjahr'))
  const consent=tag('consent',el('input'))
  consent.type='checkbox'
  const run=control('run',t('Prepare private files','Özel dosyaları hazırla','Private Dateien erstellen'))
  const status=tag('status',el('p'))
  status.setAttribute('role','status')
  const output=tag('output',el('div'))
  panel.append(el('label','ob-check',consent,t(
    'Include the project ID, input values and private quote sources in these local files.',
    'Proje kimliği, girdiler ve özel teklif kaynakları bu yerel dosyalara eklensin.',
    'Projektkennung, Eingaben und vertrauliche Angebotsquellen in die lokalen Dateien aufnehmen.')),
    el('div','iv-actions',run),status,output)
  let ticket=0
  function choice(){
    const p=study.rows[plan.value]
    if(!p || (p.starts.length&&!year.value)) return null
    return {contract:p.contract,share:p.share,tariff:p.tariff,start:p.starts.length?Number(year.value):null}
  }
  function clear(reset=true) {
    ticket++
    output.replaceChildren()
    status.textContent=''
    if(reset) consent.checked=false
    consent.disabled=!choice()
    run.disabled=!choice()||!consent.checked
  }
  function refresh() {
    const years=study.rows[plan.value]?.starts??[]
    label.textContent=plan.value===''?'':plan.selectedOptions[0].textContent
    year.replaceChildren(blank(),...years.map(y=>new Option(y,y)))
    year.disabled=!years.length
    year.parentElement.hidden=year.disabled
    clear()
  }
  plan.addEventListener('change',refresh)
  year.addEventListener('change',()=>clear())
  consent.addEventListener('change',()=>clear(false))
  refresh()
  async function digest(text) {
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
  }
  run.addEventListener('click',async()=>{
    const picked=choice()
    if(!picked||!consent.checked||run.disabled||!panel.isConnected) return
    const selected=study.rows[plan.value]
    const token=++ticket
    const live=()=>panel.isConnected&&ticket===token&&consent.checked&&same(choice(),picked)
    run.disabled=true
    output.replaceChildren()
    status.textContent=t('Recalculating…','Yeniden hesaplanıyor…','Neuberechnung…')
    try {
      const reply=await request({op:'outlet-brief',...study.inputs,term:study.term,choice:picked,lang,consent:true})
      if(!live()) return
      const d=JSON.parse(reply.record)
      if(d.schema!=='oe-outlet-brief/1'||d.lang!==lang||!same(d.inputs,study.inputs)||!same(d.term,study.term)||
        !same(d.choice,picked)||!matches(d.selected,selected)||!same(d.minima,study.minima)||
        !matches(d.winners,study.rows.filter(v=>v.winner))||d.minimum!==study.minimum||d.projectWritten!==false||
        d.externalAcceptance!=='NOT_ASSERTED'||d.years.length!==study.endYear-study.firstYear+1||
        !reply.html.includes('<code id="stamp">'+reply.sha256+'</code>')||
        await digest(reply.record)!==reply.sha256||await digest(reply.html)!==reply.htmlSha256)throw Error('brief')
      if(!live()) return
      function file(id,caption,data,type) {
        const b=control(id,caption)
        b.addEventListener('click',()=>{
          if(!live()||!b.isConnected)return
          const a=el('a')
          const url=URL.createObjectURL(new Blob([data],{type:type+';charset=utf-8'}))
          a.href=url
          a.download='OpenEnviro_Plan_Brief.'+id
          document.body.append(a)
          a.click()
          a.remove()
          setTimeout(()=>URL.revokeObjectURL(url),30000)
        })
        return b
      }
      status.textContent=t('Verified on this study','Bu çalışmada doğrulandı','Für diese Studie geprüft')
      output.append(el('strong','',title({...selected,starts:picked.start?[picked.start]:[]})),
        row(t('Base cost','Baz maliyet','Basiskosten'),money(selected.cost.base)),
        row(t('Lower sales price','Düşük satış fiyatı','Geringerer Erlös'),money(selected.cost.stress)),
        el('div','iv-actions',file('html',t('Printable HTML','Yazdırılabilir HTML','Druckbares HTML'),reply.html,'text/html'),
          file('json',t('Annual ledger · JSON','Yıllık döküm · JSON','Jahreswerte · JSON'),reply.record,'application/json')),
        el('small','',t('Open the HTML offline and print with Ctrl+P or ⌘P. Use the check below to verify the JSON. Reopening term inputs only loads the quote.',
         'HTML dosyasını çevrimdışı açıp Ctrl+P veya ⌘P ile yazdır. JSON’u aşağıda doğrulayabilirsin. Dönem girdilerini açmak yalnızca teklifi geri yükler.',
         'HTML offline öffnen und mit Strg+P oder ⌘P drucken. JSON unten prüfen. Das Öffnen der Vertragsdaten lädt nur das Angebot.')))
    } catch {
      if(live()) status.textContent=t('Check the plan and retry.','Planı kontrol edip yeniden dene.','Plan prüfen und erneut versuchen.')
    } finally {
      if(live())run.disabled=false
    }
  })
  return panel
}
