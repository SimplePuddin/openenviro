"""Compare a single contract change on the same city through read, approval and replay."""
from base64 import b64encode
from copy import deepcopy
import unittest

from workspace import CityDesk, digest
from city_desk import pack


class BuyerImpactTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        desk = CityDesk()
        initial = desk.request({'op': 'plant-example'}, None)
        active = desk.commit(dict(op='commit', ticket=initial['ticket'], confirm=True))
        cls.key = active['view']['doc']['id']
        cls.start = desk.books

    def setUp(self):
        self.desk = CityDesk()
        self.desk.books = deepcopy(self.start)

    @property
    def book(self):
        return self.desk.books[self.key]

    def ask(self, op='buyer-impact', **changes):
        return self.desk.request(dict(op=op, id=self.key, revision=self.book['current']['doc']['revision'],
                                      **changes), None)

    def approve(self, offer):
        return self.desk.request(dict(op='commit', ticket=offer['ticket'], confirm=True), None)

    def update(self, **changes):
        self.approve(self.ask('plant', next=dict(self.book['current']['plant'], **changes)))

    def test_exact_annual_cost_bridge(self):
        book = deepcopy(self.book)
        comparison = self.ask()
        self.assertEqual(self.book, book)
        self.assertFalse(self.desk.pending)
        self.assertNotIn('ticket', comparison)
        self.assertEqual(comparison['recovery'], digest(pack(book)))
        self.assertEqual((comparison['schema'], comparison['revision'], comparison['synthetic']),
                         ('buyer-impact/1', 1, True))
        rows = comparison['years']
        self.assertEqual([r['year'] for r in rows], list(range(2031, 2051)))
        for i, r in enumerate(rows):
            # 2250 dry tonnes, 40% of the 75% biodegradable share lost,
            # 40% final moisture, 10% screened. First year fills the store.
            product = 2250 * (1 - .4 * .75) / .6 * .9
            self.assertEqual((r['generated'], r['sorted']), (36500, 18250))
            for role, picked in [('before', 2200), ('after', 0)]:
                leg = r[role]
                spill = product - picked - (0 if i else 100)
                self.assertEqual((leg['feed'], leg['product'], leg['sold'], leg['closing']),
                                 (4500, 2362.5, picked, 100))
                self.assertEqual((leg['overflow'], leg['returned']), (spill, spill + 262.5))
                self.assertEqual(leg['opening'] + leg['product'], leg['sold'] + leg['closing'] + spill)
                self.assertEqual(leg['common'], 23240 + leg['returned'])
                self.assertEqual(leg['occupied'], leg['common'] * 1.375)
            self.assertEqual((r['lostRevenue'], r['extraHaul'], r['extraDisposal']),
                             (2200 * 20, 2200 * 20 * .1, 2200 * 20))
            self.assertEqual(r['change'], 92400 if r['year'] < 2045 else None)
        self.assertEqual((rows[0]['before']['net'], rows[0]['after']['net']), (990325, 1082725))
        for side, reserve, full in [('before', 2044, 2046), ('after', 2043, 2045)]:
            self.assertEqual(next(r['year'] for r in rows if r[side]['designMargin'] < 0), reserve)
            self.assertEqual(next(r['year'] for r in rows if r[side]['remaining'] < 0), full)

    def test_approved_recovery_and_undo_redo(self):
        offer = self.ask(preview=True)
        self.approve(offer)
        approved = self.ask()
        self.assertFalse(approved['hasBuyer'])
        self.assertEqual(approved['referenceRevision'], 1)
        self.assertEqual(approved['years'], offer['years'])
        with self.assertRaisesRegex(ValueError, 'buyerWithdrawn'):
            self.ask(preview=True)
        saved = pack(self.book)
        self.ask('undo')
        self.assertTrue(self.ask()['hasBuyer'])
        self.ask('redo')
        self.assertEqual(self.ask()['years'], offer['years'])
        self.desk = CityDesk()
        restored = self.desk.request(dict(op='restore-copy', data=b64encode(saved).decode()), None)
        self.approve(restored)
        self.assertEqual(self.ask(), approved)
        self.ask('undo')
        self.assertTrue(self.ask()['hasBuyer'])

    def test_preview_cancel_and_stale_conflict(self):
        saved = pack(self.book)
        offer = self.ask(preview=True)
        self.desk.request(dict(op='cancel', ticket=offer['ticket']), None)
        with self.assertRaisesRegex(ValueError, 'preview'):
            self.approve(offer)
        self.assertEqual(saved, pack(self.book))
        stale = self.ask(preview=True)
        self.update(storage='3250')
        with self.assertRaisesRegex(ValueError, 'conflict'):
            self.approve(stale)
        self.assertIsNotNone(self.book['current']['plant']['buyer'])

    def test_changed_source_and_invalid_history(self):
        contract = self.book['current']['plant']['buyer']
        self.update(buyer=None)
        self.update(source='Independent declaration')
        with self.assertRaisesRegex(ValueError, 'buyerHistory'):
            self.ask()
        self.update(buyer=dict(contract, price='11,25'))
        self.ask('undo')
        # No comparable contract remains in past history, only on the redo stack.
        restored = self.ask()
        self.assertEqual((restored['referenceRevision'], restored['price']), (4, 11.25))
        self.assertEqual(restored['years'][0]['lostRevenue'], 24750)
        self.book['future'][0]['doc']['id'] = 'foreign'
        with self.assertRaisesRegex(ValueError, 'history'):
            self.ask()

    def test_calendar_storage_and_rollover(self):
        contract = self.book['current']['plant']['buyer']
        self.update(storage='5000', buyer=dict(contract, start='2032', end='2032', capacity='5000'))
        a, b, c = self.ask()['years'][:3]
        self.assertEqual((a['before']['sale'], a['change']), ('closed', 0))
        self.assertEqual((b['before']['sold'], b['after']['closing'], b['change']), (4725, 4725, 94500))
        self.assertEqual((c['lostRevenue'], c['after']['overflow'], c['change']), (0, 2087.5, 2087.5 * 22))
        self.update(buyer=dict(contract, quality=False))
        self.assertEqual(self.ask()['years'][0]['change'], 0)

    def test_cost_withheld_but_mass_visible(self):
        self.update(screen='0', storage='0', outlet='unresolved',
                    buyer=dict(self.book['current']['plant']['buyer'], capacity='2625'))
        r = self.ask()['years'][0]
        self.assertTrue(r['after']['uncertain'])
        self.assertEqual((r['after']['open'], r['after']['returned']), (2625, 0))
        self.assertIsNotNone(r['before']['net'])
        self.assertIsNone(r['after']['net'])
        self.assertIsNone(r['change'])
        self.update(land='0')
        self.assertIn('area', self.ask()['years'][0]['before']['flags'])

    def test_tiny_credit_survives_rounding(self):
        contract = dict(self.book['current']['plant']['buyer'], capacity='.000001', price='0,000001')
        self.update(storage='4500', loss='0', moisture='50', screen='0', buyer=contract)
        r = self.ask()['years'][0]
        self.assertEqual(r['after']['net'], r['before']['net'])
        self.assertEqual(r['change'], 1e-12)

    def test_reject_tampered_results_and_requests(self):
        for bad in (dict(preview=1), dict(preview='false'), dict(cost=0)):
            with self.assertRaises(ValueError):
                self.ask(**bad)
        for section, field, value in [('flowStudy', 'feed', 0), ('plantStudy', 'status', 'ok'),
                                      ('plantStudy', 'net', 0), ('plantStudy', 'closing', float('inf'))]:
            row = self.book['current'][section]['years'][-1]
            original = row[field]
            row[field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.ask(preview=True)
            self.assertFalse(self.desk.pending)
            row[field] = original
