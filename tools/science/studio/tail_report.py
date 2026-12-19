"""Reproducible, private report from an approved revision and its verified CSV bytes."""
from decimal import ROUND_CEILING, localcontext
from html import escape
from io import BytesIO
import json
from zipfile import ZipFile, ZipInfo

from bounds import need
from city_format import read_history
from routing_evidence import sha, val
from tail_evidence import export_tail, replay_tail, verify_tail
from tail_water_evidence import water_rows

CITY = 'OpenEnviro_Residual.oecity'
FILES = {'tail-years': 'OpenEnviro_Residual_Years.csv', 'tail-ledger': 'OpenEnviro_Residual_Ledger.csv',
         'tail-water': 'OpenEnviro_Residual_Water.csv'}
LANGUAGES = ('en', 'tr', 'de')


def indicators(current):
    """Peak daily rates at the declared calendar and horizon volume with reserve."""
    t = current['tail']
    years = replay_tail(current)
    water = water_rows(t['water'], [y['year'] for y in years]) if t['water'] else []
    with localcontext() as ctx:
        # Replay uses 90 significant digits. Keep a guard band when an
        # intermediate division repeats at an exact whole-unit boundary.
        ctx.prec = 90
        def ceiling(number):
            with localcontext() as final:
                final.prec = 70
                return int((+number).to_integral_value(rounding=ROUND_CEILING))

        eligible = [y['requested'] for y in years if y['reason'] in ('within', 'limit')]
        wet = ceiling(max(eligible, default=0)/val(t['days']))
        hydraulic = ceiling(max(w['collected'] for w in water)/val(t['water']['days'])) if water else None
        last = years[-1]
        mass = sum(y['common'] for y in years)
        footprint = ceiling(mass*(100+val(t['cover']))*(100+val(t['reserve']))/(10000*val(t['density'])))
        # Do not present a unique requirement if any earlier destination is still open.
        return years, water, dict(receiver=wet, water=hydraulic,
                                  volume=None if last['uncertain'] else footprint,
                                  reserve=next((y['year'] for y in years if y['designMargin'] < 0), None),
                                  full=next((y['year'] for y in years if y['remaining'] < 0), None))


def page(current, lang, recovery_sha):
    def tr(en, turkish, german):
        return (en, turkish, german)[LANGUAGES.index(lang)]

    def number(x):
        if x is None:
            return '—'
        value = format(x, '.10g') if x else '0'
        if 'e' not in value and '.' in value:
            value = value.rstrip('0').rstrip('.')
        return value if lang == 'en' else value.replace('.', ',')

    years, water, limits = indicators(current)
    doc, route, flow, t = (current[k] for k in ('doc', 'routing', 'flow', 'tail'))
    title = tr('Residuals and site capacity', 'Kalıntılar ve saha kapasitesi', 'Reststoffe und Standortkapazität')
    html = [f'<!doctype html><html lang="{lang}"><meta charset="utf-8">',
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">',
            '<meta name="viewport" content="width=device-width,initial-scale=1">',
            f'<title>OpenEnviro · {title}</title><style>',
            '''body{max-width:76rem;margin:2em auto;padding:0 4%;font:1rem/1.5 system-ui;color:#132f3d;
            overflow-wrap:anywhere}h1,h2{line-height:1.18}h2{margin-top:2rem}article{border-left:4px solid #146d65;
            padding:.4em 1em;background:#eff7f5}section{overflow-x:auto}td,th[scope=row]{white-space:nowrap}table{overflow-wrap:normal;border-collapse:collapse;
            font-variant-numeric:tabular-nums;width:100%}td,th{text-align:right;padding:.55em;border-bottom:1px solid #c9d9dc}
            th{color:#134a52}tr:nth-child(even){background:#eff7f5}
            dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(11em,1fr));gap:1em}
            dd{margin:0;font-size:1.4em;font-weight:700;color:#095e56}small{color:#355b62}
            @media print{@page{size:landscape;margin:12mm}body{font-size:9pt;padding:0;margin:0}
            th,td{padding:.36em}section{overflow:visible}tr,article{break-inside:avoid}h2{break-after:avoid}}''',
            '</style><main>', f'<strong>OpenEnviro · r{doc["revision"]} · {years[0]["year"]}–{years[-1]["year"]}</strong>',
            f'<h1>{title}</h1><article><h2>{escape(doc["title"])}</h2>']
    for name, obj in [(tr('Routing','Dağılım','Verteilung'), route), (flow['receiver'], flow), (t['receiver'], t)]:
        html.append(f'<p><b>{escape(name)}</b> · {escape(obj["kind"])} · {escape(obj["source"])}</p>')
    html.append('</article><h2>'+tr('Capacity checks', 'Kapasite kontrolleri', 'Kapazitätsprüfung')+'</h2><dl>')
    for key, label, unit in [
        ('receiver', tr('Eligible peak','Uygun en yüksek yük','Zulässige Spitzenlast'), 't/d'),
        ('water', tr('Peak collection','En yüksek toplama','Maximale Fassung'), 'm³/d'),
        ('volume', tr('Including reserve','Rezerv dahil','Mit Reserve'), 'm³'),
        ('reserve', tr('First reserve deficit','İlk rezerv açığı','Erstes Reservedefizit'), ''),
        ('full', tr('First volume deficit','İlk hacim açığı','Erstes Volumendefizit'), '')]:
        x = limits[key]
        html.append(f'<div><dt>{label}</dt><dd>{x if x is not None else "—"} {unit}</dd></div>')
    html.append('</dl><p>'+tr(
        'Daily peaks divide the largest eligible annual request during operation and largest annual collection by their respective operating days. Volume uses current routing. Requirements round up to whole units. Unassigned waste suppresses the volume estimate. Deficit years use assigned tonnes only.',
        'Günlük yükler, çalışılan yıllarda kaliteyi geçen en yüksek yıllık talep ve en yüksek yıllık toplama miktarının ilgili çalışma günlerine bölünmesiyle bulunur. Hacim mevcut dağılıma dayanır. Gereksinimler tam birime yukarı yuvarlanır. Hedefi belirsiz atık varsa toplam hacim verilmez. Açık yılları yalnızca atanmış tonajı kapsar.',
        'Tageswerte teilen die höchste zulässige Jahresanfrage im Betriebszeitraum und die größte erfasste Jahresmenge durch die jeweiligen Betriebstage. Das Volumen folgt der aktuellen Verteilung. Bedarf auf ganze Einheiten aufgerundet. Offene Ziele sperren den Volumenbedarf. Defizitjahre berücksichtigen nur zugewiesene Mengen.')+'</p>')

    def table(title, labels, keys, rows):
        html.extend([f'<h2>{title}</h2><section tabindex="0" aria-label="{title}"><table><thead><tr>',
                     *[f'<th scope="col">{s}</th>' for s in labels.split('|')], '</tr></thead><tbody>'])
        for row in rows:
            html.append(f'<tr><th scope="row">{row["year"]}</th>')
            html.extend(f'<td>{number(row[k])}</td>' for k in keys.split())
            html.append('</tr>')
        html.append('</tbody></table></section>')

    table(tr('Network','Ağ','Netz')+' · EUR '+escape(route['priceYear']),
          tr('Year|Request t|Accepted t|Refused t|Bypass t|Landfill t|Open t|Free m³|EUR|Δ EUR',
             'Yıl|Talep t|Kabul t|Ret t|Baypas t|Depolama t|Açık t|Boş m³|EUR|Δ EUR',
             'Jahr|Anfrage t|Annahme t|Abgelehnt t|Bypass t|Deponie t|Offen t|Frei m³|EUR|Δ EUR'),
          'requested accepted refused bypass common unresolved remaining total delta', years)
    html.append('<p>'+tr(
        'Δ compares annual costs to the primary sorting case. A dash marks an unavailable value or no deficit in this period. See the annual CSV for status and limits.',
        'Δ yıllık maliyeti ilk ayırma senaryosuyla karşılaştırır. Çizgi, değer verilemediğini veya dönemde açık oluşmadığını gösterir. Durum ve sınırlar yıllık CSV dosyasındadır.',
        'Δ vergleicht Jahreskosten mit der primären Sortierung. Ein Strich kennzeichnet fehlende Werte oder kein Defizit im Zeitraum. Status und Grenzen stehen in der Jahres-CSV.')+'</p>')
    if water:
        table(tr('Separate water balance','Ayrı su dengesi','Separate Wasserbilanz'),
              tr('Year|Collected m³|Treated m³|Bypass m³|Leakage m³|COD in kg|kWh|EUR',
                 'Yıl|Toplanan m³|Arıtılan m³|Baypas m³|Sızıntı m³|Giriş KOİ kg|kWh|EUR',
                 'Jahr|Gefasst m³|Behandelt m³|Bypass m³|Verlust m³|CSB zu kg|kWh|EUR'),
              'collected treated bypass leakage codIn kwh total', water)
    else:
        html.append('<p>'+tr('No water inputs.', 'Su girdisi yok.', 'Keine Wasserdaten.')+'</p>')
    html.append('<p>'+tr(
        'Screening only. Treatment costs are separate. Annual averages do not establish storm capacity, compliance or actual product yields. This file includes private project history in the accompanying recovery copy.',
        'Ön değerlendirme. Arıtma maliyeti ayrıdır. Yıllık ortalamalar taşkın kapasitesini, mevzuata uyumu veya gerçek ürün verimini kanıtlamaz. Birlikte verilen kurtarma dosyası özel proje geçmişini içerir.',
        'Vorauswertung. Behandlungskosten separat. Jahresmittel belegen weder Starkregenkapazität noch Konformität oder reale Ausbeute. Die beigefügte Sicherung enthält den privaten Projektverlauf.')+'</p>')
    html.append(f'<small>residual-network-v1 · OE-CITY/4 · SHA-256 {recovery_sha}</small></main></html>')
    return ''.join(html).encode('utf-8')


def build_report(view, recovery, lang):
    need(lang in LANGUAGES, 'Report language')
    current = read_history(recovery)['current']
    need('tail' in current and all(current[k] == view.get(k) for k in current), 'Report revision')
    files = {CITY: recovery}
    for op, name in FILES.items():
        if op != 'tail-water' or current['tail']['water'] is not None:
            files[name] = export_tail(view, recovery, op)
    return _archive(current, lang, files)


def _archive(current, lang, files):
    recovery = files[CITY]
    files['report.html'] = page(current, lang, sha(recovery))
    manifest = dict(schema='oe-residual-report/1', lang=lang, revision=current['doc']['revision'],
                    model='residual-network-v1', scientificAcceptance='NOT_ASSERTED',
                    sha256={name: sha(data) for name, data in files.items()})
    files['manifest.json'] = json.dumps(manifest, sort_keys=True, indent=2).encode('ascii')
    return stored_archive(files)


def stored_archive(files):
    # Fixed metadata gives identical bytes across supported operating systems.
    out = BytesIO()
    with ZipFile(out, 'w') as archive:
        for name, data in files.items():
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100600 << 16
            archive.writestr(info, data)
    return out.getvalue()


def verify_report(raw, recovery, tables, lang):
    # Rebuild directly from the independently verified files without extracting untrusted paths.
    current = read_history(recovery)['current']
    need(lang in LANGUAGES and 'tail' in current, 'Report type')
    files = {CITY: recovery}
    required = [op for op in FILES if op != 'tail-water' or current['tail']['water'] is not None]
    need(set(tables) == set(required), 'Report tables')
    for op in required:
        verify_tail(recovery, tables[op], op)
        files[FILES[op]] = tables[op]
    need(raw == _archive(current, lang, files), 'Report bytes')
    return dict(status='PASS', sha256=sha(raw), revision=current['doc']['revision'], lang=lang)
