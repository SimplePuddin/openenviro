"""Read-only numeric exports of an issued municipal comparison, without macros or formulas."""
import csv
from io import BytesIO, StringIO
from math import isfinite
import re
from xml.sax.saxutils import escape
from zipfile import ZipFile, ZipInfo, ZIP_STORED

from bounds import need


# Machine-readable CSV and localized annual worksheet share a single row model.
ANNUAL = (
    'share_pct year feasible flags accepted_t diverted_t compost_t common_t sold_t emitted_nm3 '
    'net_electric_kwh volume_m3 cake_t liquid_t side_t closing_t remaining_m3 reserve_m3 '
    'pv_base_eur pv_stress_eur delta_common_t delta_net_electric_kwh delta_pv_base_eur '
    'delta_pv_stress_eur delta_emitted_nm3 delta_sold_t fixed_eur processing_eur disposal_eur '
    'digestate_eur sales_eur electric_eur stress_electric_eur base_eur stress_eur factor '
    'plan_flags network_flags'
).split()

INPUTS = (
    ('horizon', 'years', 'Study length|İnceleme süresi|Prüfdauer'),
    ('rate', '%', 'Real discount rate|Reel iskonto oranı|Realer Diskontsatz'),
    ('budget', 'EUR', 'Investment budget|Yatırım bütçesi|Investitionsbudget'),
    ('capital', 'EUR/m³', 'Capital cost per working volume|Çalışma hacmi başına yatırım|Investition je Arbeitsvolumen'),
    ('power', 'EUR/kWh', 'Electricity price|Elektrik fiyatı|Strompreis'),
    ('stress', '%', 'Export price drop|Elektrik satış fiyatı düşüşü|Erlösrückgang Strom'),
    ('fixed', 'EUR/year', 'Fixed annual cost|Yıllık sabit gider|Jährliche Fixkosten'),
    ('compostCost', 'EUR/t', 'Compost feed|Kompost girdisi|Komposteinsatz'),
    ('adCost', 'EUR/t', 'Digester feed|Çürütme girdisi|Gärzulauf'),
    ('disposal', 'EUR/t', 'Common disposal|Ortak bertaraf|Gemeinsame Entsorgung'),
    ('digestate', 'EUR/t', 'Cake and liquid|Katı ve sıvı çıkış|Kuchen und Flüssigkeit'),
    ('sale', 'EUR/t', 'Sold compost|Satılan kompost|Verkaufter Kompost'),
    ('capacity', 't/day', 'Digester intake capacity|Çürütme kabul kapasitesi|Annahmekapazität'),
    ('reactor', 'm³', 'Reactor space limit|Reaktör hacim sınırı|Reaktorgrenze'),
    ('cakeLimit', 't/year', 'Cake outlet capacity|Katı çıkış kapasitesi|Feststoffabnahme'),
    ('liquidLimit', 't/year', 'Liquid outlet capacity|Sıvı çıkış kapasitesi|Flüssigabnahme'),
    ('sideLimit', 't/year', 'NH₃ + H₂S outlet capacity|NH₃ + H₂S çıkış kapasitesi|NH₃ + H₂S Abnahme'),
    ('methaneCap', 'Nm³/year', 'Digestion CH₄ emission cap|Çürütme CH₄ salım sınırı|Emissionsgrenze CH₄'),
    ('conversion', '%', 'Substrate conversion|Substrat dönüşümü|Substratumsatz'),
    ('capture', '%', 'Gas capture|Gaz yakalama|Gaserfassung'),
    ('chp', '%', 'CHP share of captured gas|Gazın kojenerasyon payı|BHKW-Anteil am erfassten Gas'),
    ('water', 't/t', 'Added water per wet tonne|Yaş ton başına ek su|Zugabewasser je Nasstonne'),
    ('aux', 'kWh/t', 'Auxiliary power per wet tonne|Yaş ton başına iç tüketim|Eigenverbrauch je Nasstonne'),
)


def _annual(study):
    def delta(a, b, key):
        return a[key] - b[key] if a and b else None
    for p in study['plans']:
        reasons = '|'.join(v['code'] for v in p['violations'])
        for y, ref in zip(p['years'], study['plans'][0]['years'], strict=True):
            cost, zero = y['costs'] or {}, ref['costs'] or {}
            need(y['year'] == ref['year'] and bool(cost) == p['feasible'], 'Annual data mismatch')
            yield [
                p['share'], y['year'], int(p['feasible']), '|'.join(y['flags']),
                *(y[k] for k in ('accepted', 'diverted', 'compost', 'common', 'sold', 'emitted',
                                  'netElectric', 'volume', 'cake', 'liquid', 'side', 'closing',
                                  'remaining', 'designMargin')),
                cost.get('pvBase'), cost.get('pvStress'), delta(y, ref, 'common'), delta(y, ref, 'netElectric'),
                delta(cost, zero, 'pvBase'), delta(cost, zero, 'pvStress'), delta(y, ref, 'emitted'),
                delta(y, ref, 'sold'),
                *(cost.get(k) for k in ('fixed', 'processing', 'disposal', 'digestate', 'sales',
                                       'electric', 'stressElectric', 'base', 'stress', 'factor')),
                reasons, '|'.join(y['networkLimits'])
            ]


def _safe_csv(value):
    if isinstance(value, str) and re.match(r'^[\s\x00-\x1f\ufeff]*[=+@\-]', value):
        return "'" + value
    return value


def csv_bytes(report):
    """Share-major annual data. Text from free-form project notes stays outside the CSV."""
    s = report['study']
    stream = StringIO(newline='')
    writer = csv.writer(stream, lineterminator='\r\n')
    ids = ['signature', 'focus_pct', 'basis', 'recovery', 'project_id', 'revision', 'scenario',
           'input_kind', 'price_year', 'project_end_year', 'study_end_year', 'operating_days', 'model']
    inputs = ['input_' + k + '_' + unit.replace('/', '_per_').replace('%', 'pct').replace('³', '3').lower()
              for k, unit, _ in INPUTS]
    writer.writerow([*ANNUAL, *ids, *inputs])
    meta = [report['signature'], report['focus'], s['basis'], s['recovery'], s['id'], s['revision'],
            s['scenario'], s['kind'], s['firstYear'], s['lastYear'], s['endYear'], s['days'], report['schema'],
            *(s['settings'][k] for k, _, _ in INPUTS)]
    for row in _annual(s):
        need(len(row) == len(ANNUAL), 'Annual column count')
        writer.writerow(_safe_csv(v) for v in row + meta)
    return stream.getvalue().encode('utf-8-sig')


def _sheets(report):
    index = ('en', 'tr', 'de').index(report['lang'])

    def tr(labels):
        return labels.split('|')[index]

    def line(*columns):
        return [tr(text) if '|' in text else text for text in columns]

    s, focus = report['study'], report['focus']
    period = f"{s['firstYear']}–{s['endYear']}"
    money = f"EUR {s['firstYear']}"
    decision = tr('Digestion share|Çürütme payı|Gäranteil') + ' (%)'
    focus_label = tr('Selected share|Seçilen pay|Gewählter Anteil') + f' · {focus}%'
    year = tr('Year|Yıl|Jahr')
    base = tr('Base PV|Baz bugünkü değer|Basisbarwert')
    stress = tr('Stress PV|Düşük fiyatla değer|Stressbarwert')
    regret = tr('Maximum regret|En yüksek ek maliyet|Maximale Mehrkosten')
    overview = tr('Overview|Özet|Übersicht')
    scenario = tr('Synthetic screening|Sentetik ön inceleme|Synthetische Vorprüfung')
    cost_note = tr('Missing amounts are unavailable. Fees use real start-year EUR.|Boş tutarlar hesaplanamadı. Sabit başlangıç yılı avrosu kullanıldı.|Fehlende Beträge sind nicht verfügbar. Reale EUR des Startjahres.')
    zero = tr('No feasible plan|Uygun seçenek yok|Keine zulässige Variante')
    rows = []
    for key, label in [('base', base), ('stress', stress), ('regret', regret)]:
        winner = next((p for p in s['plans'] if p['share'] == s['winners'][key]), None)
        rows.append([label, winner['share'] if winner else None, winner[key] if winner else None,
                     tr('Lowest feasible value|En düşük uygun değer|Niedrigster zulässiger Wert') if winner else zero])
    rows.extend([
        [focus_label, focus, None, s['title']],
        [tr('Feasible plans|Uygun seçenekler|Zulässige Varianten'), None, None,
         str(sum(int(p['feasible']) for p in s['plans'])) + ' / 5'],
        [tr('Scope|Kapsam|Umfang'), None, None, cost_note],
        [tr('Timing|Zamanlama|Zeitbezug'), None, None,
         tr('Peak volume paid upfront. Year-end operating flows.|En yüksek hacim için yatırım başta ödenir. Yıllık akışlar yıl sonundadır.|Spitzenvolumen zu Beginn bezahlt. Betriebskosten zum Jahresende.')],
        [tr('Risk|Risk|Risiko'), None, None,
         tr('Only electricity exports face the price cut. No probabilities assigned.|Düşüş yalnız elektrik satış fiyatına uygulanır. Olasılık atanmadı.|Preissenkung nur für Stromverkauf. Keine Wahrscheinlichkeiten.')],
        [regret, None, None,
         tr('Larger cost gap to each market minimum. Ties favor the smaller share.|İki piyasada en düşük maliyete göre farkların büyüğü. Eşitlikte düşük pay seçilir.|Größerer Abstand zum jeweiligen Marktminimum. Bei Gleichstand kleinerer Anteil.')],
        [tr('Physical flows|Fiziksel akışlar|Stoffströme'), None, None,
         tr('Excluded plans show conditional quantities only. No cost ranking.|Elenen planlarda yalnız koşullu miktarlar bulunur. Maliyet sırası verilmez.|Ausgeschlossene Pläne zeigen nur bedingte Mengen. Keine Kostenrangfolge.')],
        [tr('Limitations|Sınırlamalar|Grenzen'), None, None,
         tr('No field validation, taxes, financing, terminal credits or full life cycle.|Saha doğrulaması, vergiler, finansman, son stok geliri ve yaşam döngüsü kapsam dışıdır.|Keine Feldprüfung, Steuern, Finanzierung, Restwerte oder Lebenszyklusbilanz.')],
        [tr('Project end|Proje sonu|Projektende'), None, None,
         str(s['lastYear']) + ' · ' + tr('Later years beyond the study are unchecked.|İnceleme dönemi sonrası denetlenmedi.|Jahre nach dem Prüfzeitraum ungeprüft.')],
    ])
    yield overview, period + '  ·  ' + scenario, line('Criterion|Ölçüt|Kriterium', decision, money, 'Interpretation|Yorum|Einordnung'), rows, [32, 19, 24, 68], 1

    units = dict(adCapacity='t', reactor='m³', cake='t', liquid='t', full='m³',
                 reserve='m³', methane='Nm³', side='t', budget='EUR')
    plans = []
    for p in s['plans']:
        reason = ' · '.join(v['code'] + (' '+str(v['year']) if v['year'] is not None else '') +
                           (f" (+{v['excess']:.8g} {units[v['code']]})" if v['excess'] is not None else '')
                           for v in p['violations'])
        plans.append([p['share'], tr('Eligible|Uygun|Zulässig') if p['feasible'] else tr('Excluded|Elendi|Ausgeschlossen'),
                      *(p[k] for k in ('volume','capex','base','stress','regret','diverted','common','emitted',
                                       'netElectric','sold')), reason])
    yield tr('Plans|Seçenekler|Varianten'), money + ' · ' + period + ' · ' + cost_note, line(
        decision, 'Eligibility|Uygunluk|Zulassung', 'Reactor m³|Reaktör m³|Reaktor m³',
        'Capital EUR|Yatırım EUR|Kapital EUR', base+' EUR', stress+' EUR', regret+' EUR',
        'Digestion t|Çürütme t|Vergärung t', 'Disposal t|Bertaraf t|Entsorgung t',
        'CH₄ ↑ Nm³', 'Net kWh|Net kWh|Netto kWh', 'Sold t|Satılan t|Verkauft t',
        'First violation and excess|İlk ihlal ve aşım|Erster Verstoß und Fehlbetrag'), plans, [17]*12+[54], 1

    headers = line(decision, year, 'Eligible 1/0|Uygun 1/0|Zulässig 1/0', 'Year codes|Yıl kodları|Jahrescodes',
        'Accepted t|Kabul t|Annahme t', 'Digestion t|Çürütme t|Vergärung t', 'Compost feed t|Kompost girdisi t|Kompostzulauf t',
        'Disposal t|Bertaraf t|Entsorgung t', 'Sold t|Satılan t|Verkauft t', 'CH₄ ↑ Nm³',
        'Net kWh|Net kWh|Netto kWh', 'Reactor m³|Reaktör m³|Reaktor m³', 'Cake t|Katı t|Feststoff t',
        'Liquid t|Sıvı t|Flüssig t', 'NH₃ + H₂S t', 'End stock t|Son stok t|Endbestand t',
        'Space left m³|Kalan hacim m³|Freiraum m³', 'Design margin m³|Tasarım payı m³|Auslegungsreserve m³',
        base+' EUR', stress+' EUR', 'Δ disposal t|Δ bertaraf t|Δ Entsorgung t', 'Δ net kWh|Δ net kWh|Δ netto kWh',
        'Δ '+base+' EUR', 'Δ '+stress+' EUR', 'Δ CH₄ ↑ Nm³', 'Δ sold t|Δ satılan t|Δ Verkauf t',
        'Fixed EUR|Sabit EUR|Fix EUR','Process EUR|İşlem EUR|Prozess EUR','Disposal EUR|Bertaraf EUR|Entsorgung EUR',
        'Digestate EUR|Çürüme kalıntısı EUR|Gärrest EUR', 'Compost sales EUR|Kompost satışı EUR|Komposterlös EUR',
        'Power EUR|Elektrik EUR|Strom EUR', 'Reduced power EUR|Düşük fiyatta gelir EUR|Strom bei Preisfall EUR',
        'Base cost EUR|Baz gider EUR|Basiskosten EUR', 'Stress cost EUR|Düşük fiyatta gider EUR|Stresskosten EUR',
        'Discount factor|İskonto çarpanı|Diskontfaktor', 'Plan codes|Plan kodları|Plancodes', 'Network codes|Ağ kodları|Netzcodes')
    yield tr('Annual|Yıllık|Jahreswerte'), money+' · '+tr('Δ against 0% in the same year. Positive electricity is revenue. CH₄ ↑ is digester release.|Δ aynı yılda %0 paya göre fark. Pozitif elektrik tutarı gelir, CH₄ ↑ çürütücü salımıdır.|Δ gegenüber 0% im selben Jahr. Positiver Stromwert ist Erlös. CH₄ ↑ bezeichnet Emissionen.'), headers, list(_annual(s)), [16,11,14,34]+[19]*32+[38,35], 2

    detail = next(p for p in s['plans'] if p['share'] == focus)
    if not detail['feasible']:
        focus_label += '  ·  ' + tr('Conditional flows only|Yalnız koşullu akışlar|Nur bedingte Mengen')
    masses, energy = [], []
    for y in report['ledger']:
        a = y['ad']
        masses.append([y['year'], y['generated'], y['opening'], y['addition'], a['addedWater'],
                       y['received'], y['otherProducts'], y['closing'], y['sold'], y['common'],
                       y['unresolved'], y['loss'], y['removed'], a['gasMass'], a['sideMass'],
                       a['cake'], a['liquid'], y['cityError'], y['accepted'], y['compost'],
                       y['diverted'], y['spill'], y['cakeOpen'], y['liquidOpen'], a['massError']])
        energy.append([y['year'], a['methane'], a['captured'], a['chpOxidized'], a['flareOxidized'],
                       a['other'], a['emitted'], a['methaneError'], a['fuel'], a['grossElectric'],
                       a['auxElectric'], y['blower'], y['netElectric'], a['grossHeat'], a['rejectedHeat'],
                       a['heatDemand'], a['netHeat']])
    yield tr('Mass|Kütle|Masse'), focus_label + '  ·  ' + tr(
        't/year • B–E inputs less F–Q outputs = R. S–Y give detail only.|t/yıl • B–E girdileri eksi F–Q çıktıları = R. S–Y ayrıntıdır.|t/Jahr • B–E Eingänge minus F–Q Ausgänge = R. S–Y sind Details.'), line(
        year, 'Generated|Üretilen|Aufkommen', 'Opening stock|İlk stok|Anfangslager',
        'Compost water in|Ek su kompost|Wasser Kompost', 'Digester water in|Ek su çürütme|Wasser Vergärung',
        'Recovered|Geri kazanım|Verwertung', 'Other products|Diğer ürünler|Weitere Produkte',
        'Closing stock|Son stok|Endlager', 'Compost sold|Satılan kompost|Kompostverkauf',
        'Disposal|Bertaraf|Entsorgung', 'Unresolved|Atanmayan|Offen', 'Compost loss|Kompost kaybı|Kompostverlust',
        'Water removed|Uzaklaşan su|Wasserabzug', 'Dry gas|Kuru gaz|Trockengas', 'NH₃ + H₂S',
        'Cake|Katı|Feststoff', 'Liquid|Sıvı|Flüssigkeit', 'City residual|Şehir farkı|Stadtdifferenz',
        'Accepted|Kabul|Annahme', 'Compost feed|Kompost girdisi|Kompostzulauf',
        'Digestion feed|Çürütme girdisi|Gärzulauf', 'Above intake limit|Kabul aşımı|Über Annahmegrenze',
        'Unplaced cake|Açık katı|Feststoff offen', 'Unplaced liquid|Açık sıvı|Flüssigkeit offen',
        'Digestion residual|Çürütme farkı|Gärdifferenz'), masses, [12]+[19]*24, 1
    yield tr('Energy|Enerji|Energie'), focus_label + '  ·  ' + tr(
        'B–H dry CH₄ in Nm³ at 0 °C and 101.325 kPa. I–Q in kWh.|B–H kuru CH₄, Nm³ (0 °C ve 101,325 kPa). I–Q kWh.|B–H trockenes CH₄ in Nm³ bei 0 °C und 101,325 kPa. I–Q in kWh.'), line(
        year, 'CH₄', 'Captured|Yakalanan|Erfasst', 'CHP oxidized|Kojenerasyon oksitlenen|BHKW oxidiert',
        'Flare oxidized|Meşalede oksitlenen|Fackel oxidiert', 'Other|Diğer|Sonstige',
        'Emitted|Salınan|Freigesetzt', 'CH₄ residual|CH₄ farkı|CH₄ Differenz', 'Fuel|Yakıt|Brennstoff',
        'Gross power|Brüt elektrik|Bruttostrom', 'Auxiliaries|İç tüketim|Eigenbedarf',
        'Blowers|Üfleyiciler|Gebläse', 'Net power|Net elektrik|Nettostrom',
        'Gross heat|Brüt ısı|Bruttowärme', 'Rejected heat|Atık ısı|Abwärme',
        'Heat demand|Isı ihtiyacı|Wärmebedarf', 'Net heat|Net ısı|Nettowärme'), energy, [12]+[19]*16, 1

    prices = [[r[k] for k in ('cut', 'exportPrice', 'base', 'stress', 'regret', 'gap', 'cost', 'loss')]
              for r in report['sensitivity']]
    yield tr('Sensitivity|Duyarlılık|Sensitivität'), focus_label + '  ·  ' + money + '  ·  ' + tr(
        'F compares the two smallest maximum regrets. G and H refer to the selected share.|F en düşük iki azami ek maliyetin farkıdır. G ve H seçilen paya aittir.|F vergleicht die zwei kleinsten maximalen Mehrkosten. G und H gelten für den gewählten Anteil.'), line(
        'Export cut %|Satış düşüşü %|Erlösrückgang %', 'EUR/kWh', 'Base winner %|Baz en iyi %|Basisoptimum %',
        'Stress winner %|Düşüşte en iyi %|Stressoptimum %', 'Minimax %', 'Gap EUR|Fark EUR|Abstand EUR',
        stress+' EUR', regret+' EUR'), prices, [21]*8, 1

    def unit_label(unit):
        if unit == 'years':
            return tr('years|yıl|Jahre')
        return unit.replace('/year', tr('/year|/yıl|/Jahr')).replace('/day', tr('/day|/gün|/Tag'))
    inputs = [[k, tr(label), float(s['settings'][k]), unit_label(unit)] for k, unit, label in INPUTS]
    yield tr('Inputs|Girdiler|Eingaben'), money+' · '+scenario+' · '+tr('Prices replace city rates.|Fiyatlar şehir tarifelerinin yerine geçer.|Preise ersetzen kommunale Tarife.'), line(
        'Key|Kod|Schlüssel', 'Assumption|Varsayım|Annahme', 'Value|Değer|Wert', 'Unit|Birim|Einheit'), inputs, [24,50,24,23], 1

    origins = [
        ['SHA-256', report['signature']], ['Basis', s['basis']], ['OE-CITY/5', s['recovery']],
        [tr('Report|Rapor|Bericht'), report['schema']], [tr('Study|Çalışma|Studie'), s['schema']],
        [tr('Project|Proje|Projekt'), s['title']], ['ID', s['id']], [tr('Revision|Sürüm|Revision'), s['revision']],
        [tr('City input type|Şehir veri türü|Eingabeart'), s['kind']], [tr('Scenario|Senaryo|Szenario'), s['scenario']],
        [tr('Receiver|Alıcı|Abnehmer'), s['receiver']], [tr('Days per year|Yıllık işletme günü|Betriebstage'), s['days']],
        [tr('Digestion model|Çürütme modeli|Gärmodell'), s['assumptions']['process']['model']],
        [tr('Chemistry|Kimya|Chemie'), s['assumptions']['process']['source']['citation']],
        *([k, v] for k, v in sorted(s['sources'].items())),
        *([k, v] for k, v in sorted(report['parameterSources'].items())),
    ]
    yield tr('Sources|Kaynaklar|Quellen'), period + ' · ' + scenario, line(
        'Identifier|Kimlik|Kennung', 'Source or value|Kaynak veya değer|Quelle oder Wert'), origins, [37,94], 1


# Compact OOXML writer. All text is literal inlineStr. No executable cells or remote objects.
_SHEET = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
_REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'


def _text(value):
    # Protect literal strings such as "_x000A_" from Excel escape decoding.
    clean = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]', '\ufffd', value)
    return escape(re.sub(r'_(?=[xX][0-9A-Fa-f]{4}_)', '_x005F_', clean))


def _styles():
    fonts = ''
    for size, bold, color in [(11, False, '163942'), (16, True, 'FFFFFF'), (11, False, 'DCF2EF'),
                              (10, True, 'FFFFFF'), (11, True, '006755'), (11, True, '8A3A08')]:
        fonts += f'<font>{"<b/>" if bold else ""}<sz val="{size}"/><color rgb="FF{color}"/><name val="Calibri"/></font>'
    fills = '<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
    for rgb in ('113D43', '185459', '09685E', 'F0F7F6', 'FFFFFF', 'D8EFEA', 'FFF1D9'):
        fills += f'<fill><patternFill patternType="solid"><fgColor rgb="FF{rgb}"/><bgColor indexed="64"/></patternFill></fill>'
    def xf(font, fill, fmt=0):
        align = 'right' if fmt else 'left'
        return (f'<xf numFmtId="{fmt}" fontId="{font}" fillId="{fill}" borderId="0" xfId="0" '
                'applyAlignment="1" applyNumberFormat="1" applyFont="1" applyFill="1">'
                f'<alignment horizontal="{align}" vertical="center" wrapText="1" indent="1"/></xf>')
    formats = '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
    formats += xf(1, 2) + xf(2, 3) + xf(3, 4)
    for fill in (5, 6):
        formats += xf(0, fill) + xf(0, fill, 164) + xf(0, fill, 1) + xf(0, fill, 165)
    formats += xf(4, 7) + xf(5, 8)
    return (_DECL + f'<styleSheet xmlns="{_SHEET}"><numFmts count="2">'
            '<numFmt numFmtId="164" formatCode="#,##0.00####"/>'
            '<numFmt numFmtId="165" formatCode="0.0000E+00"/></numFmts>'
            f'<fonts count="6">{fonts}</fonts><fills count="9">{fills}</fills>'
            '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
            '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
            f'<cellXfs count="14">{formats}</cellXfs>'
            '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')


def _column(n):
    name = ''
    while n:
        n, rem = divmod(n - 1, 26)
        name = chr(65 + rem) + name
    return name


def _sheet(number, title, note, headers, rows, widths, frozen):
    columns = len(headers)
    need(columns == len(widths) and rows, 'Worksheet dimensions')
    final = _column(columns) + str(3 + len(rows))
    live = _column(frozen + 1) + '4'
    banner = _column(min(columns, 8))
    out = [_DECL, f'<worksheet xmlns="{_SHEET}">',
           '<sheetPr><tabColor rgb="FF08685E"/><pageSetUpPr fitToPage="1"/></sheetPr>',
           f'<dimension ref="A1:{final}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0">',
           f'<pane xSplit="{frozen}" ySplit="3" topLeftCell="{live}" activePane="bottomRight" state="frozen"/>',
           f'<selection pane="bottomRight" activeCell="{live}" sqref="{live}"/></sheetView></sheetViews>',
           '<sheetFormatPr defaultRowHeight="21"/><cols>']
    for i, width in enumerate(widths, 1):
        out.append(f'<col min="{i}" max="{i}" width="{width}" customWidth="1"/>')
    out.append('</cols><sheetData>')
    for n, values in enumerate([[f'OpenEnviro    /    {number:02d}    {title}'], [note], headers, *rows], 1):
        need(n <= 2 or len(values) == columns, 'Incomplete municipal data')
        height = {1: 35, 2: 44, 3: 48}.get(n, 24)
        if n > 3:
            for item, width in zip(values, widths, strict=True):
                if isinstance(item, str):
                    lines = sum(1 + len(txt) // max(1, int(width * .82) - 3) for txt in item.split('\n'))
                    height = max(height, min(400, 16 * lines + 6))
        out.append(f'<row r="{n}" ht="{height}" customHeight="1">')
        for col, value in enumerate(values, 1):
            ref = _column(col) + str(n)
            style = n if n < 4 else 4 + 4 * (n % 2)
            if value is None or value == '':
                out.append(f'<c r="{ref}" s="{style}"/>')
            elif isinstance(value, str):
                if n >= 4 and col == 1:
                    style = 12
                if number == 2 and n >= 4 and values[-1] and col in (2, columns):
                    style = 13
                out.append(f'<c r="{ref}" s="{style}" t="inlineStr"><is><t xml:space="preserve">'
                           f'{_text(value)}</t></is></c>')
            else:
                need(type(value) in (float, int) and isfinite(value), 'Non-finite worksheet amount')
                if (number == 3 and col <= 3 or number in (2, 4, 5) and col == 1 or
                        number == 1 and col == 2 or number == 6 and col in (3, 4, 5) or number == 8):
                    style += 2
                elif abs(value) >= 10**10 or 0 < abs(value) < .000001:
                    style += 3
                else:
                    style += 1
                out.append(f'<c r="{ref}" s="{style}"><v>{value!r}</v></c>')
        out.append('</row>')
    out.append('</sheetData>')
    if number != 1:
        out.append(f'<autoFilter ref="A3:{final}"/>')
    out.extend([f'<mergeCells count="2"><mergeCell ref="A1:{banner}1"/><mergeCell ref="A2:{banner}2"/></mergeCells>',
                '<pageMargins left="0.32" right="0.32" top="0.55" bottom="0.55" header="0.2" footer="0.2"/>',
                f'<pageSetup paperSize="9" orientation="landscape" fitToWidth="{max(1,columns // 9)}" fitToHeight="0"/>',
                '<headerFooter><oddFooter>&amp;LOpenEnviro&amp;C&amp;A&amp;R&amp;P / &amp;N</oddFooter></headerFooter>',
                '</worksheet>'])
    return ''.join(out)


def _relationships(parts):
    items = ''.join(f'<Relationship Id="rId{i}" Type="{_REL}/{kind}" Target="{name}"/>'
                    for i, (kind, name) in enumerate(parts, 1))
    return (_DECL + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + items + '</Relationships>')


def workbook(report):
    """Create a deterministic OOXML package. No files are opened on the host."""
    sheets, titles, parts = [], [], {}
    relationships = []
    types = [('xl/workbook.xml', 'sheet.main'), ('xl/styles.xml', 'styles')]
    for i, args in enumerate(_sheets(report), 1):
        title = args[0]
        sheets.append(f'<sheet name="{title}" sheetId="{i}" r:id="rId{i}"/>')
        titles.append(f'<definedName name="_xlnm.Print_Titles" localSheetId="{i-1}">\'{title}\'!$1:$3</definedName>')
        path = f'worksheets/sheet{i}.xml'
        parts['xl/'+path] = _sheet(i, *args)
        relationships.append(('worksheet', path))
        types.append(('xl/'+path, 'worksheet'))
    parts['xl/styles.xml'] = _styles()
    parts['xl/workbook.xml'] = (_DECL + f'<workbook xmlns="{_SHEET}" xmlns:r="{_REL}">'
        '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' + ''.join(sheets) +
        '</sheets><definedNames>' + ''.join(titles) + '</definedNames></workbook>')
    parts['_rels/.rels'] = _relationships([('officeDocument', 'xl/workbook.xml')])
    parts['xl/_rels/workbook.xml.rels'] = _relationships([*relationships, ('styles', 'styles.xml')])
    prefix = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
    parts['[Content_Types].xml'] = (_DECL + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>' +
        ''.join(f'<Override PartName="/{k}" ContentType="{prefix}{kind}+xml"/>' for k, kind in types) + '</Types>')
    output = BytesIO()
    with ZipFile(output, 'w', compression=ZIP_STORED) as z:
        for path in sorted(parts):
            item = ZipInfo(path, (1980, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            z.writestr(item, parts[path].encode('utf-8'))
    data = output.getvalue()
    need(len(data) <= 12*1024**2, 'Municipal workbook size')
    return data
