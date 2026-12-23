"""Offline decision brief. No script, remote resources, inputs or active content."""
from html import escape

STYLE = """
*{box-sizing:border-box}
body{margin:auto;max-width:980px;font:15px/1.45 system-ui,sans-serif;color:#122f35;background:white;
font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
section{padding:clamp(12px,4vw,36px)}
header{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;border-top:5px solid #116a60;
padding-top:9px;font-size:.86em;color:#0f5d55;font-weight:700}
h1,h2,h3,p{margin:0 0 .65em}h1{text-wrap:balance;font-size:1.68em;line-height:1.18;margin:.55em 0}
h2{font-size:1.15em;margin-top:1em;border-bottom:1px solid #92b3b1;padding-bottom:.18em}
h3{font-size:1em;margin-top:.75em}
.lead{padding:12px;background:#ebf5f1;border-inline-start:4px solid #116a60;margin-bottom:1em}
.lead strong{display:block;font-size:1.48em;letter-spacing:-.02em}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 22px}
.grid p{margin:0}.grid b{display:block;color:#215453}
li{margin-bottom:4px}ul{padding-inline-start:1.3em;margin:.5em 0}
small,.note{display:block;color:#36545a;font-size:.88em;margin-top:.7em}
.scroll{overflow:auto}table{width:100%;border-collapse:collapse;text-align:right;font-size:.9em}
th,td{border-bottom:1px solid #b6cdcb;padding:.52em .37em;vertical-align:top}
thead th{background:#edf4f4;color:#174540;vertical-align:bottom}
td{white-space:nowrap}th:first-child{text-align:left}
code{font-size:.94em;overflow-wrap:anywhere}
section+section{break-before:page}
@media(max-width:580px){.grid{grid-template-columns:1fr}h1{font-size:1.45em}}
@page{size:A4 portrait;margin:14mm}
@media print{
body{font:10pt/1.32 Arial,sans-serif;print-color-adjust:exact}
section{padding:0}.scroll{overflow:visible}table{font-size:8.5pt;table-layout:fixed}
th,td{white-space:normal;overflow-wrap:anywhere;padding:.42em .28em}
tr,li,.lead,.grid p{break-inside:avoid}h1,h2,h3,header{break-after:avoid}
thead{display:table-header-group}.grid{grid-template-columns:1fr 1fr}
}
"""


def render(d, stamp):
    lang = d['lang']
    def t(en,tr,de):
        return (en,tr,de)[('en','tr','de').index(lang)]
    def safe(x):
        return escape(str(x),quote=True)
    def n(v, places=2):
        text = f'{v:,.{places}f}'
        if places>2:
            text = text.rstrip('0').rstrip('.')
        if v and float(text.replace(',',''))==0:
            text = f'{v:.6g}'
        return text if lang=='en' else text.translate(str.maketrans(',.','.,'))
    def eur(v):
        return n(v)+' €'
    def table(key, title, headers, rows):
        thead = ''.join(f'<th scope="col">{s}</th>' for s in headers)
        body = ''.join('<tr><th scope="row">'+a+'</th>'+''.join(f'<td>{x}</td>' for x in cells)+'</tr>'
                       for a,*cells in rows)
        return (f'<h3 id="{key}-label">{title}</h3><div class="scroll" role="region" tabindex="0" aria-labelledby="{key}-label">'
                f'<table id="{key}" aria-labelledby="{key}-label"><thead><tr>{thead}</tr></thead><tbody>{body}</tbody></table></div>')
    x, p, term = d['inputs'], d['selected'], d['term']
    outlet, review, freight, offer, s = (x[k] for k in ('outlet','review','freight','offer','settings'))
    years = str(d['firstYear'])+'–'+str(d['endYear'])
    names = dict(current=t('No reservation','Rezervasyonsuz','Ohne Reservierung'),
                 full=t('Full term, annual','Tüm dönem, yıllık','Gesamtlaufzeit, jährlich'),
                 annual=t('Annual','Yıllık','Jährlich'),upfront=t('Prepaid','Peşin','Einmalig'))
    rates = dict(delivered=t('Delivered','Nakliye dahil','Komplettpreis'),
                 split=t('Gate + haulage','Kabul + taşıma','Annahme + Transport'))
    def describe(row,chosen=False):
        when = years if row['contract']=='full' else ''
        if row['starts']:
            when = (str(d['begin'])+'–'+str(d['end']) if chosen else
                    t('Starts','Başlangıç','Beginn')+' '+', '.join(map(str,row['starts'])))
        return ' · '.join(filter(None,[names[row['contract']],when,
            t('Digestion '+str(row['share'])+'%', 'Çürütme %'+str(row['share']), 'Vergärung '+str(row['share'])+'%'),rates[row['tariff']]]))
    title = t('Outlet decision brief','Alıcı tesis karar özeti','Entscheidungsblatt zur Abnahme')
    heading = f'<header><span>OpenEnviro · {title}</span><span>{years} · {safe(x["id"])} · v{x["revision"]}</span></header>'
    mode = dict(base=t('Base','Baz','Basis'),stress=t('Lower sales price','Düşük satış fiyatı','Geringerer Erlös'))
    flag = (t('Among the best fixed plans','En iyi sabit planlar arasında','Unter den besten festen Plänen') if p['winner']
            else t('Selected alternative','Seçilen alternatif','Gewählte Alternative'))
    year = t('Year','Yıl','Jahr')
    maxgap = t('Largest extra cost','En yüksek ek maliyet','Größte Mehrkosten')
    html = ['<!doctype html>',f'<html lang="{lang}"><head><meta charset="utf-8">',
            """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">""",
            '<meta name="viewport" content="width=device-width, initial-scale=1">',
            f'<title>{title} · {years}</title><style>{STYLE}</style></head><body><main><section>',
            heading,f'<h1 id="selection">{describe(p,True)}</h1>',
            '<p id="coverage">'+t('Years reserved in this plan','Bu planda rezervasyon yapılan yıl sayısı','Reservierte Jahre in diesem Plan')+
            ' · '+str(sum(y['covered'] for y in d['years']))+'</p>',
            f'<div class="lead">{flag} · {maxgap}<strong id="worst">{eur(p["worst"])}</strong>',
            ' / '.join(mode[v] for v in p['binding'])+'</div>',
            table('prices',t('One plan at both prices','İki fiyatta aynı plan','Ein Plan für beide Preise'),
                  [t('Case','Durum','Fall'),'€/kWh',t('Plan cost','Plan maliyeti','Plankosten'),
                   t('Lowest cost','En düşük maliyet','Geringste Kosten'),t('Difference','Fark','Differenz')],
                  [(label,n(d['exportPrice'][k],14),eur(p['cost'][k]),eur(d['minima'][k]),eur(p['regret'][k])) for k,label in mode.items()]),
            '<p class="note">'+t('Only export revenue changes. For each price subtract the cheapest feasible cost. Compare the larger gap. No probabilities assigned.',
            'Yalnızca elektrik satış geliri değişir. Her fiyatta plan maliyetinden en düşük uygun maliyet çıkarılır. Büyük fark karşılaştırılır. Olasılık atanmaz.',
            'Nur der Stromerlös ändert sich. Je Preis die niedrigsten zulässigen Kosten abziehen und die größere Differenz vergleichen. Keine Wahrscheinlichkeiten.')+'</p>',
            '<h2>'+t('Smallest maximum gap','En düşük azami fark','Kleinste maximale Differenz')+' · '+eur(d['minimum'])+'</h2>',
            '<p>'+t('Feasible choices','Uygun seçim sayısı','Zulässige Optionen')+' · '+str(d['evaluated'])+'</p>',
            '<ul id="winners">'+''.join('<li>'+describe(w)+'</li>' for w in d['winners'])+'</ul>']
    if p['starts']:
        html.append('<p>'+t('Equivalent starts for this selection','Bu seçimde eşit başlangıçlar','Gleichwertige Startjahre der Auswahl')+
                    ' · '+', '.join(map(str,p['starts']))+'</p>')
    stream = t('Cake','Katı fraksiyon','Feststoff') if outlet['stream']=='cake' else t('Liquid','Sıvı fraksiyon','Flüssigkeit')
    def item(label,*values):
        return '<p><b>'+label+'</b>'+' · '.join(safe(v) for v in values)+'</p>'
    html.extend(['<h2>'+t('Capacity and quotes','Kapasite ve teklifler','Kapazität und Angebote')+'</h2><div class="grid">',
        item(stream+' · '+t('Destination','Hedef tesis','Ziel'),outlet['destination'],outlet['treatment'],outlet['source']),
        item(t('Outlet limits, wet t/year','Alıcı sınırları, yaş t/yıl','Abnahmegrenzen, t nass/Jahr'),
             n(float(outlet['capacity']),6)+' → '+n(float(review['capacity']),6),review['source']),
        item(rates['delivered'],n(float(outlet['price']),6)+' €/t',outlet['source']),
        item(rates['split'],n(float(freight['gate']),6)+' €/t + '+n(float(freight['km']),6)+' km × '+n(float(freight['rate']),6)+' €/t·km',freight['source']),
        item(names['full'],eur(float(offer['annual'])),offer['date'],offer['source']),
        item(t('Window quotes','Dönem teklifleri','Laufzeitangebote')+' · '+
             str(int(term['end'])-int(term['start'])+1)+t(' years',' yıl',' Jahre'),names['annual']+' '+eur(float(term['annual'])),
             names['upfront']+' '+eur(float(term['upfront'])),term['date'],term['source']),'</div>',
        '<p class="note">'+t('Private screening record. Check that quotes apply to the selected dates. No booking, permit or external validation.',
           'Özel ön değerlendirme. Tekliflerin seçilen tarihlerde geçerli olduğunu doğrulayın. Rezervasyon yapılmadı. İzin ve dış doğrulama bekliyor.',
           'Vertrauliche Vorprüfung. Gültigkeit der Angebote für die gewählten Jahre prüfen. Keine Buchung, Genehmigung oder externe Prüfung.')+'</p>',
        '</section><section>',heading,
        '<h2>'+t('Annual commitments','Yıllık yükümlülükler','Jährliche Verpflichtungen')+'</h2>',
        '<p>'+describe(p,True)+' · '+n(d['unitPrice'],12)+' €/t</p>',
        table('capacity',stream+' · '+t('wet tonnes','yaş ton','Tonnen nass')+' · '+
              t('Primary limit','Birinci tesis sınırı','Primärgrenze')+' '+n(d['primaryLimit'],6),
              [year,t('Output','Üretim','Menge'),t('Primary','Birinci','Primär'),t('Outlet','İkinci','Sekundär'),
               t('Outlet limit','İkinci sınır','Grenze'),t('Free','Boş','Frei'),t('Reserved','Rezerve','Reserviert')],
              [(str(y['year']),*[n(y[k],9) for k in ('generated','primary','secondary','limit','headroom')],
                t('Yes','Evet','Ja') if y['covered'] else '—') for y in d['years']]),
        '<p class="note">'+t('No carryover. Annual fees apply even when there are no deliveries. A single upfront fee is paid at time zero.',
           'Kapasite devretmez. Teslimat olmasa da yıllık bedel ödenir. Peşin bedel başlangıçta tek seferde ödenir.',
           'Kein Übertrag. Jahresgebühren fallen auch ohne Lieferung an. Einmalzahlung zum Zeitpunkt null.')+'</p>',
        table('cash',t('Year-end flows and present values','Yıl sonu akışları ve bugünkü değerler','Jahresende und Barwerte')+
              ' · EUR '+str(d['firstYear'])+' · '+n(float(s['rate']),6)+'%',
              [year,t('Delivery','Teslimat','Lieferung'),t('Fee','Yıllık bedel','Gebühr'),t('Factor','Katsayı','Faktor'),
               t('Fee PV','Bedel BD','Gebühr BW'),t('Base PV','Baz BD','Basis BW'),t('Lower price PV','Düşük fiyat BD','Niedrig BW')],
              [(str(y['year']),n(y['charge']),n(y['annual']),n(y['factor'],8),n(y['feePV']),n(y['pv']['base']),n(y['pv']['stress'])) for y in d['years']]),
        '<h3>'+t('At time zero','Başlangıçta','Zum Zeitpunkt null')+' · '+t('Capital','Yatırım','Investition')+' '+eur(d['capital'])+
        ' · '+names['upfront']+' '+eur(d['upfront'])+'</h3>',
        '<p>'+t('Reservation fees at present value','Rezervasyon bedellerinin bugünkü değeri','Barwert der Reservierungsgebühren')+' · '+eur(p['fee'])+'</p>',
        '<p class="note">'+t('Plan cost = capital + prepayment + sum of yearly net present values. Delivery and annual fees are included once. Totals use unrounded values. Use the matching JSON to check the figures.',
         'Plan maliyeti = yatırım + peşin bedel + yıllık net bugünkü değerler toplamı. Teslimat ve yıllık bedeller bir kez dahildir. Toplamlar yuvarlamadan hesaplanır. Ayrıntılar eşleşen JSON dosyasındadır.',
         'Plankosten = Investition + Einmalzahlung + Summe der jährlichen Nettobarwerte. Lieferung und Jahresgebühren sind einmal enthalten. Summen vor Rundung. Details in der zugehörigen JSON-Datei.')+'</p>',
        '<small>JSON · SHA-256<br><code id="stamp">'+stamp+'</code></small>',
        '<small>'+t('Study','Çalışma','Studie')+' · <code>'+safe(x['basis'])+'</code></small>',
        '</section></main></body></html>'])
    return ''.join(html)
