import {reservationPanel} from './reservation_ui.js'
// A local, read-only view of an issued range study. The host owns every calculation.
function element(tag, cls, ...children) {
  const el = document.createElement(tag)
  if (cls) el.className = cls
  el.append(...children)
  return el
}

function named(id, el) {
  el.id = 'on-' + id
  return el
}

function button(id, text, action) {
  const el = named(id, element('button', '', text))
  el.type = 'button'
  el.addEventListener('click', action)
  return el
}

function sameInputs(a, b) {
  return !!a && typeof a === 'object' && !Array.isArray(a) &&
    Object.keys(a).length === Object.keys(b).length && Object.entries(b).every(([k, v]) => a[k] === v)
}

// Integer millionths keep the combined limit exact, even near 10^9 wet t/year.
function millionths(s) {
  const [whole, fraction = ''] = s.split('.')
  return BigInt(whole + fraction.padEnd(6, '0'))
}

function validCapacity(s, primary) {
  return typeof s === 'string' && /^(0|[1-9][0-9]{0,12})(\.[0-9]{1,6})?$/.test(s) &&
    s === s.trim() && millionths(s) + millionths(primary) <= 1000000000000000n
}

function validSource(s) {
  return typeof s === 'string' && s === s.trim() && s.length > 0 && s.length <= 100 &&
    !/[\p{C}\p{Zl}\p{Zp}]|[^\S ]/u.test(s)
}

// Only bound inputs can be reloaded. Ignore all imported costs, allocations and rankings.
async function openReview(file, baseline, primary) {
  if (!file.size || file.size > 1024 * 1024) throw Error('file')
  const data = JSON.parse(await file.text())
  const study = data?.baseline, original = study?.quotes?.delivered
  const review = data?.review, current = baseline.quotes.delivered
  if (data?.schema !== 'oe-outlet-needs/1' || study?.schema !== baseline.schema ||
      study.quotes?.schema !== baseline.quotes.schema || original?.schema !== current.schema ||
      !['id', 'revision', 'basis', 'recovery', 'focus'].every(k => original[k] === current[k]) ||
      !sameInputs(original.settings, current.settings) || !sameInputs(original.outlet, current.outlet) ||
      !sameInputs(study.quotes.freight, baseline.quotes.freight) || !sameInputs(study.ranges, baseline.ranges) ||
      !validCapacity(review?.capacity, primary) || !validSource(review?.source) || Object.keys(review).length !== 2)
    throw Error('context')
  return { capacity: review.capacity, source: review.source }
}

function saveReview(answer) {
  const link = element('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(answer, null, 2)], {type: 'application/json'}))
  link.download = 'OpenEnviro_Outlet_Needs.json'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

function demandBar(plan, scale) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 1000 10')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  for (const [amount, cls] of [[plan.required, 'on-gap'], [plan.required - plan.extra, 'on-covered']]) {
    const segment = document.createElementNS(svg.namespaceURI, 'rect')
    segment.setAttribute('class', cls)
    segment.setAttribute('width', String(scale ? 1000 * amount / scale : 0))
    segment.setAttribute('height', '10')
    svg.append(segment)
  }
  return svg
}

export function mountNeeds(node, baseline, lang, labels, reason, request, reserve) {
  const t = (en, tr, de) => ({en, tr, de})[lang]
  const pct = v => v === null ? '—' : lang === 'tr' ? '%' + v : v + ' %'
  const local = s => lang === 'en' ? s : s.replace('.', ',')
  const fmt = new Intl.NumberFormat(lang, {maximumSignificantDigits: 13})
  const cash = new Intl.NumberFormat(lang, {maximumFractionDigits: 2})
  const n = v => fmt.format(Number(v))
  const money = v => (Math.abs(v) < .01 ? n(v) : cash.format(v)) + ' €'
  const wet = t('wet t/year', 'yaş t/yıl', 't Frischmasse/Jahr')
  const perYear = t(' t/yr', ' t/yıl', ' t/Jahr')
  const d = baseline.quotes.delivered
  const primary = d.settings[d.outlet.stream + 'Limit']
  const none = t('None', 'Yok', 'Keine')
  const current = t('Current', 'Mevcut', 'Aktuell')
  const trial = t('Proposal', 'Öneri', 'Vorschlag')
  const required = t('Peak requirement', 'En yüksek gereksinim', 'Spitzenbedarf')
  const gap = t('Extra capacity needed', 'Gereken ek kapasite', 'Zusatzbedarf')
  const first = t('First shortfall', 'İlk açık yılı', 'Erstes Defizitjahr')
  const residual = t('Remaining gap', 'Kalan açık', 'Restbedarf')
  const blocked = t('Excluded', 'Elendi', 'Ausgeschlossen')
  const eligible = t('Eligible', 'Uygun', 'Zulässig')
  const row = (label, value) => element('div', '', element('dt', '', label), element('dd', '', value))
  const tag = element('div', 'iv-tag', d.outlet.destination + ' · ' + pct(d.focus) + ' · ' + d.firstYear + '–' + d.endYear)
  const panel = named('panel', element('details', '',
    element('summary', '', t('How much capacity does the second outlet need?',
      'İkinci tesiste ne kadar kapasite gerekir?', 'Wie viel Kapazität braucht die zweite Anlage?')),
    tag, element('p', '', t('Check the peak annual overflow after the first outlet. Test a different limit without changing the project.',
      'İlk tesisin karşılayamadığı en yüksek yıllık miktarı incele. Projeyi değiştirmeden farklı bir sınır dene.',
      'Spitzenbedarf nach der ersten Anlage prüfen. Eine andere Grenze testen, ohne das Projekt zu ändern.'))))
  const status = named('status', element('div'))
  status.setAttribute('role', 'status')
  const error = named('error', element('p', 'iv-caution'))
  error.setAttribute('role', 'alert')
  error.hidden = true
  const run = button('run', t('Check all shares', 'Tüm payları incele', 'Alle Anteile prüfen'), () => calculate(null))
  const result = named('result', element('section'))
  const output = element('div')
  const capacity = named('capacity', element('input'))
  const source = named('source', element('input'))
  const file = named('file', element('input'))
  file.type = 'file'
  file.accept = '.json,application/json'
  capacity.inputMode = 'decimal'
  capacity.maxLength = 20
  source.maxLength = 100
  for (const field of [capacity, source]) {
    field.required = true
    field.autocomplete = 'off'
    field.setAttribute('aria-describedby', 'on-hint on-error')
    field.addEventListener('input', () => reset())
  }
  const form = element('form')
  form.noValidate = true
  const compare = named('compare', element('button', '', t('Compare capacity', 'Kapasiteyi karşılaştır', 'Kapazität vergleichen')))
  compare.type = 'submit'
  const clear = button('clear', t('Clear proposal', 'Öneriyi temizle', 'Vorschlag löschen'), () => {
    reset()
    capacity.value = source.value = ''
    capacity.focus()
  })
  const hint = named('hint', element('p', '', t('Use a total annual limit for the second outlet. Include existing capacity. Expansion costs are outside this comparison.',
    'İkinci tesisin mevcut kapasitesi dahil yıllık toplam sınırını gir. Kapasite artırma maliyeti bu hesaba dahil değildir.',
    'Jahresgrenze der zweiten Anlage einschließlich bestehender Kapazität eingeben. Ausbaukosten sind nicht enthalten.')))
  form.append(element('h4', '', t('Test a new limit', 'Yeni sınırı dene', 'Neue Grenze testen')), hint,
    element('div', 'on-fields',
      element('label', '', t('Proposed total', 'Önerilen toplam', 'Neue Gesamtkapazität') + ' · ' + wet, capacity),
      element('label', '', t('Capacity source and date', 'Kapasitenin kaynağı ve tarihi', 'Kapazitätsquelle und Datum'), source)),
    element('div', 'iv-actions', compare, clear),
    element('label', '', t('Reopen inputs in the same study', 'Girdileri aynı çalışmada aç', 'Eingaben in derselben Studie öffnen') + ' · JSON', file))
  panel.append(element('div', 'iv-actions', run), error, status)
  node.replaceChildren(panel)
  let ticket = 0
  function reset() {
    ticket++
    output.replaceChildren()
    compare.disabled = run.disabled = false
    status.textContent = ''
    error.hidden = true
    error.textContent = ''
    for (const input of [capacity, source, file]) input.removeAttribute('aria-invalid')
  }
  function reject(message, input) {
    error.textContent = message
    error.hidden = false
    if (input) {
      input.setAttribute('aria-invalid', 'true')
      input.focus()
    }
  }
  form.addEventListener('submit', e => {
    e.preventDefault()
    if (compare.disabled) return
    reset()
    const review = {capacity: capacity.value.trim().replace(',', '.'), source: source.value.trim()}
    if (!validCapacity(review.capacity, primary)) return reject(t('Enter a nonnegative limit with up to six decimals. Both outlets together allow up to 10⁹ wet t/year.',
      'Sıfır veya pozitif bir sınır gir. En fazla altı ondalık kullan. İki tesisin toplam sınırı en çok 10⁹ yaş t/yıl.',
      'Ab 0 mit bis zu sechs Nachkommastellen. Beide Anlagen zusammen höchstens 10⁹ t Frischmasse/Jahr.'), capacity)
    if (!validSource(review.source)) return reject(t('Enter the source and date in up to 100 characters.',
      'Kaynağı ve tarihi en fazla 100 karakterle yaz.', 'Quelle und Datum mit bis zu 100 Zeichen angeben.'), source)
    calculate(review)
  })
  file.setAttribute('aria-describedby', 'on-error')
  file.addEventListener('change', async () => {
    const selected = file.files[0]
    file.value = ''
    reset()
    if (!selected) return
    const pending = ticket
    capacity.value = source.value = ''
    try {
      const a = await openReview(selected, baseline, primary)
      if (pending !== ticket) return
      capacity.value = local(a.capacity)
      source.value = a.source
      status.textContent = t('Inputs loaded. Review and compare again.', 'Girdiler yüklendi. İnceleyip yeniden karşılaştır.',
        'Eingaben geladen. Prüfen und erneut vergleichen.')
    } catch {
      if (pending === ticket) reject(t('Check the file, project, share, quotes and ranges.',
        'Dosyayı, projeyi, payı, teklifleri ve aralıkları kontrol et.', 'Datei, Projekt, Anteil, Angebote und Spannen prüfen.'), file)
    }
  })
  async function calculate(review) {
    reset()
    const pending = ticket
    run.disabled = compare.disabled = true
    status.textContent = t('Calculating…', 'Hesaplanıyor…', 'Berechnung läuft…')
    try {
      const answer = await request(review)
      if (pending !== ticket) return
      if (review) output.replaceChildren(comparison(answer))
      else {
        result.replaceChildren(diagnostic(answer), form, error, status, output)
        panel.append(result)
      }
      status.textContent = review ? t('Proposal checked.', 'Öneri incelendi.', 'Vorschlag geprüft.') :
        t('Five shares checked.', 'Beş pay incelendi.', 'Fünf Anteile geprüft.')
    } catch {
      if (pending !== ticket) return
      status.textContent = ''
      reject(t('Recalculate the ranges and try again.', 'Aralıkları yeniden hesaplayıp tekrar dene.', 'Spannen neu berechnen und erneut prüfen.'))
    } finally {
      if (pending === ticket) compare.disabled = run.disabled = false
    }
  }

  function ledger(plan, after) {
    const name = t('Annual flows', 'Yıllık akışlar', 'Jahresmengen') + ' · ' + pct(plan.share)
    const head = [t('Year', 'Yıl', 'Jahr'), t('Generated', 'Üretim', 'Anfall'),
      t('Second outlet load', 'İkinci tesise gereken', 'Bedarf Anlage 2'), t('Current gap', 'Mevcut açık', 'Aktuelle Lücke')]
    if (after) head.push(residual)
    const body = element('tbody')
    for (const r of plan.years) {
      const values = [r.generated, r.required, r.shortfall]
      if (after) values.push(r.remaining)
      const year = element('th', '', String(r.year))
      year.scope = 'row'
      body.append(element('tr', '', year, ...values.map(v => element('td', '', n(v)))))
    }
    const columns = head.map(s => {
      const col = element('th', '', s)
      col.scope = 'col'
      return col
    })
    const scroll = element('div', 'iv-scroll', element('table', '', element('caption', '', wet),
      element('thead', '', element('tr', '', ...columns)), body))
    scroll.tabIndex = 0
    scroll.setAttribute('role', 'region')
    scroll.setAttribute('aria-label', name)
    return element('details', '', element('summary', '', name), scroll)
  }

  function assessment(plan) {
    return plan.feasible ? element('small', 'on-good', eligible) :
      element('small', 'on-warn', blocked + ' · ' + plan.violations.map(reason).join(' / '))
  }

  function diagnostic(answer) {
    const scale = Math.max(...answer.plans.map(p => p.required))
    const focus = answer.plans.find(p => p.share === d.focus)
    const lead = element('div', 'on-lead',
      element('div', 'iv-tag', pct(d.focus) + ' · ' + gap),
      element('strong', '', n(focus.extra) + ' ' + wet),
      element('div', '', first + ' · ' + (focus.firstYear ?? none)),
      assessment(d.plans.find(p => p.share === d.focus)))
    const area = element('div', '', lead,
      element('h4', '', t('Second outlet by digestion share', 'Çürütme payına göre ikinci tesis', 'Zweite Anlage nach Vergärungsanteil')),
      element('p', '', t('First outlet', 'İlk tesis', 'Erste Anlage') + ' · ' + n(primary) + ' ' + wet + ' · ' +
        t('Second outlet', 'İkinci tesis', 'Zweite Anlage') + ' · ' + n(d.outlet.capacity) + ' ' + wet),
      element('div', 'on-legend',
        element('span', '', element('i','on-covered'), t('Covered at peak', 'Zirvede karşılanan', 'Gedeckter Spitzenbedarf')),
        element('span', '', element('i','on-gap'), gap),
        element('span', '', '0 – ' + n(scale) + ' ' + wet)),
      element('small', '', t('Each bar uses the same scale. Copy the required total rounded up to six decimals to test that share.',
        'Çubuklar aynı ölçektedir. Bir payı denemek için altı ondalığa yukarı yuvarlanan toplamı kopyala.',
        'Die Balken nutzen dieselbe Skala. Zum Testen den auf sechs Nachkommastellen aufgerundeten Gesamtbedarf übernehmen.')))
    for (const p of answer.plans) {
      const item = named('plan-' + p.share, element('section', 'on-plan'))
      Object.assign(item.dataset, {required: p.required, minimum: p.minimum ?? '', extra: p.extra,
        firstYear: p.firstYear ?? '', peakYear: p.peakYear ?? '', shortYears: p.shortYears})
      if (p.share === d.focus) item.setAttribute('aria-current', 'true')
      const action = p.minimum === null ?
        element('small', 'on-warn', t('Beyond the input limit', 'Girdi sınırını aşıyor', 'Über der Eingabegrenze')) :
        button('use-' + p.share, t('Use', 'Dene', 'Testen') + ' · ' + local(p.minimum) + perYear, () => {
          reset()
          capacity.value = local(p.minimum)
          source.value = ''
          capacity.focus()
        })
      if (p.minimum !== null) action.setAttribute('aria-label', action.textContent + ' · ' + pct(p.share) + ' · ' + wet)
      const heading = element('div', 'on-row', element('strong', '', pct(p.share)),
        element('span', '', required + ' · ', element('b', '', n(p.required) + perYear)), action)
      item.append(heading, demandBar(p, scale),
        element('div', 'on-figures', element('span', '', gap + ' · ', element('b', '', n(p.extra) + perYear)),
          element('span', '', first + ' · ' + (p.firstYear ?? none)),
          element('span', '', t('Years short', 'Açık olan yıl sayısı', 'Defizitjahre') + ' · ' + p.shortYears),
          element('span', '', t('First peak', 'İlk zirve yılı', 'Erste Lastspitze') + ' · ' + (p.peakYear ?? none))),
        assessment(d.plans.find(a => a.share === p.share)), ledger(p, false))
      area.append(item)
    }
    return area
  }

  function scenario(r, isProposal) {
    const side = element('section', 'on-side')
    side.dataset.scenario = isProposal ? 'proposed' : 'baseline'
    const cap = r.quotes.delivered.outlet.capacity
    side.append(element('strong', '', (isProposal ? trial : current) + ' · ' + n(cap) + ' ' + wet))
    const cost = r.deltaMin === null ? blocked : r.deltaMin === r.deltaMax ? money(r.deltaMin) :
      money(r.deltaMin) + ' … ' + money(r.deltaMax)
    side.append(element('div', 'on-cost', cost))
    for (const axis of ['price', 'distance']) {
      const limits = r.ranges
      const price = axis === 'price'
      const unit = price ? ' €/t' : ' km'
      const range = price ? [limits.priceMin, limits.priceMax] : [limits.kmMin, limits.kmMax]
      const name = price ? t('Delivered', 'Nakliye dahil', 'Komplettpreis') : t('Gate + haulage', 'Kabul + taşıma', 'Annahme + Transport')
      side.append(element('b', '', name + ' · ' + range.map(n).join(' … ') + unit))
      const list = element('dl')
      const {low, high, switches} = r[axis]
      for (const criterion of ['base', 'stress', 'regret']) {
        const cuts = switches.filter(c => c.criterion === criterion)
        const choice = element('span', '', pct(low[criterion]) + (cuts.length ? ' → ' + pct(high[criterion]) : ''))
        for (const c of cuts) {
          const threshold = element('small', '', n(c.at) + unit + ' · ' + pct(c.before) + ' → ',
            element('b', '', pct(c.atWinner)), ' → ' + pct(c.after))
          Object.assign(threshold.dataset, {axis, criterion, at:c.at, atWinner:c.atWinner})
          choice.append(threshold)
        }
        list.append(row(labels[criterion], choice))
      }
      side.append(list)
    }
    return side
  }

  function comparison(answer) {
    const after = answer.proposed
    const projects = after.quotes.delivered.plans
    const focus = answer.plans.find(p => p.share === d.focus)
    const selected = projects.find(p => p.share === d.focus)
    const area = named('comparison', element('section'))
    Object.assign(area.dataset, {focus:d.focus, preferred:after.preferred, remaining:focus.remaining,
      eligible:selected.feasible, deltaMin:after.deltaMin ?? '', deltaMax:after.deltaMax ?? ''})
    area.append(element('div', 'on-lead',
      element('div', 'iv-tag', pct(d.focus) + ' · ' + residual),
      element('strong', '', n(focus.remaining) + ' ' + wet),
      element('div', '', first + ' · ' + (focus.firstRemaining ?? none)), assessment(selected)),
      element('p', '', t('Proposal source', 'Öneri kaynağı', 'Quelle des Vorschlags') + ' · ' + answer.review.source),
      element('h4', '', t('Quote difference and leading shares', 'Teklif farkı ve önde olan paylar', 'Preisdifferenz und führende Anteile')),
      element('p', '', t('Present cost of separate fees minus delivery for the selected share. Negative values favor separate fees.',
        'Seçili pay için kabul ve taşıma toplamından nakliye dahil bedeli çıkarıyoruz. Bugünkü değer farkı negatifse ayrı ücretler daha ucuzdur.',
        'Barwert der Einzelpreise abzüglich Komplettpreis für den gewählten Anteil. Negative Werte sprechen für Einzelpreise.') +
        ' · EUR ' + d.firstYear),
      element('small', '', t('All eligible shares compete. Read each switch from left to right, before, at and after the threshold.',
        'Uygun paylar karşılaştırılır. Her satırda soldan sağa doğru eşikten önceki, eşikteki ve eşikten sonraki tercihi oku.',
        'Alle zulässigen Anteile im Vergleich. Wechsel von links nach rechts lesen, vor, an und nach der Schwelle.')),
      element('div', 'on-pair', scenario(baseline, false), scenario(after, true)),
      element('h4', '', t('Remaining constraints', 'Kalan kısıtlar', 'Verbleibende Grenzen')))
    for (const p of answer.plans) {
      const plan = projects.find(a => a.share === p.share)
      const item = named('after-' + p.share, element('section', 'on-plan',
        element('div', 'on-row', element('strong', '', pct(p.share)), element('b', '', residual + ' · ' + n(p.remaining) + perYear),
          element('span', '', first + ' · ' + (p.firstRemaining ?? none))),
        assessment(plan), ledger(p, true)))
      Object.assign(item.dataset, {remaining:p.remaining, eligible:plan.feasible, firstRemaining:p.firstRemaining ?? '',
        blocks:plan.violations.map(v => v.code).join(' ')})
      area.append(item)
    }
    area.append(element('div', 'iv-actions',
      button('export', t('Save comparison', 'Karşılaştırmayı kaydet', 'Vergleich speichern') + ' · JSON', () => saveReview(answer)),
      element('span', '', t('Contains private inputs. Only the proposal inputs reopen.',
        'Özel girdiler içerir. Yeniden açıldığında yalnızca öneri girdileri yüklenir.',
        'Enthält private Eingaben. Nur die Vorschlagsdaten werden erneut geladen.'))))
    if (millionths(answer.review.capacity) > millionths(d.outlet.capacity)) {
      area.append(reservationPanel(answer,reserve,{element,t,n,money,pct,labels,lang,validSource,local,wet,reason}))
    }
    return area
  }
  return () => {
    ticket++
    node.replaceChildren()
  }
}
