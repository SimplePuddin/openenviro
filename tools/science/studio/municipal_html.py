"""Script-free municipal investment brief, with annual engineering and methods annexes."""
from html import escape
from math import fsum


STYLE = """
*{box-sizing:border-box}
:root{--ink:#13383b;--pine:#00695e;--muted:#45626b;--rule:#c6d9d7;--wash:#e8f5ef;--amber:#884512}
body{margin:0;background:#e9efed;color:var(--ink);font:16px/1.45 system-ui,sans-serif;overflow-wrap:anywhere;
font-variant-numeric:tabular-nums}
main{max-width:990px;margin:2rem auto}
article{background:white;padding:4.8%;margin-bottom:1.5rem;border-top:6px solid var(--pine)}
h1,h2,h3,p,figure,dl{margin:0}
h1,h2,h3{line-height:1.18;letter-spacing:-.025em}
h1{font-size:clamp(1.9rem,4vw,2.7rem);margin:.35em 0 .25em}
h2{font-size:1.42em;margin:1.2em 0 .35em}
h3{font-size:1.04em;margin:1em 0 .3em}
p,li{margin:.42em 0}
small,.note,figcaption{color:var(--muted);font-size:.88em}
header,footer{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:.5em;
color:var(--pine);font-size:.85em;font-weight:700;letter-spacing:.05em}
header{padding-bottom:.85em;border-bottom:1px solid var(--rule)}
footer{border-top:1px solid var(--rule);margin-top:1.5em;padding-top:.75em}
.brand{font-size:1.23em;letter-spacing:-.03em}
.brand:before{content:"";display:inline-block;height:.74em;width:1.1em;background:#029678;
margin-right:.46em;border-radius:.75em 0}
.fact{margin-top:.7em;color:var(--muted);font-size:.9em}
.winners,.cols{display:grid;gap:1.1em;grid-template-columns:repeat(2,minmax(0,1fr))}
.winners{margin:1em 0 .6em;grid-template-columns:repeat(3,minmax(0,1fr));background:#103e41;color:white;padding:1.1em;border-radius:.65em}
.winners>div+div{border-left:1px solid #5f8b89;padding-left:1.1em}
.winners strong{display:block;font-size:1.9em;line-height:1.25;letter-spacing:-.03em;color:#91efd2}
.winners>div:nth-child(2) strong{color:#ffd28a}
.winners span{display:block;font-size:.9em}
.warn,.hint{border-left:4px solid #bf701e;padding:.62em .9em;background:#fff4df;color:#663410;margin-top:.65em}
.hint{border-color:var(--pine);color:var(--ink);background:var(--wash)}
.warn,.hint{font-size:.91em}
.scroll{overflow:auto;margin:.4em 0 .6em}
.scroll:focus-visible{outline:3px solid var(--pine);outline-offset:2px}
table{width:100%;border-collapse:collapse;font-size:.87em;line-height:1.35;text-align:right}
th,td{border-bottom:1px solid var(--rule);padding:.48em .54em}
thead{background:#eff5f3;color:#294d50}
thead th{vertical-align:bottom;overflow-wrap:normal}
tbody tr:nth-child(even){background:#f6faf9}
tbody tr.focus{background:#def3e9}
tr.focus th:first-child{border-left:3px solid var(--pine)}
tbody td{white-space:nowrap}
tr>*:first-child,.left{text-align:left}
.left,td.reason{white-space:normal}
td.reason{text-align:left;color:#773906;background:#fff6e8}
figure{padding:.55em 0}
svg{display:block;width:100%;height:auto}
svg text{font-family:system-ui,sans-serif;fill:var(--ink)}
figcaption{margin-top:.5em}
code{font-size:.92em;color:#325763;white-space:normal;word-break:break-all}
.eq{color:var(--pine);font-weight:650}
.tags{font-size:.87em;line-height:1.6}
#sources p{font-size:.89em}
@media screen and (max-width:760px){
main{margin:0}article{padding:5%}.cols,.winners{display:block}
.winners>div{display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:.5em}
.winners>div+div{border:0;border-top:1px solid #588082;padding:.65em 0 0;margin-top:.65em}
.winners strong{grid-area:1 / 2 / 3 / 3;font-size:1.6em}
svg{min-width:620px}table{font-size:.85em}thead th{min-width:6em}
}
@media print{
@page{size:A4 portrait;margin:13mm 14mm 14mm}
body{background:white;font-size:9pt;line-height:1.36;-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{max-width:none;margin:0}article{padding:3mm 0 0;margin:0;border-top-width:1mm}
article+article{break-before:page}h1{font-size:22pt}h2{font-size:14pt;margin:.85em 0 .28em}
h3{margin:.65em 0 .25em}
table{font-size:8pt;table-layout:fixed}
th,td{padding:.37em .38em;overflow-wrap:anywhere}
tbody td,thead th{white-space:normal;overflow-wrap:anywhere}
tr,figure,.hint,.warn,.winners,footer{break-inside:avoid}
h1,h2,h3,header,thead{break-after:avoid}
.scroll{overflow:visible}
#annual th,#annual td{padding:.14em .33em}
#annual table{line-height:1.22}

#inputs td,#inputs th{padding:.25em .45em}
#inputs{table-layout:auto}
.winners{background:white;color:var(--ink);border:1px solid var(--rule);padding:.8em}
.winners strong,.winners>div:nth-child(2) strong{color:var(--pine)}
.winners>div:nth-child(2) strong{color:var(--amber)}
}
"""


def _esc(value):
    return escape(str(value), quote=True)


def _data(**values):
    return ''.join(' data-'+k+'="'+_esc('none' if v is None else v)+'"' for k,v in values.items())


def _scroll(content, name):
    return '<div class="scroll" role="region" tabindex="0" aria-label="'+_esc(name)+'">'+content+'</div>'


def _table(key, name, headers, rows):
    head = ''.join('<th scope="col">'+_esc(h)+'</th>' for h in headers)
    table = (f'<table id="{key}" aria-label="{_esc(name)}"><thead><tr>{head}</tr></thead>'
             '<tbody>'+''.join(rows)+'</tbody></table>')
    return _scroll(table, name)


def _row(label, cells, attrs='', active=False):
    css = ' class="focus"' if active else ''
    return (f'<tr{css}{attrs}><th scope="row">{_esc(label)}</th>'+
            ''.join('<td>'+_esc(c)+'</td>' for c in cells)+'</tr>')


def _chart(key, label, height, attrs=''):
    return (f'<svg id="{key}" role="img" aria-labelledby="{key}-title" viewBox="0 0 920 {height}"'
            f'{attrs}><title id="{key}-title">{_esc(label)}</title>')


def _text(x, y, label, align='start', bold=False):
    return (f'<text x="{x}" y="{y}" text-anchor="{align}" font-size="17" '
            f'font-weight="{650 if bold else 450}">{_esc(label)}</text>')


def _regret(plans, label, fmt, pct, focus):
    scale = max((p['regret'] or 0 for p in plans), default=0) or 1
    svg = _chart('finance', label, 168)
    for i, p in enumerate(plans):
        top = 7+i*33
        hot = p['share'] == focus
        svg += _text(0, top+16, pct(p['share']), bold=hot)
        if p['feasible']:
            width = 640*p['regret']/scale
            color = '#00695e' if hot else '#7fa9a5'
            svg += (f'<rect x="80" y="{top}" width="640" height="17" fill="#edf3f2"/>'
                    f'<rect x="80" y="{top}" width="{width:.5f}" height="17" fill="{color}"/>')
        svg += _text(917, top+16, fmt(p['regret']), 'end', hot)
    return _scroll(svg+'</svg>', label)


def _flow(ledger, tr, n, label):
    """One linear scale. The two independent water additions join at process gates."""
    def total(k):
        return fsum(y[k] for y in ledger)

    def ad(k):
        return fsum(y['ad'][k] for y in ledger)

    wet, comp, dig = total('accepted'), total('compost'), total('diverted')
    cw, dw = total('addition'), ad('addedWater')
    scale = 198/(wet+cw+dw or 1)
    svg = _chart('sankey', label, 284, _data(accepted=wet, compost=comp, diverted=dig))
    green, blue, water = '#007563', '#245988', '#56a2b8'
    left = [(cw, tr('Water · C','Su · K','Wasser · K'),water),
            (wet, tr('Accepted','Kabul','Annahme'),'#263f46'),
            (dw, tr('Water · D','Su · Ç','Wasser · G'),water)]
    right = [(total('product'), tr('Compost','Kompost','Kompost'),green),
             (fsum((total('screen'),total('loss'),total('removed'))),tr('Other · C','Diğer · K','Rest · K'),'#b96c24'),
             (ad('digestate'),tr('Digestate','Çürütme artığı','Gärrest'),blue),
             (ad('gasMass')+ad('sideMass'),tr('Gas + side','Gaz + yan akım','Gas + Rest'),'#796996')]

    def arc(x1, y1, x2, y2, mass, color):
        h = mass*scale
        mx = (x1+x2)/2
        return (f'<path d="M{x1},{y1:.6f} C{mx},{y1:.6f} {mx},{y2:.6f} {x2},{y2:.6f} '
                f'v{h:.6f} C{mx},{y2+h:.6f} {mx},{y1+h:.6f} {x1},{y1+h:.6f} Z" '
                f'fill="{color}" opacity=".51"/>')

    def node(x, y, size, color):
        return f'<rect x="{x}" y="{y:.6f}" width="9" height="{size*scale:.6f}" fill="{color}"/>'

    a, b = 14, 14+cw*scale+26
    c = b+wet*scale+26
    m1, m2 = 21, 59+(cw+comp)*scale
    svg += arc(215, a, 452, m1, cw, water)+arc(215, b, 452, m1+cw*scale, comp, green)
    svg += arc(215, b+comp*scale, 452, m2, dig, blue)+arc(215, c, 452, m2+dig*scale, dw, water)
    svg += node(452, m1, comp+cw, green)+node(452, m2, dig+dw, blue)
    y = 10
    for i,(mass, name, color) in enumerate(right):
        start = m1 if i < 2 else m2
        if i % 2:
            start += right[i-1][0]*scale
        svg += arc(461, start, 700, y, mass, color)+node(700, y, mass, color)
        center = y+mass*scale/2
        ty = 29+i*71
        svg += f'<path stroke="{color}" fill="none" d="M709,{center:.3f} L748,{ty}"/>'
        svg += _text(754, ty-3, name)+_text(754, ty+20, n(mass, 1), bold=True)
        y += mass*scale+22
    for i, ((mass,name,color),y) in enumerate(zip(left, (a,b,c), strict=True)):
        center = y+mass*scale/2
        ty = 32+i*100
        svg += node(206, y, mass, color)
        svg += f'<path stroke="{color}" fill="none" d="M155,{ty} L206,{center:.3f}"/>'
        svg += _text(150, ty-3, name, 'end')+_text(150, ty+20, n(mass, 1), 'end', True)
    return _scroll(svg+'</svg>',label)


def render(report):
    lang, study = report['lang'], report['study']
    settings, ledger = study['settings'], report['ledger']
    focus, signature = report['focus'], report['signature']
    plans, winners = study['plans'], study['winners']
    selected = next(p for p in plans if p['share']==focus)
    start, end = study['firstYear'], study['endYear']
    period = f'{start}–{end}'
    locale = ('en','tr','de').index(lang)

    def t(en, tr, de):
        return (en,tr,de)[locale]

    def n(v, digits=2):
        if v is None:
            return '—'
        if v and (abs(v) < 10**-digits or abs(v) >= 1e12):
            raw = f'{v:.4g}'
        else:
            raw = f'{v:,.{digits}f}'
            if digits:
                raw = raw.rstrip('0').rstrip('.')
        if locale:
            return raw.translate(str.maketrans(',.','.,'))
        return raw

    def pct(v):
        if v is None:
            return '—'
        return '%'+n(v,6) if lang=='tr' else n(v,6)+'%'

    def euro(v):
        return '—' if v is None else n(v)+' €'

    def page(index, name):
        return ('<article><header><span class="brand">OpenEnviro</span>'
                f'<span>0{index} &nbsp; / &nbsp; {name}</span></header>')

    def footer():
        return (f'<footer><span>{period} &nbsp; · &nbsp; {picked} {pct(focus)}</span>'
                f'<span>oe-municipal/1 &nbsp; · &nbsp; {_esc(signature[:16])}</span></footer></article>')

    def warning(msg):
        return f'<p class="warn">{msg}</p>'

    def note(msg):
        return f'<p class="note">{msg}</p>'

    def heading(name):
        return f'<h2>{name}</h2>'

    picked = t('Selected share','Seçilen pay','Gewählter Anteil')
    share = t('Digestion','Çürütme','Vergärung')
    compost = t('Composting','Kompostlama','Kompostierung')
    base = t('Base cost','Baz maliyet','Basiskosten')
    lower = t('After price cut','Düşüş sonrası','Nach Preisfall')
    loss = t('Worst extra cost','En yüksek ek maliyet','Max. Mehrkosten')
    none = t('No feasible plan','Uygun seçenek yok','Keine zulässige Variante')
    year = t('Year','Yıl','Jahr')
    net = t('Net electricity','Net elektrik','Nettostrom')
    common = t('Disposal','Bertaraf','Entsorgung')
    power = t('Electricity','Elektrik','Strom')
    methane = t('CH₄ emitted','CH₄ salımı','CH₄-Ausstoß')
    price = t('Export price','Satış fiyatı','Verkaufspreis')
    cut = t('Price cut','Fiyat düşüşü','Preisrückgang')
    mass = t('Accepted','Kabul','Annahme')
    real = t('Real EUR','Sabit avro','Reale EUR')+' · '+str(start)
    title = t('Municipal investment report','Belediye yatırım raporu','Kommunaler Investitionsbericht')
    decision = t('Executive brief','Yönetici özeti','Entscheidungsvorlage')
    limits = {
        'budget':(t('Over budget','Bütçe aşımı','Budgetüberschreitung'),'€'),
        'adCapacity':(t('Intake shortfall','Giriş kapasitesi açığı','Annahmedefizit'),'t'),
        'reactor':(t('Reactor shortfall','Reaktör açığı','Reaktordefizit'),'m³'),
        'cake':(t('Cake outlet','Katı alıcısı','Feststoffabnahme'),'t'),
        'liquid':(t('Liquid outlet','Sıvı alıcısı','Flüssigabnahme'),'t'),
        'side':(t('Side stream','Yan akım','Nebenstrom'),'t'),
        'methane':(methane,'Nm³'),
        'upstream':(t('Upstream capacity','Üst süreç kapasitesi','Vorkapazität'),''),
        'compost':(t('Compost capacity','Kompost kapasitesi','Kompostkapazität'),''),
        'full':(t('Landfill volume','Depolama hacmi','Deponievolumen'),'m³'),
        'reserve':(t('Reserve','Rezerv','Reserve'),'m³'),
        'unresolved':(t('No destination','Varış noktası eksik','Abnahme fehlt'),'')}

    def violation(v):
        label, unit = limits[v['code']]
        period = '' if v['year'] is None else ' '+str(v['year'])
        over = '' if v['excess'] is None else ' · '+n(v['excess'])+' '+unit
        return label+period+over

    out = ['<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8">',
           '<meta name="viewport" content="width=device-width, initial-scale=1">',
           """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">""",
           f'<title>{title} · {_esc(study["title"])}</title><style>{STYLE}</style></head>',
           '<body'+_data(focus=focus, signature=signature, schema=report['schema'])+'><main>',
           page(1,decision), '<section id="executive">',f'<h1>{title}</h1>',
           '<p><strong>'+_esc(study['title'])+'</strong> &nbsp; / &nbsp; '+_esc(study['receiver'])+'</p>',
           f'<div class="fact">{period} &nbsp; · &nbsp; {real} &nbsp; · &nbsp; {picked} {pct(focus)} &nbsp; · &nbsp; '+
           t('Synthetic screening','Sentetik ön inceleme','Synthetische Vorprüfung')+'</div>',
           heading(t('Which share costs least?','Hangi pay daha ekonomik?','Welcher Anteil kostet am wenigsten?')),
           '<div class="winners">']
    for k, label in [('base',base),('stress',lower),('regret',loss)]:
        win = winners[k]
        chosen = next((p for p in plans if p['share']==win),None)
        value = euro(chosen[k]) if chosen else none
        out.append(f'<div id="winner-{k}"'+_data(share=win)+f'><span>{label}</span>'
                   f'<strong>{pct(win)}</strong><span>{value}</span></div>')
    out.append('</div>')
    chosen_cut = float(settings['stress'])
    chosen_row = next(row for row in report['sensitivity'] if row['cut']==chosen_cut)
    gap = chosen_row['gap']
    out.append(t(
        '<p>Each percentage is the target share sent to digestion. The third choice limits the largest extra cost relative to the cheapest feasible plan in each market.</p>',
        '<p>Yüzdeler çürütmeye ayrılacak hedef payı gösterir. Üçüncü seçim, her piyasadaki en ucuz uygun seçeneğe göre en yüksek ek maliyeti sınırlar.</p>',
        '<p>Die Prozentsätze zeigen den geplanten Gäranteil. Die dritte Wahl begrenzt den größten Aufpreis gegenüber der günstigsten zulässigen Variante im jeweiligen Markt.</p>'))
    if not selected['feasible']:
        out.append(warning(picked+' '+pct(focus)+' · '+t('Excluded. Physical flows are conditional.',
                           'Elendi. Fiziksel akışlar koşulludur.', 'Ausgeschlossen. Stoffströme gelten nur bedingt.')))
    elif gap is not None:
        out.append('<p class="hint">'+t('Gap between the two smallest worst extra costs',
                   'En düşük iki azami ek maliyet arasındaki fark',
                   'Abstand der beiden kleinsten maximalen Mehrkosten')+f' <strong>{euro(gap)}</strong>.</p>')
    out.append('</section><section id="comparison">')
    compare = t('Five alternatives','Beş yatırım seçeneği','Fünf Varianten')
    out.append(heading(compare))
    rows = []
    for p in plans:
        attrs = _data(share=p['share'], feasible=str(p['feasible']).lower(), base=p['base'],
                      stress=p['stress'], regret=p['regret'], capex=p['capex'])
        css = ' class="focus"' if p['share']==focus else ''
        prefix = f'<tr{css}{attrs}><th scope="row">{pct(p["share"])}</th><td>{n(p["capex"])}</td>'
        if p['feasible']:
            cells = ''.join('<td>'+n(p[k])+'</td>' for k in ('base','stress','regret'))
        else:
            reasons = ' · '.join(violation(v) for v in p['violations'])
            cells = '<td colspan="3" class="reason"><b>'+t('Excluded','Elendi','Ausgeschlossen')+'</b> · '+reasons+'</td>'
        rows.append(prefix+cells+'</tr>')
    out.append(_table('plans', compare, [share,t('Investment','İlk yatırım','Investition'),base,lower,loss],rows))
    out.append(note(t('Present costs in EUR include the initial investment. Each exclusion lists the first breach and the excess where known.',
                      'Avro cinsinden bugünkü maliyete ilk yatırım dahildir. Elenen seçeneklerde her sınırın ilk aşıldığı yıl ve bilinen açık gösterilir.',
                      'Barwerte in EUR enthalten die Investition. Bei Ausschlüssen stehen der erste Verstoß und die bekannte Überschreitung.')))
    out += [f'<h3>{loss} · EUR</h3>', _regret(plans,loss,n,pct,focus),
            note(t('Bars start at zero. The dark bar marks the selected alternative. A dash means no admissible valuation.',
                   'Çubuklar sıfırdan başlar. Koyu renk seçili payı gösterir. Çizgi, uygun bir değerleme olmadığını gösterir.',
                   'Balken beginnen bei null. Der dunkle Balken markiert die Auswahl. Ein Strich bedeutet keine zulässige Bewertung.'))]
    if end<study['lastYear']:
        out.append(warning(f'{end+1}–{study["lastYear"]} · '+t('Outside this study. Check future capacity separately.',
            'Bu incelemenin dışında. Sonraki yılların kapasitesini ayrıca denetleyin.',
            'Außerhalb der Studie. Spätere Kapazitäten separat prüfen.')))
    out += ['</section>',footer(),page(2,t('Feasibility and flows','Fizibilite ve akışlar','Machbarkeit und Stoffströme'))]
    sensitivity = t('How much does the export price matter?', 'Elektrik satış fiyatı kararı nasıl etkiler?',
                    'Wie stark wirkt der Verkaufspreis?')
    out += ['<section id="sensitivity">',heading(sensitivity)]
    rows = []
    for r in report['sensitivity']:
        rows.append(_row(pct(r['cut']), [n(r['exportPrice'],8), pct(r['stress']),pct(r['regret']),
                         n(r['gap']),n(r['cost']),n(r['loss'])],
                         _data(**{k:r[k] for k in ('cut','regret','gap','cost','loss','stress')}),r['cut']==chosen_cut))
    out.append(_table('cuts',sensitivity,[cut,price+' €/kWh',t('Cheapest','En ucuz','Günstigste'),
        'Minimax',t('Gap','Fark','Abstand')+' €',t('Selected cost','Seçili maliyet','Kosten der Wahl')+' €',t('Extra cost','Ek maliyet','Mehrkosten')+' €'],rows))
    out.append(note(t('The highlighted cut affects exports only. Minimax limits worst extra cost. The gap compares the top two minimax candidates. The last columns give the selected plan’s present cost after the cut and its worst extra cost.',
        'Vurgulanan fiyat düşüşü yalnız satışa uygulanır. Minimax en yüksek ek maliyeti sınırlar. Fark ilk iki minimax adayı arasındadır. Son sütunlar seçilen payın düşüş sonrası bugünkü maliyetini ve en yüksek ek maliyetini gösterir.',
        'Die markierte Senkung betrifft nur Verkäufe. Minimax begrenzt den höchsten Aufpreis. Der Abstand vergleicht die besten zwei Minimax-Varianten. Rechts stehen Barwert nach Senkung und höchster Aufpreis der Auswahl.')))
    out.append('</section><section id="process">')

    def total(k):
        return fsum(y[k] for y in ledger)

    def ad(k):
        return fsum(y['ad'][k] for y in ledger)

    flow = t('Wet mass through the plants','Tesislerdeki yaş kütle','Feuchtmasse in den Anlagen')
    out += [heading(flow+' · '+pct(focus)),note(f'{period} · '+t('Total tonnes','Toplam ton','Tonnen gesamt')),
            '<figure>',_flow(ledger,t,n,flow)]
    out.append('<figcaption>'+t('Band width follows tonnes. C = composting, D = digestion. Other C includes screening, evaporation and apparent mass loss. Side streams are NH₃ and H₂S equivalents.',
        'Bant genişliği tonajla orantılıdır. K kompostlama, Ç çürütmedir. Diğer K, elek artığı, buharlaşma ve görünür kütle kaybını içerir. Yan akımlar NH₃ ve H₂S eşdeğerleridir.',
        'Bandbreite nach Tonnen. K = Kompostierung, G = Vergärung. Rest K umfasst Siebrest, Verdunstung und rechnerischen Masseverlust. Nebenströme sind NH₃- und H₂S-Äquivalente.')+'</figcaption></figure>')
    wet = total('accepted')
    to_comp, to_ad = total('compost'),total('diverted')
    water = total('addition')+ad('addedWater')
    output = fsum([total('product'),total('screen'),total('loss'),total('removed'),
                   ad('gasMass'), ad('digestate'), ad('sideMass')])
    gross, blower, aux = ad('grossElectric'), total('blower'), ad('auxElectric')
    electricity = total('netElectric')
    balance = t('Residual','Bakiye','Saldo')
    out += ['<div class="cols">',_table('mass',flow,[flow,'t'],[_row(k,[n(v,3)]) for k,v in [
        (mass,wet),(compost,to_comp),(share,to_ad),(t('Added water','Ek su','Zusatzwasser'),water),
        (t('Outputs incl. losses','Kayıplar dahil çıkışlar','Ausgänge inkl. Verlusten'),output),
        (balance,fsum([wet,water,-output]))]]),
        _table('energy',net,[power,'kWh'],[_row(k,[n(v,3)]) for k,v in [
        (t('Gross production','Brüt üretim','Bruttoerzeugung'),gross),
        (t('Auxiliaries','İç tüketim','Eigenbedarf'),aux),(t('Compost blowers','Kompost fanları','Kompostgebläse'),blower),
        (net,electricity),(balance,fsum([gross,-aux,-blower,-electricity])),
        (t('Net heat','Net ısı','Nettowärme'),ad('netHeat'))]]),'</div>']
    out += [note(t('Product precedes sales and storage. Net electricity deducts auxiliaries and blowers. Net heat is separate. Tiny residuals reflect rounding.',
        'Ürün, satış ve stok öncesi miktardır. Net elektrikten iç tüketim ve fan yükleri düşülmüştür. Net ısı ayrıdır. Çok küçük bakiyeler yuvarlamadan kaynaklanır.',
        'Produkt vor Verkauf und Lagerung. Nettostrom nach Eigenbedarf und Gebläsen. Nettowärme separat. Sehr kleine Salden entstehen durch Rundung.')),
        '</section>',footer()]
    annual = t('Annual accounts','Yıllık hesaplar','Jahresbilanz')
    out += [page(3,annual),'<section id="annual">',heading(picked+' '+pct(focus)+' · '+period)]
    out.append(note(t('All changes (Δ) compare the selection with 0% digestion. A negative cost change indicates savings. A dash means no valid cost or comparison.',
                      'Tüm farklar (Δ) seçili pay ile %0 çürütme arasındadır. Eksi maliyet farkı tasarruftur. Çizgi, geçerli maliyet veya karşılaştırma olmadığını gösterir.',
                      'Änderungen (Δ) beziehen sich auf 0% Vergärung. Negative Kostenänderungen sind Einsparungen. Striche kennzeichnen fehlende Bewertungen.')))
    years, cash_rows, sums = [], [], []
    for y, ref, q in zip(selected['years'],plans[0]['years'],ledger,strict=True):
        costs = y['costs']
        pv = costs['pvBase'] if costs else None
        delta = pv-ref['costs']['pvBase'] if pv is not None and ref['costs'] else None
        details = _data(year=y['year'],common=y['common'],sold=y['sold'],net=y['netElectric'],pv=pv,delta=delta)
        years.append(_row(y['year'],[n(y['accepted']),n(y['diverted']),n(y['sold']),n(y['common']),
                                    n(y['common']-ref['common']),n(y['netElectric']),n(y['emitted'])], details))
        if costs:
            cash_rows.append(_row(y['year'],[n(costs[k]) for k in ('base','stress')]+[n(costs['factor'],5),
                                          n(pv),n(costs['pvStress']),n(delta)]))
        sums.append(_row(y['year'],[n(q['ad'][k]) for k in ('methane','digestate','grossElectric','auxElectric')]+
                         [n(q['blower']),n(y['netElectric']-ref['netElectric']),n(q['ad']['netHeat'])]))
    sold = t('Sold','Satış','Verkauf')
    out.append(_table('years',annual,[year,mass+' t',share+' t',sold+' t',common+' t','Δ '+common+' t',net+' kWh',
                                     methane+' Nm³'],years))
    out.append(f'<h3>{share} · {power}</h3>')
    out.append(_table('digestion',share,[year,'CH₄ Nm³',t('Digestate','Çürütme artığı','Gärrest')+' t',
        t('Gross','Brüt','Brutto')+' kWh',t('Aux.','İç yük','Bedarf')+' kWh',t('Fans','Fanlar','Gebläse')+' kWh',
        'Δ '+net+' kWh',t('Net heat','Net ısı','Wärme netto')+' kWh'],sums))
    if cash_rows:
        cash = t('Year-end costs','Yıl sonu maliyetleri','Kosten zum Jahresende')
        out += [f'<h3>{cash} · {real}</h3>',
                _table('cash',cash,[year,base,lower,t('Factor','Katsayı','Faktor'),
                    t('PV base','BD baz','BW Basis'),t('PV cut','BD düşüş','BW Senkung'),
                    t('Δ PV base','Δ BD baz','Δ BW Basis')],cash_rows)]
        out += [note(t('PV = present value. The annual figures exclude upfront capital of ',
                       'BD bugünkü değerdir. Yıllık tutarlara dahil olmayan ilk yatırım ',
                       'BW = Barwert. Die Jahreswerte enthalten keine Anfangsinvestition von ')+euro(selected['capex'])+'.')]
    else:
        out.append(warning(t('No cost ranking for this plan. Conditional flows only.','Seçili pay sıralama dışı. Akışlar koşulludur.',
                             'Keine Kostenrangfolge für diese Variante. Mengen gelten nur bedingt.')))
    out += ['</section>',footer()]
    assumptions = t('Study assumptions','Çalışma varsayımları','Studienannahmen')
    method = t('Methods and sources','Yöntem ve kaynaklar','Methodik und Quellen')
    out += [page(4,method),'<section id="method">',heading(assumptions)]
    items = [
        ('horizon',t('Horizon','İnceleme süresi','Zeitraum'),t('years','yıl','Jahre')),
        ('rate',t('Annual real discount rate','Yıllık reel iskonto oranı','Realer Jahreszins'),'%'),
        ('budget',t('Capital ceiling','Yatırım bütçesi','Investitionsgrenze'),'EUR'),
        ('capital',t('Capital per working volume','Çalışma hacmi başına yatırım','Investition je Nutzvolumen'),'EUR/m³'),
        ('fixed',t('Annual fixed cost','Yıllık sabit gider','Fixkosten pro Jahr'),'EUR'),
        ('compostCost',compost,'EUR/t'),('adCost',share,'EUR/t'),('disposal',common,'EUR/t'),
        ('digestate',t('Digestate management','Çürütme artığı yönetimi','Gärrestbehandlung'),'EUR/t'),
        ('sale',t('Compost sold','Satılan kompost','Kompostverkauf'),'EUR/t'),
        ('power',power,'EUR/kWh'),('stress',cut,'%'),
        ('methaneCap',t('Annual limit on digestion emissions','Çürütmede yıllık salım sınırı','Emissionsgrenze pro Jahr'),'Nm³ CH₄'),
        ('sideLimit',t('Annual side stream outlet','Yıllık yan akım kabulü','Nebenstromabnahme pro Jahr'),'t'),
        ('capacity',t('Digester intake','Çürütücü kabulü','Gärzulauf'),t('t/day','t/gün','t/Tag')),
        ('reactor',t('Working volume limit','Çalışma hacmi sınırı','Nutzvolumengrenze'),'m³'),
        ('cakeLimit',t('Annual cake outlet','Yıllık katı kabulü','Feststoffabnahme pro Jahr'),'t'),
        ('liquidLimit',t('Annual liquid outlet','Yıllık sıvı kabulü','Flüssigabnahme pro Jahr'),'t'),
        ('conversion',t('Eligible substrate conversion','Uygun madde dönüşümü','Substratumsatz'),'%'),
        ('capture',t('Gas collection','Gaz toplama','Gaserfassung'),'%'),
        ('chp',t('Captured gas to CHP','Toplanan gazın kojenerasyon payı','Erfasstes Gas zum BHKW'),'%'),
        ('water',t('Added digestion water','Çürütme ek suyu','Zusatzwasser zur Vergärung'),'t/t'),
        ('aux',t('Digester electricity use','Çürütücü tüketimi','Strombedarf der Vergärung'),'kWh/t')]
    out.append(note(t('All rates and limits are scenario inputs. Processing includes water, heat and side stream management.',
                      'Tüm fiyat ve sınırlar senaryo girdisidir. İşleme bedeli su, ısı ve yan akım yönetimini içerir.',
                      'Preise und Grenzen sind Szenariowerte. Behandlung umfasst Wasser, Wärme und Nebenströme.')))
    out.append(_table('inputs',assumptions,[t('Parameter','Parametre','Parameter'),t('Input','Girdi','Eingabe'),
                      t('Unit','Birim','Einheit')],
                      [_row(label,[settings[k].replace('.',',' if locale else '.'),unit],_data(key=k,value=settings[k]))
                       for k,label,unit in items]))
    out.append('<h3>'+t('Accounting rules','Hesap kuralları','Rechenregeln')+'</h3>')
    out.append('<p class="eq">PV = K + Σ Cᵢ / (1 + r)ⁱ &nbsp; · &nbsp; Rₚ = maxₛ (PVₚₛ − minⱼ PVⱼₛ)</p>')
    out.append(note(t(
        'K = peak required working volume × unit investment. Year i starts at 1. C is processing, fixed, disposal and digestate costs less actual compost sales and signed net electricity income. r is the real rate as a fraction. R is worst regret for plan p across two markets s. Compare feasible j only. Ties favor smaller shares.',
        'K, en yüksek gerekli çalışma hacmi ile birim yatırımın çarpımıdır. İlk yıl i = 1. C, işleme, sabit gider, bertaraf ve çürütme artığı maliyetlerinden gerçekleşen kompost satış tutarı ve işaretli net elektrik geliri düşülerek bulunur. r reel iskonto oranının ondalık değeridir. R, p seçeneğinin iki piyasadaki (s) en yüksek ek maliyetidir. Yalnız uygun j seçenekleri karşılaştırılır. Eşitlikte küçük pay seçilir.',
        'K = maximal benötigtes Nutzvolumen × Einheitspreis. Erstes Jahr i = 1. C umfasst Behandlung, Fixkosten, Entsorgung und Gärreste abzüglich Komposterlösen und vorzeichenbehafteter Nettostromerlöse. r ist der reale Zins als Dezimalzahl. R ist der größte Aufpreis der Variante p in zwei Märkten s. Nur zulässige j zählen. Bei Gleichstand gilt der kleinere Anteil.')))
    out.append(note(t('No probabilities, taxes, financing, terminal credits or life-cycle assessment. Site and external validation remain open.',
        'Olasılıklar, vergi, finansman, dönem sonu kredileri ve yaşam döngüsü kapsam dışıdır. Saha ve bağımsız doğrulama bekleniyor.',
        'Ohne Wahrscheinlichkeiten, Steuern, Finanzierung, Restwert oder Ökobilanz. Standortprüfung und externe Validierung stehen aus.')))
    out.append('</section><section id="sources"><h3>'+method+'</h3>')
    typ = t('Synthetic','Sentetik','Synthetisch') if study['kind']=='synthetic' else t('Declared','Beyan','Deklariert')
    out.append(f'<p>{typ} · '+str(study['days'])+' '+t('operating days','işletme günü','Betriebstage')+' · '+
               ' &nbsp; / &nbsp; '.join(_esc(k)+' · '+_esc(v) for k,v in sorted(study['sources'].items()))+'</p>')
    groups = {}
    for k,v in sorted(report['parameterSources'].items()):
        groups.setdefault(v,[]).append(k)
    out.append(note(' &nbsp; · &nbsp; '.join(_esc(v)+' — '+', '.join(map(_esc,keys)) for v,keys in groups.items())))
    process = study['assumptions']['process']
    out.append(note('OpenEnviro · '+_esc(study['schema'])+' · '+_esc(study['assumptions']['physicalModel'])+' · '+
                    _esc(process['model'])+' v'+_esc(process['version'])+' · '+_esc(process['source']['citation'])+
                    ' · 0 °C / 101.325 kPa · '+t('dry gas','kuru gaz','Trockengas')))
    out.append(f'<p>{_esc(study["id"])} · r{study["revision"]} · SHA-256</p>')
    for key,value in [('signature',signature),('basis',study['basis']),('project.oecity',study['recovery'])]:
        out.append(f'<div class="tags">{key} &nbsp; <code id="{key}">{_esc(value)}</code></div>')
    out.append('</section>'+footer()+'</main></body></html>')
    return ''.join(out).encode('utf-8')
