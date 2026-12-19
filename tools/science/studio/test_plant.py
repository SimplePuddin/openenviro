"""Synthetic receiver conversion, product ownership and recovery through CityDesk."""
import base64
from copy import deepcopy
import tempfile
import unittest

from workspace import Workspace, digest, encode, parse
from city_desk import snapshot
from flow_evidence import verify_flow
from plant_evidence import export_plant, replay_plant, verify_plant
from routing_evidence import verify_routing
from tail_evidence import verify_tail


def recovery(version, history):
    body = encode(history)
    return f'OE-CITY/{version}\n{digest(body)}\n'.encode('ascii') + body


class PlantTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.w = Workspace(tmp.name)
        desk = cls.w.desk
        preview = desk.request(dict(op='plant-example'), cls.w)
        approved = desk.commit(dict(op='commit', ticket=preview['ticket'], confirm=True))
        cls.key = approved['view']['doc']['id']
        cls.original = deepcopy(desk.books)

    def setUp(self):
        self.d = self.w.desk
        self.d.books = deepcopy(self.original)
        self.d.pending.clear()
        self.p = deepcopy(self.current()['plant'])

    def current(self):
        return self.d.books[self.key]['current']

    def ask(self, op, **changes):
        return self.d.request(dict(op=op, id=self.key, revision=self.current()['doc']['revision'],
                                   **changes), self.w)

    def approve(self, proposal):
        return self.d.commit(dict(op='commit', ticket=proposal['ticket'], confirm=True))['view']

    def update(self, op, **changes):
        options = dict(fields=self.current()['fields'], note='') if op == 'route' else {}
        layer = 'routing' if op == 'route' else op
        return self.approve(self.ask(op, next=dict(self.current()[layer], **changes), **options))['plantStudy']

    def edit(self, **changes):
        fields = dict(self.current()['fields'], **changes)
        return self.approve(self.ask('edit', fields=fields, note='Synthetic projection'))['plantStudy']

    def organics(self, **changes):
        parts = deepcopy(self.current()['flow']['parts'])
        parts[1].update(changes)
        return self.update('flow', parts=parts)

    def buyer(self, **changes):
        return dict(self.p['buyer'], **changes)

    def download(self, op='save-copy'):
        data = self.ask(op)
        raw = base64.b64decode(data['data'], validate=True)
        self.assertEqual(digest(raw), data['sha256'])
        return raw

    def restore(self, card):
        return self.d.request(dict(op='restore-copy', data=base64.b64encode(card).decode()), self.w)

    def tables(self):
        # Each export compares the live JS result with Decimal replay from inputs alone.
        for op in ('plant-process', 'plant-market'):
            self.download(op)

    def amounts(self, row, **expected):
        for key, value in expected.items():
            # Require exact zeros. A small absolute tolerance would hide lost trace streams.
            self.assertAlmostEqual(row[key], value, delta=abs(value)*1e-11, msg=key)

    def test_accepted_feed_wet_balance_and_whole_city_closure(self):
        v = self.current()
        s = v['plantStudy']
        self.assertEqual((s['model'], s['revision'], v['doc']['revision']), ('compost-receiver-v1', 1, 1))
        self.assertEqual(s['design'], s['years'][0])
        # 15 wet t per open day for 300 days. 75% of dry solids are accessible.
        self.amounts(s['design'], feed=4500, water=2250, dry=2250, bio=1687.5, loss=675,
                     retained=1575, gross=2625, productWater=1050, addition=0, removed=1200,
                     screen=262.5, product=2362.5)
        carry = 0
        for q, y in zip(v['tailStudy']['years'], s['years'], strict=True):
            self.assertEqual(y['year'], q['year'])
            self.amounts(y, feed=q['accepted'], opening=carry)
            self.assertAlmostEqual(y['feed'] + y['addition'], y['gross'] + y['loss'] + y['removed'])
            self.assertAlmostEqual(y['opening'] + y['product'], y['sold'] + y['closing'] + y['overflow'])
            # Receiver, screen and overflow are internal transfers at this boundary.
            external = q['received'] + q['otherProducts'] + sum(y[k] for k in
                       ('common', 'unresolved', 'sold', 'closing', 'loss', 'removed'))
            self.assertAlmostEqual(q['generated'] + y['addition'] + carry, external)
            carry = y['closing']

    def test_atom_and_air_units_independent_of_apparent_water_loss(self):
        y = self.current()['plantStudy']['design']
        # 675 t of proxy solids carry 303.75 C, 40.5 H, 256.5 O and 20.25 N.
        # Assign C and N first, then remaining H. Find incoming O2 by total mass.
        co2 = 303.75 * 44.01 / 12.01
        nh3 = 20.25 * 17.034 / 14.01
        water = (40.5 / 1.008 - 3 * 20.25 / 14.01) * 9.008
        oxygen = co2 + nh3 + water - 621
        air = 2 * oxygen * 1000 / (1.2 * .2315)
        self.amounts(y, chon=621, co2=co2, nh3=nh3, reaction=water, oxygen=oxygen,
                     air=air, hourly=air/3600, fanMargin=4000-air/3600,
                     budget=90000, kwh=air*.0004, powerMargin=90000-air*.0004)
        self.assertLess(y['chon'], y['loss'])

    def test_blend_uses_one_oxidation_fraction_on_combined_dry_elements(self):
        y = self.update('tail', allowed=[True, True], bypass='0')['design']
        # 1125 wet fibre + 3375 wet organics supply 900 + 1687.5 dry.
        # Applying separate 50% and 75% accessibility factors to C would be different.
        self.amounts(y, dry=2587.5, bio=1715.625, loss=686.25, chon=607.4804347826087,
                     co2=1087.8924514897006, nh3=19.22688367004934, reaction=337.4577611156184,
                     oxygen=837.0966614927597, air=6026613.833641178)
        self.tables()

    def test_signed_reaction_water_and_negative_oxygen_rejection(self):
        self.update('tail', minCN='0')
        # 2 C and 1 N with 2.5 O atoms require 1.5 water and zero molecular oxygen.
        y = self.organics(C='24.02', H='0', N='14.01', O='40', bio='100')['design']
        self.amounts(y, chon=702.27, reaction=-243.216, oxygen=0, air=0, kwh=0,
                     nh3=153.306, co2=792.18, removed=1350, addition=0)
        self.tables()
        before = self.download()
        with self.assertRaisesRegex(ValueError, 'plantOxygen:loss'):
            self.organics(O='40.000001')
        self.assertEqual(self.download(), before)
        self.update('plant', loss='0')
        self.amounts(self.organics(O='40.000001')['design'], chon=0, reaction=0, oxygen=0)

    def test_air_power_and_pad_equality_then_real_shortfall(self):
        self.update('tail', minCN='0')
        # 2 C2H3ON + 3 O2 -> 4 CO2 + 2 NH3. For 900 t of proxy solids,
        # 432 t O2 at 20% by mass, 1.2 kg/m³ and factor 2 require 3.6 million m³.
        self.organics(C='24.02', H='3.024', N='14.01', O='16', bio='100')
        good = self.update('plant', oxygen='20', fan='1000', specific='25', land='2100')['design']
        self.amounts(good, oxygen=432, reaction=0, hourly=1000, kwh=90000,
                     fanMargin=0, powerMargin=0, landMargin=0)
        self.assertEqual((good['flags'], good['status']), ([], 'ok'))
        self.tables()
        bad = self.update('plant', fan='999.999999', specific='25,000001', land='2099.999999')
        y = bad['design']
        self.assertEqual((bad['firstLimit'], y['flags']), (2031, ['area', 'fan', 'energy']))
        self.amounts(y, fanMargin=-1e-6, powerMargin=-.0036, landMargin=-1e-6, sold=2025)
        self.assertEqual((y['status'], y['total'], y['net'], y['delta']), ('over', None, None, None))
        self.tables()

    def test_whole_windrows_use_open_days_and_both_end_clearances(self):
        # 6 m² section, 300 m³ per row, 7 × 60 m per module plus 25% support.
        self.amounts(self.current()['plantStudy']['design'], activeVolume=900, curingVolume=300,
                     activeCount=3, curingCount=1, area=2100, landMargin=900)
        y = self.update('plant', length='49.999999')['design']
        self.amounts(y, activeCount=4, curingCount=2, area=6*7*59.999999*1.25)
        self.assertEqual(y['flags'], ['area'])
        # The same annual mass spread over fewer operating days needs more inventory.
        self.update('tail', days='200', capacity='22.5')
        z = self.update('plant', length='50', top='0', cure='0')['design']
        self.amounts(z, feed=4500, activeVolume=1350, curingVolume=0, activeCount=7,
                     curingCount=0, area=3675)
        self.tables()

    def test_added_water_cost_and_no_credit_for_site_water(self):
        before = self.current()['tailStudy']['water']
        y = self.update('plant', moisture='60', screen='0', buyer=self.buyer(capacity='4000'))['design']
        self.amounts(y, gross=3937.5, productWater=2362.5, addition=112.5, removed=0,
                     sold=3937.5, returned=0, waterCost=225, baseline=1027175,
                     total=1027400, revenue=78750, net=948650, delta=-78525)
        self.assertEqual(self.current()['tailStudy']['water'], before)
        self.assertEqual(self.update('tail', water=None)['design'], y)
        self.tables()

    def test_zero_loss_and_entire_product_screened(self):
        y = self.update('plant', loss='0', moisture='50', screen='100', reduction='100')['design']
        self.amounts(y, gross=4500, loss=0, addition=0, removed=0, chon=0, air=0, kwh=0,
                     curingCount=0, screen=4500, product=0, sold=0, revenue=0, returned=4500,
                     common=27740, baseline=1027175, delta=99000)
        self.assertEqual(y['sale'], 'empty')
        self.tables()

    def test_all_accessible_solids_lost_leaves_no_gross_product(self):
        self.organics(bio='100')
        y = self.update('plant', loss='100', moisture='99.999999', fan='10000')['design']
        self.amounts(y, loss=2250, retained=0, gross=0, removed=2250, addition=0, screen=0,
                     product=0, revenue=0, delta=0, area=2100)
        self.assertGreater(y['oxygen'], 0)
        self.tables()

    def test_trace_retained_solids_and_screen_complement_survive_replay(self):
        self.update('tail', moisture='100')
        self.organics(water='99.999999', bio='99.999999')
        y = self.update('plant', loss='99.999999', moisture='99.999999', screen='99.999999')['design']
        # Remaining dry fraction = 1 - (1 - 10^-8)^2. Rewet and screen by reciprocal scales.
        self.amounts(y, dry=4.5e-5, retained=8.999999955e-13, gross=8.999999955e-5,
                     product=8.999999955e-13, sold=8.999999955e-13)
        self.tables()

    def test_return_leg_and_sale_are_the_only_example_price_changes(self):
        s = self.current()['plantStudy']
        self.assertEqual((s['firstOverflow'], s['firstUncertain'], s['firstLimit']), (2031, None, None))
        a, b = s['years'][:2]
        # Buyer collects. Only rejects travel 20 km at 0.10 EUR/t/km, plus 20 EUR/t disposal.
        self.amounts(a, opening=0, sold=2200, closing=100, overflow=62.5, returned=325,
                     open=0, common=23565, margin=5635, haul=650, disposal=6500, revenue=44000,
                     baseline=1027175, total=1034325, net=990325, delta=-36850)
        self.amounts(b, opening=100, available=2462.5, sold=2200, closing=100, overflow=162.5,
                     returned=425, common=23665, net=992525, delta=-34650)
        # Changing blower consumption inside the existing energy allowance incurs no second charge.
        z = self.update('plant', specific='0')['design']
        self.amounts(z, kwh=0, powerMargin=90000, baseline=a['baseline'], net=a['net'])
        self.tables()

    def test_storage_carries_to_inclusive_buyer_window_before_overflow(self):
        buyer = self.buyer(start='2032', end='2033', capacity='5000')
        study = self.update('plant', storage='5000', buyer=buyer)
        a, b, c, d, e, f = study['years'][:6]
        self.assertEqual([x['sale'] for x in (a, b, c, d)], ['closed', 'within', 'within', 'closed'])
        self.amounts(a, sold=0, revenue=0, closing=2362.5)
        self.amounts(b, opening=2362.5, sold=4725, revenue=94500, closing=0)
        self.amounts(c, sold=2362.5, closing=0)
        self.amounts(e, closing=4725, overflow=0)
        self.amounts(f, available=7087.5, closing=5000, overflow=2087.5)
        self.assertEqual(study['firstOverflow'], 2036)
        self.tables()

    def test_no_buyer_failed_quality_and_zero_capacity_stay_distinct(self):
        for buyer, reason in ((None, 'none'), (self.buyer(quality=False), 'quality'),
                              (self.buyer(capacity='0'), 'limit')):
            with self.subTest(reason=reason):
                y = self.update('plant', buyer=buyer)['design']
                self.assertEqual(y['sale'], reason)
                self.amounts(y, sold=0, revenue=0, closing=100, overflow=2262.5,
                             returned=2525, total=1082725, net=1082725)
                self.download('plant-market')

    def test_empty_city_can_release_stock_without_issuing_a_baseline(self):
        self.update('plant', buyer=self.buyer(start='2032'))
        study = self.edit(baseYear='2031', annualPopulationGrowth='-100', designYear='2032')
        x, y, z = study['years'][:3]
        self.assertEqual(study['design'], y)
        self.amounts(x, closing=100, sold=0)
        self.amounts(y, opening=100, product=0, sold=100, revenue=2000, closing=0, feed=0,
                     kwh=0, budget=0, activeCount=0, curingCount=0, area=0, landMargin=3000, fanMargin=4000)
        self.assertEqual((y['status'], y['sale']), ('ok', 'within'))
        self.assertEqual((y['baseline'], y['total'], y['net'], y['delta']), (None,)*4)
        self.assertEqual((z['status'], z['sale'], z['net']), ('empty', 'empty', None))
        self.tables()

    def test_receiver_refusal_has_no_conversion_or_fictitious_sales(self):
        study = self.update('tail', moisture='49.999999')
        self.assertEqual(self.current()['tailStudy']['design']['reason'], 'quality')
        y = study['design']
        self.assertEqual((y['sale'], y['status'], study['firstOverflow']), ('empty', 'ok', None))
        self.amounts(y, feed=0, air=0, budget=0, gross=0, closing=0, returned=0,
                     baseline=1038425, net=1038425, delta=0)
        self.tables()

    def test_exact_sale_limit_and_one_microtonne_open(self):
        exact = self.update('plant', buyer=self.buyer(capacity='2625'), screen='0', storage='0',
                            outlet='unresolved')
        self.assertIsNone(exact['firstUncertain'])
        self.assertIsNone(exact['firstOverflow'])
        self.assertEqual(exact['design']['sale'], 'within')
        self.amounts(exact['design'], available=2625, sold=2625, open=0)
        short = self.update('plant', buyer=self.buyer(capacity='2624.999999'))
        y = short['design']
        self.assertEqual((y['sale'], short['firstOverflow'], y['total']), ('limit', 2031, None))
        self.amounts(y, sold=2624.999999, open=1e-6, overflow=1e-6, returned=0)
        self.tables()

    def test_incremental_credit_survives_rounding_of_city_total(self):
        # Absolute city costs cannot resolve 10^-12 EUR. The changed leg still can.
        tiny = self.buyer(capacity='.000001', price='0,000001')
        y = self.update('plant', loss='0', moisture='50', screen='0', storage='4500', buyer=tiny)['design']
        self.amounts(y, returned=0, sold=1e-6, revenue=1e-12, delta=-1e-12, closing=4499.999999)
        z = self.update('plant', buyer=self.buyer(capacity='4500', price='500'))['design']
        self.amounts(z, closing=0, revenue=2250000, net=-1222825, delta=-2250000)
        self.tables()

    def test_unresolved_rejects_persist_in_stress_case_after_plant_closes(self):
        self.update('tail', end='2031')
        study = self.update('plant', outlet='unresolved', distance='100000')
        x, y = study['years'][:2]
        self.assertEqual(study['firstUncertain'], 2031)
        self.amounts(x, returned=0, open=325, unresolved=325, common=23240, haul=0, disposal=0,
                     occupied=31955, stressMargin=464357.9375)
        self.amounts(y, feed=0, open=0, unresolved=0, sold=100, revenue=2000)
        self.assertTrue(y['uncertain'])
        self.assertEqual((y['status'], y['net']), ('unresolved', None))
        self.assertAlmostEqual(y['designMargin'] - y['stressMargin'], 325*1.375*1.1)
        self.tables()

    def test_returned_mass_advances_reserve_warning_and_withholds_full_year(self):
        s = self.current()['plantStudy']
        self.assertEqual(self.current()['tailStudy']['firstReserve'], 2045)
        self.assertEqual((s['firstReserve'], s['firstFull']), (2044, 2046))
        a, b, full = (s['years'][i] for i in (0, 13, 15))
        self.amounts(a, occupied=32401.875, cumulative=32401.875, remaining=467598.125)
        self.amounts(b, cumulative=455413.75, designMargin=-955.125, remaining=44586.25, net=992525)
        self.assertEqual((full['status'], full['total'], full['net'], full['delta']), ('full', None, None, None))
        self.amounts(s['years'][-1], cumulative=650650, remaining=-150650, sold=2200)
        self.assertEqual(self.update('tail', space='32401.875')['firstFull'], 2032)
        short = self.update('tail', space='32401.874999')
        self.assertEqual(short['firstFull'], 2031)
        self.amounts(short['design'], remaining=-1e-6, baseline=1027175)
        self.tables()

    def test_product_returns_can_overload_an_initially_feasible_disposal_site(self):
        s = self.update('route', days='1', capacity='23565')
        a, b = s['years'][:2]
        self.assertEqual((a['flags'], a['margin'], s['firstLimit']), ([], 0, 2032))
        self.assertEqual((b['flags'], b['status'], b['net']), (['common'], 'over', None))
        self.amounts(b, margin=-100, baseline=1027175, sold=2200)
        self.tables()

    def test_all_limits_visible_even_when_site_is_full_and_outlet_uncertain(self):
        sites = deepcopy(self.current()['routing']['sites'])
        sites[0]['capacity'] = '49'
        sites[1]['capacity'] = '29'
        sites[2].update(mode='unknown', onward='')
        self.update('route', sites=sites, capacity='1')
        self.update('tail', space='0', specific='0')
        s = self.update('plant', fan='0', land='0')
        y = s['design']
        self.assertEqual(y['flags'], ['A', 'B', 'common', 'area', 'fan', 'energy'])
        self.assertEqual((s['firstFull'], s['firstLimit'], s['firstUncertain']), (2031,)*3)
        self.assertEqual((y['status'], y['total'], y['net'], y['delta']), ('over', None, None, None))
        self.amounts(y, unresolved=7300, common=16265, returned=325, sold=2200)
        self.tables()

    def test_large_windrow_count_keeps_the_last_partial_row(self):
        y = self.update('plant', height='.000001', length='.001001', base='.001',
                        top='0', cure='0')['design']
        # Each module holds 1001 / (2 × 10^15) m³. Binary division can round down.
        self.assertEqual(y['activeCount'], (900 * 2 * 10**15 + 1000) // 1001)
        self.tables()
        with self.assertRaisesRegex(ValueError, 'plantGeometry:length'):
            self.update('plant', length='.000001')

    def test_water_exchange_guard_does_not_hide_a_real_trace_addition(self):
        self.update('plant', loss='0', moisture='50')
        self.update('tail', allowed=[True, True], bypass='0')
        parts = deepcopy(self.current()['flow']['parts'])
        parts[0].update(share='.000001', pick='99.999987')
        parts[1].update(share='99.999999')
        inside = self.update('flow', parts=parts, purity='0')['design']
        self.amounts(inside, addition=0, removed=0)
        self.tables()
        # Fibre needs 0.6 t of water per wet tonne. One more millionth of
        # a percentage point rejected crosses the 8-epsilon guard at 2250 t.
        parts[0]['pick'] = '99.999986'
        outside = self.update('flow', parts=parts)['design']
        fibre = 4500 * 14e-16 / (.9 * (1-1e-8) + 14e-16)
        self.amounts(outside, addition=.6*fibre, removed=0, waterCost=1.2*fibre)
        self.tables()

    def test_preview_cancel_and_stale_ticket_do_not_replace_approved_inputs(self):
        before = self.download()
        p = self.d.request(dict(op='plant-example'), self.w)
        self.assertEqual(len(self.d.books), 1)
        self.d.request(dict(op='cancel', ticket=p['ticket']), self.w)
        with self.assertRaises(ValueError):
            self.approve(p)
        proposal = self.ask('plant', next=dict(self.p, screen='30'))
        with self.assertRaises(ValueError):
            self.d.commit(dict(op='commit', ticket=proposal['ticket'], confirm=False))
        self.assertEqual(self.download(), before)
        self.update('plant', screen='20')
        with self.assertRaisesRegex(ValueError, 'conflict'):
            self.approve(proposal)
        self.assertEqual(self.current()['plant']['screen'], '20')

    def test_receiver_gate_and_price_year_are_pinned_until_removal(self):
        current = self.current()
        for tail in (None, dict(current['tail'], receiver='Elsewhere')):
            with self.assertRaisesRegex(ValueError, 'plantLink:receiver'):
                self.ask('tail', next=tail)
        with self.assertRaisesRegex(ValueError, 'plantLink:gate'):
            self.update('plant', gate='B')
        with self.assertRaisesRegex(ValueError, 'plantYear:priceYear'):
            self.update('route', priceYear='2032')
        with self.assertRaises(ValueError):
            self.update('plant', kind='declared')
        self.assertFalse(self.d.pending)
        self.approve(self.ask('plant', next=None))
        self.assertNotIn('plantStudy', self.current())
        for op in ('plant-process', 'plant-market'):
            with self.assertRaises(ValueError):
                self.ask(op)
        self.approve(self.ask('tail', next=None))
        with self.assertRaisesRegex(ValueError, 'plantLink:receiver'):
            self.ask('plant', next=self.p)

    def test_invalid_inputs_refused_by_editor_and_decimal_replay(self):
        bad = dict(version=True, kind='measured', source='bad\u2028label', receiver='Other',
                   loss='100.000001', moisture='100', screen='1,0.2', density='0', active='1.5',
                   cure='366', top='4.000001', oxygen='0', airDensity='', factor='0.999999',
                   hours='24.1', fan='1000000001', specific='1e-9', storage='-1', outlet='sale',
                   waterRate=2, distance='100001', total='0')
        buyers = dict(source=' ', name='x'*61, quality=1, start='2051', end='2031.5',
                      price='0.0000001', capacity='1000000001', extra=True)
        invalid = [dict(self.p, **{k: v}) for k, v in bad.items()]
        invalid.extend(dict(self.p, buyer=self.buyer(**{k: v})) for k, v in buyers.items())
        invalid.append({k: v for k, v in self.p.items() if k != 'buyer'})
        invalid.append(dict(self.p, buyer={}))
        for plant in invalid:
            with self.subTest(change={k: v for k, v in plant.items() if v != self.p.get(k)}):
                with self.assertRaises(ValueError):
                    self.ask('plant', next=plant)
                with self.assertRaises(ValueError):
                    replay_plant(dict(snapshot(self.current()), plant=plant))
        self.assertFalse(self.d.pending)
        self.assertEqual(self.current()['plant'], self.p)

    def test_old_copies_restore_without_implied_conversion(self):
        base = snapshot(self.current())
        for version, layer in [(4, 'plant'), (3, 'tail'), (2, 'flow'), (1, 'routing')]:
            del base[layer]
            card = recovery(version, dict(current=base, past=[], future=[]))
            restored = self.approve(self.restore(card))
            self.assertNotIn('plantStudy', restored)
            self.assertEqual(set(snapshot(restored)), set(base))
            if version == 4:
                self.assertEqual(restored['tailStudy'], self.current()['tailStudy'])

    def test_v5_redo_survives_restore_and_supports_previous_exports(self):
        expected = self.update('plant', screen='25')['design']
        self.ask('undo')
        card = self.download()
        self.assertTrue(card.startswith(b'OE-CITY/5\n'))
        original = self.key
        self.key = self.approve(self.restore(card))['doc']['id']
        self.assertNotEqual(original, self.key)
        self.assertEqual(self.ask('redo')['view']['plantStudy']['design'], expected)
        self.assertEqual(self.approve(self.ask('fork'))['plantStudy']['design'], expected)
        card = self.download()
        self.assertEqual(verify_routing(card, self.download('route-csv'))['rows'], 80)
        self.assertEqual(verify_flow(card, self.download('flow-ledger'), False)['rows'], 100)
        for op, count in [('tail-years', 20), ('tail-ledger', 100), ('tail-water', 20)]:
            self.assertEqual(verify_tail(card, self.download(op), op)['rows'], count)
        self.tables()
        self.approve(self.ask('plant', next=None))
        self.assertTrue(self.download().startswith(b'OE-CITY/5\n'))
        self.assertEqual(self.ask('undo')['view']['plantStudy']['design'], expected)

    def test_rehashed_foreign_receiver_in_future_and_derived_fields_rejected(self):
        self.update('plant', loss='60')
        self.ask('undo')
        card = self.download()
        data = parse(card.split(b'\n', 2)[2])
        data['future'][0]['plant']['receiver'] = 'Unrelated'
        extra = parse(card.split(b'\n', 2)[2])
        extra['current']['plantStudy'] = self.current()['plantStudy']
        for altered in (recovery(5, data), recovery(5, extra), card.replace(b'CITY/5', b'CITY/4'), card+b' '):
            with self.assertRaisesRegex(ValueError, 'copy'):
                self.restore(altered)
        self.assertEqual(self.download(), card)

    def test_tables_bind_each_year_and_reject_changed_claims_and_source(self):
        self.update('plant', source='=PRIVATE()', buyer=self.buyer(name='@PRIVATE()'))
        card = self.download()
        for op, changes in [('plant-process', {'product_wet_t': '0', 'active_windrows': '3.01'}),
                            ('plant-market', {'sold_t': '1', 'status': 'empty', 'net_eur': ''})]:
            raw = self.download(op)
            self.assertNotIn(b'PRIVATE', raw)
            audit = verify_plant(card, raw, op)
            self.assertEqual((audit['rows'], audit['recovery'], audit['scientificAcceptance']),
                             (20, digest(card), 'NOT_ASSERTED'))
            for label, value in dict(changes, year='2031', price_year='2032', recovery_sha256='0'*64).items():
                rows = raw.decode('ascii').split('\r\n')
                cells = rows[2].split(',')
                cells[rows[0].split(',').index(label)] = value
                rows[2] = ','.join(cells)
                with self.subTest(label=label), self.assertRaises(ValueError):
                    verify_plant(card, '\r\n'.join(rows).encode(), op)
            with self.assertRaises(ValueError):
                verify_plant(card, raw[:-2], op)
            stale = deepcopy(self.current())
            stale['plantStudy']['revision'] -= 1
            with self.assertRaises(ValueError):
                export_plant(stale, card, op)
        self.update('plant', source='Same amounts, new citation')
        for op in ('plant-process', 'plant-market'):
            with self.assertRaises(ValueError):
                verify_plant(card, self.download(op), op)
