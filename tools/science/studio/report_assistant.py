"""Explain a freshly rebuilt municipal study. No provider, history or write operation."""
from decimal import Decimal as D, localcontext

from bounds import fields, need
from bridge import digest
from city_desk import pack
from investment_service import SHARES, _cash, _settings
from municipal_service import build
from report_intent import parse_question


def _market(report):
    """Read the solver's choice and recover unrounded differences for its explanation.

    Ranked plan amounts are serialized as floats. Reuse the original cash tool
    and precision to avoid subtracting large, nearly equal serialized numbers.
    A report whose exact values cannot be reconciled must not be explained.
    """
    s = report['study']
    _, terms, _ = _settings(s['settings'], len(s['years']))
    row = next(r for r in report['sensitivity'] if r['cut'] == float(terms['stress']))
    costs, losses = {}, {}
    with localcontext() as ctx:
        ctx.prec = 90
        for p in s['plans']:
            if not p['feasible']:
                continue
            base = low = D(str(p['volume'])) * terms['capital']
            for i, y in enumerate(p['years'], 1):
                cash = _cash(y, terms, p['volume'] > 0, i)
                base += cash['pvBase']
                low += cash['pvStress']
            need((float(base), float(low)) == (p['base'], p['stress']), 'reprice')
            costs[p['share']] = base, low
        winners = s['winners']
        for p in s['plans']:
            share = p['share']
            if share in costs:
                base, low = costs[share]
                extra = (base - costs[winners['base']][0], low - costs[winners['stress']][1])
                need(min(extra) >= 0 and float(max(extra)) == p['regret'], 'reprice')
                losses[share] = extra
        order = sorted(losses, key=lambda k: (max(losses[k]), k))
        need((order[0] if order else None) == winners['regret'], 'reprice')
        gap = max(losses[order[1]]) - max(losses[order[0]]) if len(order) > 1 else None
    return dict(row=row, losses=losses, order=order, gap=gap, power=terms['power'], cut=terms['stress'])


def _checked(desk, q):
    fields(q, 'id revision basis recovery settings focus year lang question')
    question = q['question']
    need(type(question) is str and question.strip() and len(question) <= 240 and
         all(ch.isprintable() or ch in ('\u00a0', '\u202f') for ch in question), 'question')
    need(type(q['year']) is int and type(q['focus']) is int and q['focus'] in SHARES
         and q['lang'] in ('en', 'tr', 'de'), 'report')
    project = desk.current(q['id'], q['revision'])
    need(digest(pack(project)) == q['recovery'], 'conflict')
    query = {k: q[k] for k in ('id', 'revision', 'basis', 'settings', 'focus', 'lang')}
    report = build(desk, query)
    s = report['study']
    need(s['recovery'] == q['recovery'] and s['firstYear'] <= q['year'] <= s['endYear'], 'conflict')
    return query, report


class _Explanation:
    def __init__(self, report, year):
        self.report = report
        self.study = s = report['study']
        self.lang = report['lang']
        self.rows = []
        self.plans = {p['share']: p for p in s['plans']}
        self.period = f"{s['firstYear']}–{s['endYear']}"
        self.context = dict(id=s['id'], revision=s['revision'], basis=s['basis'], recovery=s['recovery'],
                            settings=s['settings'].copy(), focus=report['focus'], year=year, lang=self.lang)

    def t(self, en, tr, de):
        return {'en': en, 'tr': tr, 'de': de}[self.lang]

    def n(self, value, digits=6):
        if value and (abs(value) < D(10)**-digits or abs(value) >= 10**12):
            text = f'{value:.4g}'
        else:
            text = f'{value:,.{digits}f}'.rstrip('0').rstrip('.')
        return text if self.lang == 'en' else text.translate(str.maketrans(',.', '.,'))

    def pct(self, n):
        value = self.n(n)
        return self.t(value+'%', '%'+value, value+' %')

    def euro(self, n):
        return '—' if n is None else self.n(n, 2)+' €'

    def price(self, n):
        return self.n(n, 14)+' €/kWh'

    def row(self, label, value, path, share=None, year=None):
        line = dict(label=label, value=value, path=path)
        if share is not None:
            line['share'] = share
        if year is not None:
            line['year'] = year
        self.rows.append(line)

    def result(self, kind, title, summary, note='', **extra):
        s = self.study
        source = (self.t('Synthetic city', 'Sentetik şehir', 'Synthetische Stadt') if s['kind'] == 'synthetic'
                  else self.t('Declared city data', 'Beyan edilen şehir verisi', 'Deklarierte Stadtdaten'))
        intro = self.t('Selected', 'Seçili pay', 'Auswahl')+' '+self.pct(self.context['focus'])
        scope = self.t('Synthetic screening with assumed rates.', 'Varsayımsal fiyatlarla sentetik ön inceleme.',
                       'Synthetische Vorprüfung mit Preisannahmen.')
        return dict(schema='oe-report-answer/1', context=self.context, signature=self.report['signature'],
                    kind=kind, title=title, summary=summary,
                    note=f'{self.period} · {intro} · {source} · {scope} {note}'.strip(), rows=self.rows, **extra)

    def violations(self, plan):
        t, k = self.t, plan['share']
        reasons = []
        limits = {
            'budget': (t('Over budget','Bütçe aşımı','Budgetüberschreitung'), 'EUR'),
            'adCapacity': (t('Digester intake','Çürütme kabul açığı','Gärzulauf'), 't'),
            'reactor': (t('Reactor volume','Reaktör hacmi','Reaktorvolumen'), 'm³'),
            'cake': (t('Cake outlet','Katı alıcısı','Feststoffabnahme'), 't'),
            'liquid': (t('Liquid outlet','Sıvı alıcısı','Flüssigabnahme'), 't'),
            'methane': (t('CH₄ release','CH₄ salımı','CH₄-Ausstoß'), 'Nm³'),
            'side': ('NH₃ + H₂S', 't'),
            'full': (t('Landfill volume','Depolama hacmi','Deponievolumen'), 'm³'),
            'reserve': (t('Landfill reserve','Depolama rezervi','Deponiereserve'), 'm³'),
            'upstream': (t('Upstream capacity','Ön süreç kapasitesi','Vorkapazität'), ''),
            'compost': (t('Compost capacity','Kompost kapasitesi','Kompostkapazität'), ''),
            'unresolved': (t('Missing destination','Eksik varış noktası','Fehlender Abnehmer'), ''),
        }
        root = f'oe-investment/1 · comparison · plans[share={k}]'
        for v in plan['violations']:
            code, year, excess = v['code'], v['year'], v['excess']
            title, unit = limits[code]
            path = f'{root}.violations[code={code}]'
            if code == 'budget':
                budget = self.study['settings']['budget']
                self.row(t('Initial cost','İlk yatırım','Anfangsinvestition'), self.euro(plan['capex']),
                         f"{root}.capex = {plan['capex']} EUR", k)
                self.row(t('Budget','Bütçe','Budget'), self.euro(D(budget)),
                         f'oe-investment/1 · settings.budget = {budget} EUR')
            label = self.pct(k)+' · '+title
            if year is not None:
                label += ' · '+str(year)
                path += f'[year={year}]'
            if excess is None:
                value = t('Amount unknown','Miktar bilinmiyor','Menge unbekannt')
                path += '.excess = null'
            else:
                value = self.euro(excess) if unit == 'EUR' else self.n(excess)+' '+unit
                path += f'.excess = {excess} {unit}'
            self.row(label, value, path, k, year)
            reasons.append((year, label+' · '+value))
        # Initial cost is tested before all operating years.
        return min(reasons, key=lambda pair: (pair[0] is not None, pair[0]))[1]

    def none(self, kind):
        first = [self.violations(p) for p in self.plans.values()]
        t = self.t
        return self.result(kind, t('No feasible plan', 'Uygun seçenek yok', 'Keine zulässige Variante'),
            t('First breach for each share. ', 'Her pay için ilk ihlal. ', 'Erster Verstoß je Anteil. ')
            + ' / '.join(first),
            t('No ranking or admissible costs. A different selling price cannot resolve these limits.',
              'Sıralama ve geçerli maliyet yok. Satış fiyatı değişse de bu engeller kalkmaz.',
              'Keine Rangfolge oder zulässigen Kosten. Ein anderer Verkaufspreis ändert diese Grenzen nicht.'))

    def constraint(self, plan):
        t, pct = self.t, self.pct(plan['share'])
        if plan['feasible']:
            self.row(pct, t('Eligible','Uygun','Zulässig'),
                     f"oe-investment/1 · comparison · plans[share={plan['share']}].feasible = true", plan['share'])
            return self.result('constraint', pct+' · '+t('Eligible','Uygun','Zulässig'),
                t('This share passes all limits in the study period. It may still cost more than other plans.',
                  'Bu pay inceleme dönemindeki sınırları karşılıyor. Diğer planlardan daha pahalı olabilir.',
                  'Dieser Anteil hält im Prüfzeitraum alle Grenzen ein. Andere Varianten können günstiger sein.'))
        first = self.violations(plan)
        budget = any(v['code'] == 'budget' for v in plan['violations'])
        if budget:
            first += f" ({self.euro(plan['capex'])} − {self.euro(D(self.study['settings']['budget']))})"
        return self.result('constraint', pct+' · '+t('Excluded', 'Elendi', 'Ausgeschlossen'),
            first+'. '+t('Conditional flows have no admissible cost or rank.',
                         'Akışlar koşulludur. Bu paya maliyet veya sıra verilmedi.',
                         'Bedingte Mengen ohne zulässige Kosten oder Rang.'),
            t('The budget applies before operation.', 'Bütçe işletme başlamadan önce uygulanır.',
              'Das Budget gilt vor dem Betriebsbeginn.') if budget else '')

    def annual(self, plan, year):
        t, share = self.t, plan['share']
        y = next((item for item in plan['years'] if item['year'] == year), None)
        if y is None:
            return self.result('range', t('Year outside study','Dönem dışı yıl','Jahr außerhalb der Studie'),
                t('Choose a year in ', 'Bu aralıktan bir yıl seçin · ', 'Wählen Sie ein Jahr im Zeitraum ')+self.period)
        wet = t('wet t', 'yaş ton', 't Frischmasse')
        fields = [
            ('accepted',t('Accepted feed','Kabul edilen','Angenommen'), wet, 'wet t'),
            ('diverted',t('To digestion','Çürütmeye','Zur Vergärung'), wet, 'wet t'),
            ('compost',t('To composting','Kompostlamaya','Zur Kompostierung'), wet, 'wet t'),
            ('netElectric',t('Net electricity','Net elektrik','Nettostrom'), 'kWh', 'kWh'),
            ('common',t('Disposal','Bertaraf','Entsorgung'), wet, 'wet t'),
        ]
        prefix = f'oe-investment/1 · annual · plans[share={share}].years[year={year}]'
        for key, label, unit, symbol in fields:
            self.row(label, self.n(y[key])+' '+unit, f'{prefix}.{key} = {y[key]} {symbol}', share, year)
        status = (t('Conditional flows only.','Elenen payın koşullu akışları.','Nur bedingte Mengen.')
                  if not plan['feasible'] else '')
        return self.result('annual', f'{year} · {self.pct(share)} · '+self.rows[1]['label']+' '+self.rows[1]['value'],
            ' · '.join(item['label']+' '+item['value'] for item in (self.rows[0], self.rows[2])),
            (status+' '+t('Intake capacity limits digestion. Negative electricity means purchases.',
                          'Çürütme miktarını kabul kapasitesi sınırlar. Eksi elektrik değeri alımdır.',
                          'Die Annahmekapazität begrenzt die Vergärung. Negativer Strom bedeutet Bezug.')).strip())

    def source(self):
        t, s = self.t, self.study
        self.row(t('City input','Şehir girdisi','Stadtdaten'), s['kind'], 'oe-investment/1 · sources · kind')
        for key, label in [('routing', t('Routing','Yönlendirme','Zuordnung')),
                           ('flow', t('Separation','Ayırma','Sortierung')),
                           ('tail', t('Residuals','Artıklar','Reststoffe')),
                           ('plant', t('Receiver','Alıcı','Abnehmer'))]:
            self.row(label, s['sources'][key], 'oe-investment/1 · sources.'+key)
        self.row(t('Digestion','Çürütme','Vergärung'), s['assumptions']['process']['model'],
                 'oe-investment/1 · method · assumptions.process.model')
        self.row(t('Substrate','Substrat','Substrat'), s['assumptions']['process']['source']['citation'],
                 'oe-investment/1 · sources · assumptions.process.source.citation')
        self.row(t('Field validation','Saha doğrulaması','Feldvalidierung'), s['assumptions']['externalAcceptance'],
                 'oe-investment/1 · method · assumptions.externalAcceptance')
        self.row('LandGEM 3.02', t('Open discrepancy','Açık referans farkı','Offene Referenzabweichung'),
                 'docs/models/landgem-reference.md · OPEN_REFERENCE_DISCREPANCY')
        return self.result('source', t('Screening assumptions','Varsayımlara dayalı ön inceleme',
                                      'Vorprüfung mit Annahmen'),
            t('No investment recommendation. Check site measurements and contracts. The five fixed shares exclude financing, retirement and full life cycle impacts.',
              'Kesin yatırım önerisi verilemez. Saha ölçümlerini ve sözleşmeleri doğrulayın. Beş sabit payın karşılaştırması finansman, söküm ve yaşam döngüsü etkilerini kapsamıyor.',
              'Keine Investitionsempfehlung. Messdaten und Verträge prüfen. Der Vergleich von fünf festen Anteilen lässt Finanzierung, Rückbau und Lebenszyklusfolgen offen.'),
            t('The separate LandGEM reference discrepancy remains open. It does not set these prices.',
              'LandGEM referans farkı ayrı bir açık konudur. Buradaki fiyatlar bu modelden gelmez.',
              'Die separate LandGEM-Abweichung ist offen. Sie liefert hier keine Preise.'))

    def margin(self, market):
        t, order, gap = self.t, market['order'], market['gap']
        if len(order) == 1:
            return t('Only one plan qualifies. There is no second plan to compare.',
                     'Yalnızca bir plan uygun. İkinci bir plan olmadığı için maliyet farkı hesaplanamaz.',
                     'Nur eine Variante ist zulässig. Ein Vergleichsabstand entfällt.')
        best, other = self.pct(order[0]), self.pct(order[1])
        if gap == 0:
            return t(f'{best} and {other} tie. The smaller share wins.',
                     f'{best} ve {other} eşit. Küçük pay seçilir.',
                     f'Gleichstand bei {best} und {other}. Der kleinere Anteil gewinnt.')
        amount = self.euro(gap)
        return t(f'{best} leads {other} by {amount}.', f'{best} seçeneği {other} karşısında {amount} önde.',
                 f'{best} liegt um {amount} vor {other}.')

    def market_rows(self, market, preview=False):
        t, row = self.t, market['row']
        cut = format(market['cut'], 'f')
        prefix = f'oe-municipal/1 · sensitivity[cut={cut}]'
        heading = t('Preview', 'Önizleme', 'Vorschau') if preview else t('Current', 'Mevcut', 'Aktuell')
        for key, label in [('regret',t('Lowest maximum extra cost','En düşük azami ek maliyet','Kleinste max. Mehrkosten')),
                           ('base',t('Lowest base cost','Bazda en ucuz','Günstigste Basis')),
                           ('stress',t('Lowest after cut','Düşüşte en ucuz','Günstigste nach Senkung'))]:
            k = row[key]
            path = prefix+'.'+key if preview else 'oe-investment/1 · executive · winners.'+key
            self.row(heading+' · '+label, self.pct(k), f'{path} = {k} %', None if preview else k)
        self.row(heading+' · '+t('Selling price', 'Satış fiyatı','Verkaufspreis'), self.price(row['exportPrice']),
                 f"{prefix}.exportPrice = {row['exportPrice']} EUR/kWh")
        path = (f"{prefix}.gap = {row['gap']} EUR · Δ = {float(market['gap'])} EUR"
                if market['gap'] is not None else f'{prefix}.gap = null')
        self.row(heading+' · '+t('Gap to second place','İkinciye fark','Abstand zum zweiten Platz'),
                 self.euro(market['gap']), path)

    def assumptions(self):
        t, settings = self.t, self.study['settings']
        for k, label, unit, fmt in [
            ('power', t('Purchase price', 'Alış fiyatı', 'Bezugspreis'), 'EUR/kWh', self.price),
            ('stress', t('Selling price cut', 'Satış fiyatı düşüşü', 'Verkaufspreissenkung'), '%', self.pct),
            ('rate', t('Real discount rate', 'Reel iskonto oranı', 'Realer Diskontsatz'), '%', self.pct),
        ]:
            self.row(label, fmt(D(settings[k])), f'oe-investment/1 · settings.{k} = {settings[k]} {unit}')

    def decision(self, plan):
        if self.study['winners']['regret'] is None:
            return self.none('decision')
        market = _market(self.report)
        t, pct, row = self.t, self.pct, market['row']
        best, base, low, cut = map(pct, (row['regret'], row['base'], row['stress'], market['cut']))
        self.market_rows(market)
        # Include the runner-up and any specific share the reader asked about.
        for share in dict.fromkeys([*market['order'][:2], plan['share']]):
            p = self.plans[share]
            if not p['feasible']:
                self.violations(p)
                continue
            a, b = market['losses'][share]
            self.row(pct(share)+' · '+t('Base / after cut → worst', 'Baz / düşüş → en yüksek fark',
                                      'Basis / Senkung → größter Abstand'),
                     f'{self.euro(a)} / {self.euro(b)} → {self.euro(max(a,b))}',
                     f"oe-investment/1 · comparison · plans[share={share}].regret = {p['regret']} EUR · "
                     f"Δbase = {float(a)} EUR · Δstress = {float(b)} EUR", share)
        self.assumptions()
        note = t('Compare each plan to the lowest present cost in each market and take the larger difference. No price probabilities. Purchases keep the base price.',
                 'Her piyasada planın bugünkü maliyetinden en düşük maliyeti çıkarın. İki farkın büyüğünü karşılaştırın. Fiyatlara olasılık atanmadı. Alış fiyatı değişmez.',
                 'Je Markt den geringsten Barwert abziehen und den größeren Abstand vergleichen. Keine Preiswahrscheinlichkeiten. Der Bezugspreis bleibt gleich.')
        return self.result('decision', t(f'{best} minimizes the worst extra cost',
                                         f'En düşük azami ek maliyet · {best}',
                                         f'{best} hat die kleinsten maximalen Mehrkosten'),
            t(f'{base} costs least at the base price, {low} after a {cut} cut. ',
              f'Baz fiyatta en ucuz pay {base}, satış fiyatı {cut} düşünce {low}. ',
              f'Am günstigsten sind {base} im Basisfall und {low} nach einer Senkung um {cut}. ')
            + self.margin(market), note)

    def preview(self, desk, query, stress):
        if self.study['winners']['regret'] is None:
            return self.none('constraint')
        if D(stress) == D(query['settings']['stress']):
            current = self.decision(self.plans[query['focus']])
            current['summary'] = self.t('This cut is already in use. ', 'Bu düşüş zaten uygulanıyor. ',
                                        'Diese Senkung gilt bereits. ') + current['summary']
            return current
        trial = build(desk, dict(query, settings=dict(query['settings'], stress=stress)))
        need(trial['study']['recovery'] == self.context['recovery'], 'conflict')
        old, new = _market(self.report), _market(trial)
        t, pct = self.t, self.pct
        delta = new['cut'] - old['cut']
        points = ('+' if delta > 0 else '') + self.n(delta)
        now, then = (pct(m['row']['regret']) for m in (old, new))
        comparison = []
        for label, get in [
            (t('Selling price cut','Satış fiyatı düşüşü','Verkaufspreissenkung'), lambda m: pct(m['cut'])),
            (t('Selling price','Satış fiyatı','Verkaufspreis'), lambda m: self.price(m['row']['exportPrice'])),
            (t('Purchase price','Alış fiyatı','Bezugspreis'), lambda m: self.price(m['power'])),
            (t('Lowest base cost','Bazda en ucuz','Günstigste Basis'), lambda m: pct(m['row']['base'])),
            (t('Lowest after cut','Düşüşte en ucuz','Günstigste nach Senkung'), lambda m: pct(m['row']['stress'])),
            (t('Lowest maximum extra cost','En düşük azami ek maliyet','Kleinste max. Mehrkosten'), lambda m: pct(m['row']['regret'])),
            (t('Gap to second place','İkinciye fark','Abstand zum zweiten Platz'), lambda m: self.euro(m['gap'])),
        ]:
            comparison.append(dict(label=label, before=get(old), after=get(new)))
        preview = dict(stress=stress, signature=trial['signature'], winner=new['row']['regret'], comparison=comparison)
        self.market_rows(old)
        self.assumptions()
        self.row(t('Proposed cut', 'Önerilen düşüş', 'Vorgeschlagene Senkung'), pct(new['cut']),
                 f'oe-investment/1 · settings.stress = {stress} % · Δ = {delta} pp')
        self.market_rows(new, preview=True)
        return self.result('preview', t('Lowest maximum extra cost','En düşük azami ek maliyet',
                                        'Kleinste max. Mehrkosten')+f' · {now} → {then}',
            t(f'Change in cut {points} percentage points. Only net sales are affected. Purchases keep the base price. ',
              f'Düşüşteki değişim {points} yüzde puan. Düşüş yalnız net satışa uygulanır. Alış fiyatı değişmez. ',
              f'Änderung der Senkung um {points} Prozentpunkte. Nur Nettoverkäufe sind betroffen. Der Bezugspreis bleibt gleich. ')
            + self.margin(new),
            t('No probabilities assigned. Only the draft will change after approval.',
              'Olasılık atanmadı. Onaydan sonra yalnızca taslak değişir.',
              'Keine Wahrscheinlichkeiten. Nach Bestätigung ändert sich nur der Entwurf.'), preview=preview)


def answer(desk, q):
    """Only accept bounded inputs. Never accept a client-supplied answer, price or ranking."""
    query, report = _checked(desk, q)
    intent = parse_question(q['question'], q['lang'])
    explanation = _Explanation(report, q['year'])
    t, kind = explanation.t, intent['kind']
    plan = explanation.plans[intent.get('share', q['focus'])]
    if kind in ('capacity', 'capacityTrial', 'capacityRange'):
        from report_capacity import respond
        return respond(explanation, desk, query, intent)
    if kind == 'annual':
        return explanation.annual(plan, intent.get('year', q['year']))
    if kind == 'constraint':
        return explanation.constraint(plan)
    if kind == 'decision':
        return explanation.decision(plan)
    if kind == 'source':
        return explanation.source()
    if kind == 'preview':
        return explanation.preview(desk, query, intent['stress'])
    if kind == 'range':
        return explanation.result(kind, t('Check the percentage','Yüzdeyi kontrol edin','Prozentsatz prüfen'),
            t('Enter a cut from 0% to 100% with at most six decimals.',
              'Satış fiyatı düşüşünü %0 ile %100 arasında, en çok altı ondalık basamakla girin.',
              'Eine Senkung von 0 bis 100 % mit höchstens sechs Nachkommastellen eingeben.'))
    if kind == 'privacy':
        return explanation.result(kind, t('Local only','Yalnızca yerel','Nur lokal'),
            t('The assistant cannot send your project or question to another service.',
              'Asistan projenizi veya sorunuzu dışarıdaki bir servise gönderemez.',
              'Der Assistent kann Ihr Projekt oder Ihre Frage an keinen externen Dienst senden.'))
    return explanation.result('clarify', t('Which change?', 'Hangi değişiklik?', 'Welche Änderung?'),
        t('Specify the target and unit. For example, “Export price drops by 10%”. A drop by a percentage differs from falling to that level.',
          'Hedefi ve birimi belirtin. Örneğin “Satış fiyatı %10 düşsün”. Düşüş oranı ile fiyatın ineceği düzey farklıdır.',
          'Ziel und Einheit angeben, etwa „Verkaufspreis sinkt um 10 %“. Die Senkung ist vom Zielwert zu unterscheiden.'))
