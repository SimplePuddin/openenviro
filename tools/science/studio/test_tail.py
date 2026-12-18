"""End-to-end synthetic city, material receiver, landfill and water checks."""
import base64
from copy import deepcopy
import tempfile
import unittest

from workspace import Workspace, digest, encode, parse
from flow_evidence import verify_flow
from routing_evidence import verify_routing
from tail_evidence import verify_tail
from test_flow import sample
from test_routing import settings


def downstream():
    water = dict(area='10000', rain='800', evap='300', runoff='25', external='0', initial='0',
                 storage='500', drain='50', collection='90', capacity='6', days='300',
                 recovery='80', cod='1000', removal='90', transfer='50', specific='2',
                 tariff='0.15', fee='3')
    return dict(version=1, kind='synthetic', source='Synthetic · 2031', receiver='Organics 02',
                gate='A', names=['Fibre', 'Organics'], allowed=[False, True],
                excess='0', reject='100', bypass='50', fallback='common', spill='common',
                start='2031', end='2050', days='300', capacity='15', moisture='60',
                minCN='10', maxCN='30', distance='30', fee='12', specific='20', tariff='0.15',
                density='0.8', cover='10', reserve='10', space='500000', water=water)


class TailTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.w = Workspace(tmp.name)
        desk = cls.w.desk
        seed = desk.start('rural')
        fields = dict(seed['fields'], basePopulation='100000', baseWasteRate='1',
                      annualPopulationGrowth='0', annualWasteRateGrowth='0', designYear='2031')

        def accept(**q):
            preview = desk.request(q, cls.w)
            return desk.commit(dict(op='commit', ticket=preview['ticket'], confirm=True))['view']

        city = accept(op='start', ticket=seed['ticket'], fields=fields, note='Declared demand')
        cls.key = city['doc']['id']
        routed = accept(op='route', id=cls.key, revision=city['doc']['revision'],
                        fields=city['fields'], note='', next=settings())
        accept(op='flow', id=cls.key, revision=routed['doc']['revision'], next=sample())
        cls.original = deepcopy(desk.books)

    def setUp(self):
        self.d = self.w.desk
        self.d.books = deepcopy(self.original)
        self.d.pending.clear()
        self.t = downstream()

    def current(self):
        return self.d.books[self.key]['current']

    def ask(self, op, **kw):
        return self.d.request(dict(op=op, id=self.key, revision=self.current()['doc']['revision'], **kw), self.w)

    def approve(self, p):
        return self.d.commit(dict(op='commit', ticket=p['ticket'], confirm=True))['view']

    def line(self, **kw):
        return self.approve(self.ask('tail', next=dict(self.t, **kw)))['tailStudy']

    def route(self, r):
        return self.approve(self.ask('route', fields=self.current()['fields'], note='', next=r))

    def edit(self, **changes):
        return self.approve(self.ask('edit', fields=dict(self.current()['fields'], **changes), note='Scenario'))

    def file(self, op='save-copy'):
        data = self.ask(op)
        raw = base64.b64decode(data['data'], validate=True)
        self.assertEqual(data['sha256'], digest(raw))
        return raw

    def table(self, op='tail-years'):
        return verify_tail(self.file(), self.file(op), op)

    def restore(self, card):
        return self.d.request(dict(op='restore-copy', data=base64.b64encode(card).decode()), self.w)

    def test_selected_feed_and_network_are_distinct(self):
        before = self.current()['flowStudy']['design']
        result = self.line()
        x = result['design']
        self.assertEqual(result['revision'], self.current()['doc']['revision'])
        self.assertEqual(self.current()['flowStudy']['design'], before)
        # 7,300 organic tonnes minus 1,460 unprocessed and 584 picked.
        # Only half the unprocessed fraction is offered. No surplus is offered.
        self.assertAlmostEqual(x['requested'], (7300 - 1460 - 584) + 1460 / 2)
        for k, n in dict(accepted=4500, direct=5694, bypass=1486, refused=0, residual=11680,
                         generated=36500, received=6570, otherProducts=2190, common=23240,
                         unresolved=0, margin=5960, moisture=.5, cn=15).items():
            self.assertAlmostEqual(x[k], n, msg=k)
        self.assertEqual((x['reason'], x['status'], result['firstBypass']), ('limit', 'ok', 2031))
        for y in result['years']:
            self.assertAlmostEqual(sum(y[k] for k in ('received', 'accepted', 'common', 'unresolved', 'otherProducts')),
                                   y['generated'])

    def test_water_dry_elements_and_biodegradable_partitions(self):
        x = self.line(spill='unresolved')['design']
        receiver, common, open_mass = x['bins']
        self.assertAlmostEqual(common[0], 5694)
        self.assertAlmostEqual(open_mass[0], 1486)
        # One selected organic stream, 50% water and 7% unspecified dry matter.
        want = [4500, 2250, 2250, 1012.5, 135, 855, 67.5, 11.25, 11.25, 157.5, 1687.5, 562.5]
        for a, b in zip(receiver, want, strict=True):
            self.assertAlmostEqual(a, b)
        primary = self.current()['flowStudy']['design']
        for key, amounts in enumerate(zip(*x['bins'], strict=True)):
            self.assertAlmostEqual(sum(amounts), sum(b[key] for b in primary['bins'][1:]))
        for material, row in zip(primary['ledger'], x['parts'], strict=True):
            self.assertAlmostEqual(sum(row), sum(material[1:]))
        self.assertEqual(self.table('tail-ledger')['rows'], 100)

    def test_near_saturated_biodegradable_feed_retains_trace_solids(self):
        self.edit(basePopulation='9999000')
        f = sample()
        for part in f['parts']:
            part.update(water='99.999999', bio='99.999999')
        primary = self.approve(self.ask('flow', next=f))['flowStudy']['design']
        x = self.line()['design']
        self.assertEqual(x['reason'], 'quality')
        # Both complements are 10^-8. Subtracting rounded masses loses the trace fraction.
        for rows, wet in ((primary['bins'], primary['feed']), (x['bins'], x['residual'])):
            self.assertAlmostEqual(sum(v[2] for v in rows), wet * 1e-8, delta=1e-14)
            self.assertAlmostEqual(sum(v[11] for v in rows), wet * 1e-16, delta=1e-22)
        self.table('tail-ledger')
        verify_flow(self.file(), self.file('flow-ledger'), False)

    def test_known_cost_includes_each_leg_and_power_once(self):
        x = self.line()['design']
        expected = dict(intake=365 * (1000 + 170), haul=23240 * .5, disposal=23240 * 20,
                        primary=6570 * 6.5, secondary=4500 * 15, kwh=90000, power=13500,
                        baseline=1038425, total=1027175, delta=-11250)
        for k, n in expected.items():
            self.assertAlmostEqual(x[k], n, msg=k)
        z = self.line(fee='14,5')['design']
        self.assertAlmostEqual(z['delta'], 0)
        self.table()

    def test_mixture_uses_dry_mass_and_proportional_intake(self):
        y = self.line(allowed=[True, True], bypass='0')['design']
        # The two eligible reject masses are 1,752 and 5,256 t per year.
        self.assertAlmostEqual(y['moisture'], .25 * .2 + .75 * .5)
        self.assertAlmostEqual(y['cn'], (1401.6 * .4 + 2628 * .45) / (1401.6 * .01 + 2628 * .03))
        self.assertAlmostEqual(y['parts'][0][1], 1125)
        self.assertAlmostEqual(y['parts'][1][1], 3375)
        self.assertAlmostEqual(y['parts'][0][3], 627)
        self.assertAlmostEqual(y['parts'][1][3], 1881)
        self.table('tail-ledger')

    def test_excess_can_be_routed_without_reusing_primary_delivery(self):
        x = self.line(allowed=[True, True], excess='100', reject='0', bypass='0', maxCN='100')['design']
        self.assertAlmostEqual(x['accepted'], 1022)
        self.assertAlmostEqual(x['received'], 6570)
        self.assertAlmostEqual(x['direct'], 7008 + 3650)
        self.assertAlmostEqual(x['parts'][1][1], 1022 / 13)
        self.table()

    def test_all_or_none_diversion_and_no_implicit_recovery(self):
        empty = self.line(reject='0', bypass='0')['design']
        self.assertEqual((empty['reason'], empty['moisture'], empty['cn']), ('empty', None, None))
        self.assertAlmostEqual(empty['total'], 1038425)
        self.assertEqual(empty['kwh'], 0)
        self.table()
        y = self.line(allowed=[True, True], excess='100', bypass='100', capacity='100', maxCN='100')['design']
        self.assertAlmostEqual(y['accepted'], 11680)
        self.assertAlmostEqual(y['common'], 16060)
        self.assertEqual((y['bypass'], y['direct'], y['reason']), (0, 0, 'within'))
        self.table('tail-ledger')

    def test_inclusive_quality_boundaries_and_separate_refusal(self):
        good = self.line(moisture='50', minCN='15', maxCN='15')['design']
        self.assertAlmostEqual(good['accepted'], 4500)
        self.table()
        for change in (dict(moisture='49,999999'), dict(maxCN='14.999999'), dict(minCN='15.000001')):
            with self.subTest(change=change):
                x = self.line(**change)['design']
                self.assertEqual((x['reason'], x['accepted'], x['bypass'], x['kwh']), ('quality', 0, 0, 0))
                self.assertAlmostEqual(x['refused'], 5986)
                self.assertAlmostEqual(x['delta'], 0)
                self.table()

    def test_absent_nitrogen_does_not_qualify(self):
        f = sample()
        f['parts'][1]['N'] = '0'
        self.approve(self.ask('flow', next=f))
        x = self.line(minCN='0', maxCN='1000000')['design']
        self.assertEqual((x['cn'], x['reason'], x['accepted']), (None, 'quality', 0))
        self.table()

    def test_calendar_and_exact_capacity_boundary(self):
        study = self.line(start='2032', end='2032', days='1', capacity='5986')
        a, b, c = study['years'][:3]
        self.assertEqual([v['reason'] for v in [a, b, c]], ['closed', 'within', 'closed'])
        self.assertEqual((a['capacity'], a['accepted'], a['refused']), (0, 0, 0))
        self.assertAlmostEqual(a['bypass'], 5986)
        self.assertEqual((b['capacity'], b['bypass']), (5986, 0))
        self.table()
        y = self.line(days='1', capacity='5985.999999', spill='unresolved')['design']
        self.assertEqual((y['reason'], y['status'], y['total']), ('limit', 'unresolved', None))
        self.assertAlmostEqual(y['unresolved'], .000001, delta=2e-12)
        self.table()

    def test_zero_capacity_and_unresolved_paths_are_exclusive(self):
        y = self.line(capacity='0', fallback='unresolved', spill='unresolved')['design']
        self.assertEqual((y['reason'], y['status'], y['total'], y['delta']), ('limit', 'unresolved', None, None))
        self.assertAlmostEqual(y['unresolved'], 11680)
        self.assertAlmostEqual(y['common'], 16060)
        self.assertAlmostEqual(y['stressMargin'], 500000 - 27740 / .8 * 1.1 * 1.1)
        self.assertEqual(y['secondary'], 0)
        self.table()

    def test_unresolved_volume_uncertainty_carries_forward(self):
        result = self.line(start='2032', spill='unresolved', capacity='100')
        first, second = result['years'][:2]
        self.assertEqual(result['firstUncertain'], 2031)
        self.assertAlmostEqual(first['unresolved'], 5986)
        self.assertEqual(second['unresolved'], 0)
        self.assertTrue(second['uncertain'])
        self.assertEqual((second['status'], second['total']), ('unresolved', None))
        self.assertAlmostEqual(second['designMargin'] - second['stressMargin'], 5986 / .8 * 1.1 * 1.1)
        self.table()

    def test_airspace_exhaustion_differs_from_reserve_warning(self):
        result = self.line()
        x = result['design']
        self.assertAlmostEqual(x['waste'], 29050)
        self.assertAlmostEqual(x['coverVolume'], 2905)
        self.assertAlmostEqual(x['occupied'], 31955)
        self.assertEqual((result['firstReserve'], result['firstFull']), (2045, 2046))
        last, full = result['years'][14:16]
        self.assertLess(last['designMargin'], 0)
        self.assertGreater(last['remaining'], 0)
        self.assertEqual(last['status'], 'ok')
        self.assertIsNotNone(last['total'])
        self.assertEqual((full['status'], full['total'], full['delta']), ('full', None, None))
        self.assertAlmostEqual(full['cumulative'], 16 * 31955)
        self.assertAlmostEqual(result['years'][-1]['remaining'], 500000 - 20 * 31955)
        self.table()

    def test_exact_airspace_and_then_one_micro_cubic_metre_short(self):
        exact = self.line(space='31955', reserve='0')
        self.assertEqual(exact['design']['remaining'], 0)
        self.assertEqual(exact['firstFull'], 2032)
        self.table()
        short = self.line(space='31954.999999', reserve='0')
        self.assertEqual((short['firstFull'], short['design']['total']), (2031, None))
        self.table()

    def test_multiple_overloads_do_not_hide_unknown_mass(self):
        r = settings()
        r['sites'][1]['capacity'] = '29'
        r['sites'][2].update(mode='unknown', onward='')
        r['capacity'] = '20'
        self.route(r)
        result = self.line(space='0')
        x = result['design']
        self.assertEqual((x['flags'], x['status'], x['total']), (['B', 'common'], 'over', None))
        self.assertEqual((result['firstOver'], result['firstUncertain'], result['firstFull']), (2031, 2031, 2031))
        self.assertAlmostEqual(x['unresolved'], 7300)
        self.assertAlmostEqual(x['common'], 15940)
        self.table()

    def test_diversion_can_resolve_old_common_overload(self):
        self.route(dict(settings(), capacity='65'))
        y = self.line()['design']
        self.assertEqual((y['flags'], y['status'], y['baseline'], y['delta']), ([], 'ok', None, None))
        self.assertAlmostEqual(y['total'], 1027175)
        self.table()

    def test_prior_open_outlets_are_replaced_only_for_this_gate(self):
        self.approve(self.ask('flow', next=dict(sample(), reject='unresolved', bypass='unresolved')))
        x = self.line()['design']
        self.assertEqual((x['status'], x['unresolved'], x['baseline'], x['delta']), ('ok', 0, None, None))
        self.assertAlmostEqual(x['total'], 1027175)
        self.table()

    def test_decimal_disposal_limit_survives_no_change_in_mass(self):
        # Same analytical shortfall as PR42P with all residuals sent to disposal.
        r = settings()
        r['sites'][0]['share'] = '50.000007'
        r['sites'][1].update({'share': '29.999993', 'yield': '20.000002'})
        r['capacity'] = '73.999998'
        self.route(r)
        f = dict(sample(), purity='0', speed='10', limit='100000')
        for part in f['parts']:
            part['pick'] = '40'
        self.approve(self.ask('flow', next=f))
        x = self.line(reject='0', bypass='0')['design']
        self.assertEqual((x['status'], x['total'], x['flags']), ('over', None, ['common']))
        self.assertAlmostEqual(x['margin'], -1.4e-13 * 365, delta=1e-22)
        self.table()

    def test_zero_city_mass_does_not_erase_surface_water(self):
        self.edit(basePopulation='0')
        result = self.line()
        x = result['design']
        self.assertEqual((x['status'], x['total'], x['cn'], x['moisture']), ('empty', None, None, None))
        self.assertEqual((x['occupied'], x['kwh'], result['firstFull']), (0, 0, None))
        self.assertAlmostEqual(result['water']['years'][0]['collected'], 2475)
        self.table()

    def test_optional_treatment_boundary_does_not_change_network_prices(self):
        result = self.line()
        a, b = result['water']['years'][:2]
        self.assertEqual(result['water']['firstBypass'], 2031)
        for k, n in dict(rain=8000, runoff=2000, evap=3000, stored=250, collected=2475,
                         leakage=275, treated=1800, bypass=675, recovered=1440, concentrate=360,
                         codIn=2475, codRecovered=180, codBypass=675, codConcentrate=810,
                         codResidual=810, kwh=3600, power=540, total=5940).items():
            self.assertAlmostEqual(a[k], n, msg=k)
        self.assertAlmostEqual(b['initial'], a['stored'])
        self.assertAlmostEqual(b['collected'], 2700)
        self.assertEqual(self.table('tail-water')['rows'], 20)
        without = self.line(water=None)
        self.assertIsNone(without['water'])
        self.assertEqual(result['years'], without['years'])
        with self.assertRaises(ValueError):
            self.ask('tail-water')

    def test_invalid_settings_cannot_issue_preview(self):
        bad = [('gate', 'B'), ('allowed', [True]), ('allowed', [0, 1]), ('allowed', [False, False]),
               ('names', self.t['names'][::-1]), ('reject', '100.000001'), ('bypass', '1,0.2'),
               ('days', '366.1'), ('start', '2051'), ('capacity', '-1'), ('density', '0'),
               ('space', '1000000001'), ('spill', 'receiver'), ('fallback', 'recycle'), ('version', True),
               ('source', ' '), ('receiver', 'bad\nname'), ('source', '\u0085Label'),
               ('receiver', 'Line\u2028break'), ('source', 'Next\u2029paragraph'),
               ('receiver', 'Label\ufeff'), ('kind', 'measured'), ('minCN', '31'),
               ('specific', '1e-999'), ('water', {}), ('total', '0')]
        for key, value in bad:
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                self.ask('tail', next=dict(self.t, **{key: value}))
        self.assertNotIn('tail', self.current())
        self.assertFalse(self.d.pending)

    def test_preview_is_atomic_cancel_and_conflict_protected(self):
        p = self.ask('tail', next=self.t)
        self.assertNotIn('tail', self.current())
        self.d.request(dict(op='cancel', ticket=p['ticket']), self.w)
        with self.assertRaises(ValueError):
            self.approve(p)
        for op in ('tail-years', 'tail-ledger', 'tail-water'):
            with self.assertRaises(ValueError):
                self.ask(op)
        pending = self.ask('tail', next=self.t)
        self.line(days='250')
        with self.assertRaises(ValueError):
            self.approve(pending)
        with self.assertRaises(ValueError):
            self.line(kind='declared')
        self.assertEqual(self.current()['tail']['days'], '250')

    def test_binding_survives_rate_edits_and_rejects_reassignment(self):
        self.line()
        new = sample()
        new['parts'][1]['name'] = 'Different material'
        for f in (None, new, dict(sample(), gate='B')):
            with self.subTest(flow=f), self.assertRaises(ValueError):
                self.ask('flow', next=f)
        f = sample()
        f['parts'][1]['pick'] = '0'
        updated = self.approve(self.ask('flow', next=f))
        self.assertAlmostEqual(updated['tailStudy']['design']['requested'], 5840 + 730)
        self.table()
        self.approve(self.ask('tail', next=None))
        self.approve(self.ask('flow', next=None))
        self.assertNotIn('tailStudy', self.current())

    def test_city_change_undo_redo_fork_and_export(self):
        first = self.line()['design']
        changed = self.edit(basePopulation='110000')['tailStudy']['design']
        self.assertAlmostEqual(changed['generated'], 40150)
        self.assertIn('C', changed['flags'])
        self.assertNotEqual(changed['occupied'], first['occupied'])
        self.assertIsNone(changed['total'])
        self.assertEqual(self.ask('undo')['view']['tailStudy']['design'], first)
        self.assertEqual(self.ask('redo')['view']['tailStudy']['design'], changed)
        self.assertEqual(self.ask('fork')['view']['tailStudy']['design'], changed)
        self.table()

    def test_history_upgrade_restore_and_legacy_exports(self):
        self.assertTrue(self.file().startswith(b'OE-CITY/3\n'))
        expected = self.line()['design']
        self.ask('undo')
        card = self.file()
        self.assertTrue(card.startswith(b'OE-CITY/4\n'))
        self.assertEqual(verify_flow(card, self.file('flow-years'), True)['rows'], 20)
        original = self.key
        self.key = self.approve(self.restore(card))['doc']['id']
        self.assertNotEqual(self.key, original)
        self.assertEqual(self.ask('redo')['view']['tailStudy']['design'], expected)
        self.assertEqual(verify_routing(self.file(), self.file('route-csv'))['rows'], 80)
        self.assertEqual(verify_flow(self.file(), self.file('flow-ledger'), False)['rows'], 100)
        self.table()
        self.approve(self.ask('tail', next=None))
        self.assertTrue(self.file().startswith(b'OE-CITY/4\n'))
        self.assertEqual(self.ask('undo')['view']['tailStudy']['design'], expected)

    def test_wrong_version_and_rehashed_future_forgery_are_rejected(self):
        self.line()
        self.ask('undo')
        raw = self.file()
        states = parse(raw.split(b'\n', 2)[2])
        states['future'][0]['tail']['names'][1] = 'Unrelated'
        body = encode(states)
        for altered in (raw.replace(b'CITY/4', b'CITY/3'), raw + b' ',
                        b'OE-CITY/4\n' + digest(body).encode() + b'\n' + body):
            with self.assertRaisesRegex(ValueError, 'copy'):
                self.restore(altered)

    def test_all_tables_reject_tampered_cells_and_foreign_files(self):
        self.line()
        card = self.file()
        for op, field, row in [('tail-years', 'secondary_receiver_t', 1),
                               ('tail-ledger', 'accepted_t', 2), ('tail-water', 'treated_m3', 1)]:
            raw = self.file(op)
            verified = verify_tail(card, raw, op)
            self.assertEqual(verified['revision'], self.current()['doc']['revision'])
            lines = raw.decode('ascii').split('\r\n')
            cells = lines[row].split(',')
            col = lines[0].split(',').index(field)
            cells[col] = str(float(cells[col]) + 1)
            lines[row] = ','.join(cells)
            for altered in ('\r\n'.join(lines).encode(), raw[:-2], raw.replace(digest(card).encode(), b'other')):
                with self.subTest(op=op), self.assertRaises(ValueError):
                    verify_tail(card, altered, op)
        self.line(source='Same amounts, new source')
        for op in ('tail-years', 'tail-ledger', 'tail-water'):
            other = self.file(op)
            with self.subTest(stale=op), self.assertRaises(ValueError):
                verify_tail(card, other, op)
