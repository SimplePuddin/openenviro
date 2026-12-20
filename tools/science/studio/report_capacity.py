"""Trace one plan's operating limits and re-solve the five plans with one replacement."""
from decimal import Decimal as D
import re

MAXIMUM = dict(capacity=10**6, reactor=10**9, cakeLimit=10**9, liquidLimit=10**9, sideLimit=10**9, methaneCap=10**12)


# Input units are explicit. Intake is per operating day, spill is per year.
# Never infer a unit or interpret a requested increase as an absolute limit.
LIMITS_UI = {
    'capacity': ('adCapacity', 'diverted', ('Digester intake', 'Çürütücü girişi', 'Gärzulauf'), ('t/day', 't/gün', 't/Tag')),
    'reactor': ('reactor', 'volume', ('Working volume limit', 'Etkin hacim sınırı', 'Nutzvolumengrenze'), ('m³',)*3),
    'cakeLimit': ('cake', 'cake', ('Cake receiver', 'Katı ürün alıcısı', 'Feststoffabnahme'), ('t/year', 't/yıl', 't/Jahr')),
    'liquidLimit': ('liquid', 'liquid', ('Liquid receiver', 'Sıvı ürün alıcısı', 'Flüssigabnahme'), ('t/year', 't/yıl', 't/Jahr')),
    'sideLimit': ('side', 'side', ('NH₃ + H₂S outlet', 'NH₃ + H₂S çıkışı', 'NH₃ + H₂S Abnahme'), ('t/year', 't/yıl', 't/Jahr')),
    'methaneCap': ('methane', 'emitted', ('Digester CH₄ emitted', 'Çürütücü CH₄ salımı', 'CH₄ aus Vergärung'), ('Nm³/year', 'Nm³/yıl', 'Nm³/Jahr')),
}
FIRST = ('Which capacity binds first', 'İlk hangi kapasite sınırına ulaşılır', 'Welche Kapazität bindet zuerst')


def parse(text):
    def lower(value):
        return value.replace('İ', 'i').casefold()
    if any(text == lower(s) for s in FIRST):
        return dict(kind='capacity')
    if '=' not in text:
        return None
    for key, (_, _, labels, units) in LIMITS_UI.items():
        for label, unit in zip(labels, units):
            match = re.fullmatch(re.escape(lower(label))+r' *= *((?:0|[1-9][0-9]{0,12})(?:[.,][0-9]{1,6})?) '+re.escape(lower(unit)), text)
            if match:
                v = match[1].replace(',', '.')
                if D(v) > MAXIMUM[key]:
                    return dict(kind='capacityRange')
                return dict(kind='capacityTrial', field=key, value=v)
    return dict(kind='clarify')


def first_limits(plan, study):
    """Keep every simultaneous constraint. Budget is separate from operating limits."""
    blocked = [v for v in plan['violations'] if v['year'] is not None]
    first = min((v['year'] for v in blocked), default=None)
    touches = []
    for row in plan['years']:
        for key, (code, quantity, _, _) in LIMITS_UI.items():
            if code in row['flags']:
                continue
            used = D(str(row[quantity]))
            ceiling = D(study['settings'][key]) * (study['days'] if key == 'capacity' else 1)
            if used > 0 and used == ceiling:
                touches.append(dict(code=code, year=row['year']))
        if touches:
            break
    return dict(breaches=[v for v in blocked if v['year'] == first], touches=touches,
                budget=any(v['code'] == 'budget' for v in plan['violations']))


def describe(e, study, plan, trace=False):
    t = e.t
    first = first_limits(plan, study)
    labels = {code:t(*names) for code, _, names, _ in LIMITS_UI.values()}
    labels.update(full=t('Landfill','Depolama','Deponie'), reserve=t('Reserve','Rezerv','Reserve'),
                  compost=t('Compost','Kompost','Kompost'), upstream=t('Upstream','Ön süreç','Vorkette'),
                  unresolved=t('Missing outlet','Eksik varış noktası','Fehlende Abnahme'))
    lines = []
    if first['budget']:
        lines.append(t('Over budget before operation.', 'İşletme öncesi bütçe aşılıyor.', 'Budget vor Betriebsbeginn überschritten.'))
    for key, title in [('touches', t('At limit','Tam kapasite','Ausgelastet')),
                       ('breaches', t('First exceeded','İlk aşım','Erste Überschreitung'))]:
        events = first[key]
        if events:
            year = events[0]['year']
            lines.append(f"{year} · {title}")
            if key == 'touches':
                lines.append(', '.join(labels[v['code']] for v in events))
            if key == 'breaches':
                for event in events:
                    code = event['code']
                    if event['excess'] is not None:
                        unit = 'Nm³' if code == 'methane' else ('m³' if code in ('reactor','full','reserve') else 't')
                        lines.append(labels[code]+' +'+e.n(event['excess'])+' '+unit)
                    else:
                        lines.append(labels[code])
            if trace and key == 'touches':
                for event in events:
                    field = next(k for k, r in LIMITS_UI.items() if r[0] == event['code'])
                    code, metric, names, units = LIMITS_UI[field]
                    e.row(str(year)+' · '+t(*names), e.n(D(study['settings'][field]))+' '+t(*units),
                          f"settings.{field} · plans[share={plan['share']}].years[year={year}].{metric}"
                          + (f" / {study['days']} d" if code == 'adCapacity' else ''), plan['share'], year)
    if not first['breaches']:
        lines.append(t('No operating limit exceeded.', 'İşletme sınırı aşılmadı.', 'Keine Betriebsgrenze überschritten.'))
    if trace and plan['violations']:
        e.violations(plan)
    return ' · '.join(lines)


def respond(e, desk, query, intent):
    from bounds import need
    from municipal_service import build
    t, study, share = e.t, e.study, query['focus']
    plan = e.plans[share]
    if intent['kind'] == 'capacityRange':
        return e.result('capacityRange', t('Outside range','Aralık dışında','Außerhalb des Bereichs'),
                        t('Check the limit and unit.', 'Sınırı ve birimi kontrol edin.', 'Grenze und Einheit prüfen.'))
    status = describe(e, study, plan, True)
    title = e.pct(share)+' · '+t('Operating limits','İşletme sınırları','Betriebsgrenzen')
    note = t('Full use is allowed. Excluded plans have no rank. Intake uses operating days.',
             'Tam kapasiteye izin verilir. Elenen planlar sıralanmaz. Giriş sınırı işletme günü başınadır.',
             'Volle Auslastung ist zulässig. Ausgeschlossene Pläne haben keinen Rang. Der Zulauf gilt je Betriebstag.')
    if intent['kind'] == 'capacity':
        return e.result('capacity', title, status, note, limits=first_limits(plan, study))
    key, value = intent['field'], intent['value']
    if D(query['settings'][key]) == D(value):
        return e.result('capacity', title, t('Limit unchanged. ', 'Sınır değişmedi. ', 'Grenze unverändert. ')+status, note)
    trial = build(desk, dict(query, settings={**query['settings'], key:value}))
    after = trial['study']
    need(after['recovery'] == study['recovery'] and after['basis'] == study['basis'], 'conflict')
    candidate = next(p for p in after['plans'] if p['share'] == share)
    _, _, names, units = LIMITS_UI[key]
    rows = []
    def add(label, a, b):
        rows.append(dict(label=label, before=a, after=b))
    add(t(*names)+' · '+t(*units), *(e.n(D(s['settings'][key])) for s in (study, after)))
    add(t('Selected plan','Seçilen plan','Auswahl'), status, describe(e, after, candidate))
    if key == 'capacity':
        days = study['days']
        e.row(t('Intake per operating year','İşletme yılı başına giriş','Zulauf je Betriebsjahr'),
              f"{e.n(D(value))} × {days} = {e.n(D(value)*days)} t",
              f"settings.capacity × days = {value} × {days}")
    for event in candidate['violations']:
        year = event['year']
        if year is not None:
            e.row(t('Preview','Önizleme','Vorschau')+' · '+str(year), event['code'],
                  f"preview.plans[share={share}].violations[code={event['code']}].excess = {event['excess']}")
    add(t('Feasible shares','Uygun paylar','Zulässige Anteile'),
        *(' / '.join(e.pct(p['share']) for p in s['plans'] if p['feasible']) or '—' for s in (study, after)))
    add(t('Lowest maximum extra cost','En düşük azami ek maliyet','Kleinste maximale Mehrkosten'),
        *(e.pct(s['winners']['regret']) if s['winners']['regret'] is not None else '—' for s in (study, after)))
    add(t('Selected plan · base cost','Seçilen plan · baz maliyet','Auswahl · Basiskosten'), e.euro(plan['base']), e.euro(candidate['base']))
    add(t('Digestion over study · t','Dönem boyunca çürütme · t','Vergärung im Zeitraum · t'),
        e.n(plan['diverted']), e.n(candidate['diverted']))
    e.row(t('Proposed limit','Önerilen sınır','Vorgeschlagene Grenze'), e.n(D(value))+' '+t(*units),
          f"settings.{key} = {value} {units[0]}")
    preview = dict(field=key, value=value, signature=trial['signature'], winner=after['winners']['regret'], comparison=rows)
    return e.result('preview', title, t('After change','Değişiklik sonrası','Nach Änderung')+' · '+rows[1]['after'],
                    note+' '+t('Approval changes only this draft.', 'Onay yalnızca bu taslağı değiştirir.',
                                'Bestätigung ändert nur diesen Entwurf.'), preview=preview)
