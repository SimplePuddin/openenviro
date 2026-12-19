"""Private annual report and input-bound project evidence, with no network or client scripts."""
from decimal import localcontext
from html import escape
from io import BytesIO
import json
from zipfile import ZIP_STORED, ZipFile

from bounds import need
from city_format import read_history
from routing_evidence import sha, verify_routing
from routing_export import export_csv
from flow_evidence import export_flow, verify_flow
from tail_evidence import export_tail, verify_tail
from tail_report import LANGUAGES, stored_archive
from plant_evidence import export_plant, replay_plant, verify_plant
from storage_plan import size_storage

CITY = 'OpenEnviro_Compost.oecity'
PROCESS = 'OpenEnviro_Compost_Process.csv'
MARKET = 'OpenEnviro_Compost_Market.csv'
NAMES = {'route-csv': 'Routing.csv', 'flow-years': 'Sorting_Years.csv',
         'flow-ledger': 'Sorting_Materials.csv', 'tail-years': 'Residual_Years.csv',
         'tail-ledger': 'Residual_Materials.csv', 'tail-water': 'Site_Water.csv',
         'plant-process': PROCESS, 'plant-market': MARKET}


def tables(current):
    return {k: v for k, v in NAMES.items() if k != 'tail-water' or current['tail']['water'] is not None}


def price_floor(row):
    """Pickup price covering incremental cash costs at the stated quantity, with no capital recovery."""
    if row['net'] is None or not row['sold']:
        return None
    with localcontext() as ctx:
        ctx.prec = 50
        return (row['waterCost'] + row['haul'] + row['disposal']) / row['sold']


STYLE = """
*{box-sizing:border-box}body{margin:auto;max-width:80rem;font:16px/1.45 system-ui,sans-serif;color:#173544;
padding:2rem 4%;overflow-wrap:anywhere}h1,h2,h3{line-height:1.18}h1{margin:.35em 0}h2{margin:1.5em 0 .6em}
header{border-top:6px solid #08685c;padding-top:1em}small{color:#405f70}aside{background:#eef6f5;padding:1em;
border-radius:9px}dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(11em,1fr));gap:1em}
dd{margin:0;font-weight:bold;color:#085c52;font-variant-numeric:tabular-nums;font-size:1.35rem}
section{overflow-x:auto}section:focus{outline:3px solid #245683}table{border-collapse:collapse;overflow-wrap:normal;
width:100%;font-size:.92rem;font-variant-numeric:tabular-nums}td,th{padding:.55em;text-align:right;
border-bottom:1px solid #c7d8d8}th{color:#164855}td,tbody th{white-space:nowrap}tr:nth-child(even){background:#f1f6f6}
figure{margin:1em 0;display:flex;border-radius:4px;overflow:hidden;height:1.25em}
ul{list-style:none;padding:0;display:flex;gap:1em;flex-wrap:wrap}li{border-left:5px solid;padding-left:.55em}
@media print{@page{size:landscape;margin:12mm}body{max-width:none;font-size:9pt;padding:0}
td,th{padding:.38em}table{font-size:8pt}section{overflow:visible}h2{break-after:avoid}
tr,aside,header{break-inside:avoid}figure{print-color-adjust:exact}dd{font-size:12pt}}
"""


def page(current, lang, card_hash):
    i = LANGUAGES.index(lang)

    def tr(en, turkish, german):
        return (en, turkish, german)[i]

    def n(value):
        if value is None:
            return '—'
        text = format(value, '.10g') if value else '0'
        if '.' in text and 'e' not in text:
            text = text.rstrip('0').rstrip('.')
        return text if lang == 'en' else text.replace('.', ',')

    doc, p, r = current['doc'], current['plant'], current['routing']
    rows = replay_plant(current)
    design = next(y for y in rows if y['year'] == doc['parameters']['designYear']['value'])
    title = tr('From organics to pickup', 'Organik atıktan ürün teslimine', 'Vom Bioabfall zur Abnahme')
    stop = {'ok': tr('Within limits','Sınırlar içinde','Im Rahmen'),
            'empty': tr('No feed','Girdi yok','Kein Zulauf'),
            'over': tr('Over capacity','Kapasite aşıldı','Überlastet'),
            'full': tr('Landfill full','Depo dolu','Deponie voll'),
            'unresolved': tr('Open destination','Hedef belirsiz','Ziel offen')}
    sale = {'none': tr('No buyer','Alıcı yok','Keine Abnahme'),
            'quality': tr('On hold','Kalite onayı yok','Gesperrt'),
            'closed': tr('Out of term','Dönem dışı','Außerhalb'),
            'limit': tr('Capped','Sınırlı alım','Begrenzt'),
            'empty': tr('No stock','Stok yok','Kein Bestand'),
            'within': tr('Pickup','Teslim','Abnahme')}
    limits = {'area': tr('Land','Alan','Fläche'), 'fan': tr('Air','Hava','Luft'),
              'energy': tr('Energy','Enerji','Energie'), 'common': tr('Disposal','Depolama','Deponie')}
    html = [f'<!doctype html><html lang="{lang}"><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width,initial-scale=1">',
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
            f'<title>OpenEnviro · {title}</title><style>{STYLE}</style><main><header>',
            f'<b>OpenEnviro · r{doc["revision"]} · {rows[0]["year"]}–{rows[-1]["year"]} · EUR {escape(r["priceYear"])}</b>',
            f'<h1>{title}</h1><p>{escape(doc["title"])} · {escape(p["gate"])} → {escape(p["receiver"])}</p></header>']
    buyer = p['buyer']
    for label, layer in [(tr('Routing','Dağılım','Verteilung'), r), (current['flow']['receiver'], current['flow']),
                         (p['receiver'], current['tail']), (tr('Conversion','Dönüşüm','Umwandlung'), p)]:
        html.append(f'<small>{escape(label)} · {escape(layer["kind"])} · {escape(layer["source"])}</small><br>')
    if buyer:
        html.append(f'<p>{escape(buyer["name"])} · {escape(buyer["source"])} · {escape(buyer["start"])}–{escape(buyer["end"])}'
                    f' · {escape(buyer["capacity"])} t/a · {escape(buyer["price"])} EUR/t</p>')
    year = design['year']
    html.append(f'<h2>{year} · {stop[design["status"]]} · {sale[design["sale"]]}</h2><aside><dl>')
    for label, amount, unit in [
        (tr('Accepted feed','Kabul edilen','Angenommen'),design['feed'],'t'),
        (tr('Screened product','Elenmiş ürün','Siebprodukt'),design['product'],'t'),
        (tr('Buyer pickup','Alıcıya teslim','Abnahme'),design['sold'],'t'),
        (tr('Net cost','Net gider','Nettokosten'),design['net'],'EUR'),
        (tr('Change','Fark','Änderung'),design['delta'],'EUR'),
        (tr('Break-even price','Başabaş fiyatı','Kostendeckung'),price_floor(design),'EUR/t')]:
        html.append(f'<div><dt>{label}</dt><dd>{n(amount)} {unit}</dd></div>')
    html.append('</dl></aside>')
    html.append('<p>'+tr(
        'The price covers extra water, haul and disposal at the projected pickup. It excludes capital. A dash means no estimate can be issued. Quantities and revenue remain conditional when a limit fails.',
        'Başabaş fiyatı öngörülen teslim miktarında ek su, taşıma ve depolama giderlerini karşılar. Yatırım hariçtir. Çizgi hesap verilemediğini gösterir. Sınır aşıldığında miktar ve gelir koşullu kalır.',
        'Der Preis deckt zusätzliches Wasser, Transport und Entsorgung bei geplanter Abnahme. Investitionen bleiben außen vor. Ein Strich bedeutet keine Schätzung. Bei Grenzverletzungen bleiben Mengen und Erlös bedingt.')+'</p>')
    parts = [(tr('Product','Ürün','Produkt'),'product','#087766'),
             (tr('Screen rejects','Elek artığı','Siebreste'),'screen','#93461a'),
             (tr('Dry loss','Kuru kayıp','Trockenverlust'),'loss','#695092'),
             (tr('Removed water','Ayrılan su','Wasserabgang'),'removed','#315e97')]
    total = design['feed']+design['addition']
    html.append('<h3>'+tr('Wet mass with added water','Ek su dahil yaş kütle','Nassmasse mit Zusatzwasser')+
                f' · {n(total)} t</h3>')
    if total:
        html.append('<figure aria-hidden="true">')
        for _, key, color in parts:
            width = float(100*design[key]/total)
            html.append(f'<span style="width:{width:.8f}%;background:{color}"></span>')
        html.append('</figure>')
    html.append('<ul>')
    for label, key, color in parts:
        html.append(f'<li style="border-color:{color}">{label} · {n(design[key])} t</li>')
    html.append('</ul><h2>'+tr('Operating envelope','İşletme sınırları','Betriebsgrenzen')+'</h2><dl>')
    for label, key, unit in [(tr('Peak area','En büyük alan','Maximalfläche'),'area','m²'),
                             (tr('Peak air','En yüksek hava debisi','Maximale Luftmenge'),'hourly','m³/h'),
                             (tr('Peak blower use','En yüksek fan tüketimi','Maximaler Gebläsebedarf'),'kwh','kWh/a')]:
        html.append(f'<div><dt>{label}</dt><dd>{n(max(y[key] for y in rows))} {unit}</dd></div>')
    for label, key in [(tr('First overflow','İlk stok taşması','Erster Überlauf'),'overflow'),
                       (tr('First reserve deficit','İlk rezerv açığı','Erstes Reservedefizit'),'designMargin'),
                       (tr('First space deficit','İlk hacim açığı','Erstes Volumendefizit'),'remaining')]:
        first = next((y['year'] for y in rows if (y[key]>0 if key=='overflow' else y[key]<0)), '—')
        html.append(f'<div><dt>{label}</dt><dd>{first}</dd></div>')
    html.append('</dl><p>'+tr(
        'Landfill deficits cover assigned tonnes. The blower draws on the existing receiver electricity budget. The separate water treatment estimate is excluded.',
        'Depolama açıkları atanmış tonajı kapsar. Fan mevcut alıcının elektrik bütçesini kullanır. Ayrı su arıtma gideri hariçtir.',
        'Deponiedefizite betreffen zugewiesene Mengen. Das Gebläse nutzt das bestehende Strombudget der Anlage. Die separate Wasserbehandlung bleibt ausgeklammert.')+'</p>')

    plan = size_storage(p, rows)
    html.append('<h2>'+tr('Avoiding stock overflow','Stok taşmasını önleme','Lagerüberlauf vermeiden')+'</h2>')
    html.append('<p>'+tr(
        'Two separate sizing options for the full period. Each keeps the other limit unchanged. Storage starts empty. Product carries forward without ageing. Values round up to kg.',
        'Tüm dönem için iki ayrı seçenek. Her biri diğer sınırı sabit tutar. Depo boş başlar ve ürün kayıpsız devreder. Değerler kg düzeyinde yukarı yuvarlanır.',
        'Zwei getrennte Optionen für den gesamten Zeitraum. Die jeweils andere Grenze bleibt fest. Leeres Anfangslager, verlustfreier Übertrag. Auf volle kg aufgerundet.')+'</p><dl>')
    for label, key, unit in [
        (tr('Storage at current pickup','Mevcut alımla gerekli stok alanı','Lager bei heutiger Abnahme'), 'storageKg', 'kg'),
        (tr('First peak','İlk tepe yılı','Erste Spitze'), 'peakYear', ''),
        (tr('Pickup at current storage','Mevcut depoyla gerekli yıllık alım','Abnahme bei heutigem Lager'), 'pickupKg', 'kg/a')]:
        value = plan[key]
        html.append(f'<div><dt>{label}</dt><dd>{value if value is not None else "—"} {unit}</dd></div>')
    html.append('</dl>')
    if plan['blockedYear'] is not None:
        html.append('<p>'+str(plan['blockedYear'])+' · '+tr(
            'No finite pickup rate in eligible years can prevent this overflow. Review storage or pickup dates.',
            'Uygun yıllardaki alım miktarını artırmak bu taşmayı önleyemez. Stok kapasitesini veya takvimi incele.',
            'Mehr Abnahme in zulässigen Jahren verhindert diesen Überlauf nicht. Lager oder Zeitfenster prüfen.')+'</p>')
    elif plan['window']:
        start, end = plan['window']
        html.append('<p>'+tr('Binding interval','Belirleyici dönem','Maßgeblicher Zeitraum')+f' · {start}–{end}</p>')
    if buyer:
        without = replay_plant(dict(current, plant=dict(p, buyer=None)))
        alt = next(y for y in without if y['year']==year)
        html.append('<aside><b>'+tr('Without a buyer','Alıcı olmadan','Ohne Abnehmer')+f' · {year}</b><p>'+
                    tr('Net cost','Net gider','Nettokosten')+' · '+n(alt['net'])+' EUR · '+
                    tr('Returned','Depoya dönen','Deponie')+' · '+n(alt['returned'])+' t · '+
                    tr('Open destination','Hedefi belirsiz','Ziel offen')+' · '+n(alt['open'])+' t</p></aside>')

    def table(heading, headings, keys):
        html.append(f'<h2>{heading}</h2><section tabindex="0" aria-label="{heading}"><table><thead><tr>')
        html.extend(f'<th scope="col">{label}</th>' for label in headings.split('|'))
        html.append('</tr></thead><tbody>')
        for y in rows:
            html.append(f'<tr><th scope="row">{y["year"]}</th>')
            for key in keys.split():
                if key == 'status':
                    cell = ' · '.join(limits.get(f, f) for f in y['flags']) or stop[y[key]]
                elif key == 'sale':
                    cell = sale[y[key]]
                else:
                    cell = n(y[key])
                html.append(f'<td>{escape(cell)}</td>')
            html.append('</tr>')
        html.append('</tbody></table></section>')

    table(tr('Stock and disposition','Stok ve dağılım','Bestand und Verbleib')+' · t',
          tr('Year|Opening|Product|Buyer|Sold|Closing|Overflow|Returned|Open',
             'Yıl|Açılış|Ürün|Alıcı|Satış|Kapanış|Taşma|Depoya|Belirsiz',
             'Jahr|Anfang|Produkt|Abnahme|Verkauf|Ende|Überlauf|Deponie|Offen'),
          'opening product sale sold closing overflow returned open')
    table(tr('Annual cost','Yıllık gider','Jahreskosten')+' · EUR',
          tr('Year|Status or limits|Baseline|Water|Freight|Disposal|Revenue|Net|Δ',
             'Yıl|Durum veya sınır|Önceki|Su|Taşıma|Depolama|Gelir|Net|Δ',
             'Jahr|Status oder Grenze|Basis|Wasser|Transport|Deponie|Erlös|Netto|Δ'),
          'status baseline waterCost haul disposal revenue net delta')
    html.append('<p>'+tr(
        'Planning assumptions only. Neither saleability nor actual emissions have been verified. The CSV files describe successive alternatives. Do not sum their totals. The recovery file includes private history.',
        'Ön değerlendirme. Satılabilirlik ve gerçek emisyonlar doğrulanmadı. CSV dosyaları ardışık seçenekleri gösterir. Toplamlarını birbirine ekleme. Kurtarma dosyası özel geçmişi içerir.',
        'Planungsannahmen. Marktfähigkeit und tatsächliche Emissionen sind ungeprüft. Die CSV-Dateien zeigen aufeinander aufbauende Varianten. Summen getrennt betrachten. Die Sicherung enthält den privaten Verlauf.')+'</p>')
    html.append(f'<small>compost-receiver-v1 · OE-CITY/5 · SHA-256 {card_hash}</small></main></html>')
    return ''.join(html).encode('utf-8')


def _archive(current, lang, files):
    files['report.html'] = page(current, lang, sha(files[CITY]))
    manifest = dict(schema='oe-compost-report/1', lang=lang, revision=current['doc']['revision'],
                    model='compost-receiver-v1', scientificAcceptance='NOT_ASSERTED',
                    sha256={name: sha(data) for name, data in files.items()})
    files['manifest.json'] = json.dumps(manifest, sort_keys=True, indent=2).encode('ascii')
    return stored_archive(files)


def build_plant_report(view, card, lang):
    current = read_history(card)['current']
    need(lang in LANGUAGES and 'plant' in current and all(view.get(k)==v for k,v in current.items()), 'Report revision')
    files = {CITY: card}
    for op, name in tables(current).items():
        if op == 'route-csv':
            files[name] = export_csv(view, card)
        else:
            exporter = {'flow':export_flow, 'tail':export_tail, 'plant':export_plant}[op.split('-')[0]]
            files[name] = exporter(view, card, op)
    return _archive(current, lang, files)


def verify_plant_report(raw, card, process, market, lang):
    """Reject reordered, missing or extraneous data. No paths are ever extracted."""
    current = read_history(card)['current']
    need('plant' in current and lang in LANGUAGES and 0 < len(raw) <= 16*1024*1024, 'Compost report')
    names = tables(current)
    files = {CITY:card}
    with ZipFile(BytesIO(raw)) as z:
        need(z.namelist() == [CITY, *names.values(), 'report.html', 'manifest.json'] and
             all(x.compress_type==ZIP_STORED and 0<x.file_size<=4*1024*1024 for x in z.infolist()), 'Report inventory')
        for op, name in names.items():
            data = files[name] = z.read(name)
            if op == 'route-csv':
                verify_routing(card, data)
            elif op.startswith('flow-'):
                verify_flow(card, data, op=='flow-years')
            elif op.startswith('tail-'):
                verify_tail(card, data, op)
            else:
                verify_plant(card, data, op)
    need(files[PROCESS]==process and files[MARKET]==market, 'Compost report downloads')
    need(raw == _archive(current, lang, files), 'Compost report bytes')
    return dict(status='PASS', sha256=sha(raw), revision=current['doc']['revision'], lang=lang, tables=len(names))
