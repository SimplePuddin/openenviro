"""Independent inventory checks and end-to-end private dossier validation."""
import base64
from copy import deepcopy
from decimal import Decimal as D
from io import BytesIO
from itertools import product
import json
import unittest
from zipfile import ZipFile

from workspace import digest
from city_desk import CityDesk, pack, snapshot
from plant_evidence import replay_plant
from plant_report import (build_plant_report, verify_plant_report, CITY, MARKET,
                          PROCESS, price_floor, tables, stored_archive)
from storage_plan import size_storage


class CompostReportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        d = CityDesk()
        stage = d.request(dict(op='plant-example'), None)
        cls.view = d.commit(dict(op='commit', ticket=stage['ticket'], confirm=True))['view']
        cls.book = d.books[cls.view['doc']['id']]
        cls.card = pack(cls.book)
        cls.current = snapshot(cls.view)
        cls.rows = replay_plant(cls.current)
        cls.archive = build_plant_report(cls.view, cls.card, 'tr')
        with ZipFile(BytesIO(cls.archive)) as z:
            cls.contents = {k:z.read(k) for k in z.namelist()}

    def test_minimum_pickup_and_storage_are_separate(self):
        p = self.current['plant']
        plan = size_storage(p, self.rows)
        self.assertEqual(plan, dict(storageKg=3250000, pickupKg=2357500, window=(2031,2050),
                                    peakYear=2050, blockedYear=None))
        for cap, storage, spills in [('2357.5','100',False), ('2357.499999','100',True),
                                     ('2200','3250',False), ('2200','3249.999999',True)]:
            alt = dict(p, buyer=dict(p['buyer'], capacity=cap), storage=storage)
            r = replay_plant(dict(self.current, plant=alt))
            self.assertEqual(any(y['overflow']>0 for y in r), spills)

    def test_pickup_sizing_brute_force_in_kg(self):
        p = self.current['plant']
        # Compare the interval bound with discrete replay of all feasible
        # kg/year capacities for every three-year stream and operating window.
        for quantities in product((0,2,5), repeat=3):
            rows = [dict(year=2031+j,product=D(x)/1000) for j,x in enumerate(quantities)]
            for opening,closing in [(0,2),(0,0),(1,2),(1,1),(2,2)]:
                buyer = dict(p['buyer'], start=str(2031+opening), end=str(2031+closing))
                for store in (0,2,4,9):
                    def feasible(cap):
                        left = 0
                        for j,amount in enumerate(quantities):
                            left = max(0, left+amount-(cap if opening<=j<=closing else 0))
                            if left>store:
                                return False
                        return True
                    actual = size_storage(dict(p,buyer=buyer,storage=str(D(store)/1000)), rows)
                    self.assertEqual(actual['pickupKg'], next((v for v in range(16) if feasible(v)), None))

    def test_missing_buyer_and_ineligible_years(self):
        p = self.current['plant']
        for buyer in [None,dict(p['buyer'],quality=False),dict(p['buyer'],start='2032')]:
            result = size_storage(dict(p,buyer=buyer), self.rows)
            self.assertIsNone(result['pickupKg'])
            self.assertEqual(result['blockedYear'],2031)
        self.assertEqual(size_storage(dict(p,buyer=None),self.rows)['storageKg'],47250000)
        self.assertEqual(size_storage(dict(p,buyer=None,storage='47250'),self.rows)['pickupKg'],0)

    def test_no_reuse_of_capacity_before_production(self):
        p = dict(self.current['plant'], storage='1')
        rows = [dict(year=2031+i,product=D(t)) for i,t in enumerate([0,0,2,4])]
        result = size_storage(p, rows)
        self.assertEqual((result['pickupKg'],result['window']),(3000,(2034,2034)))
        with self.assertRaises(ValueError):
            size_storage(p, rows[::2])

    def test_break_even_requires_issued_prices_and_sales(self):
        self.assertEqual(price_floor(self.rows[0]),D('3.25'))
        self.assertEqual(price_floor(self.rows[1]),D('4.25'))
        self.assertIsNone(price_floor(self.rows[-1]))
        self.assertIsNone(price_floor(dict(self.rows[0],sold=0)))

    def test_multilingual_archive_matches_approved_downloads(self):
        for lang, heading in [('en','Avoiding stock overflow'),('tr','Stok taşmasını önleme'),
                              ('de','Lagerüberlauf vermeiden')]:
            raw = build_plant_report(self.view, self.card, lang)
            if lang=='tr':
                self.assertEqual(raw, self.archive)
            receipt = verify_plant_report(raw,self.card,self.contents[PROCESS],self.contents[MARKET],lang)
            self.assertEqual(receipt['sha256'],digest(raw))
            self.assertEqual(receipt['tables'],8)
            with ZipFile(BytesIO(raw)) as z:
                self.assertEqual(z.read(CITY), self.card)
                self.assertEqual(len(z.namelist()),11)
                manifest = json.loads(z.read('manifest.json'))
                self.assertEqual(manifest['sha256'],{k:digest(z.read(k)) for k in z.namelist()[:-1]})
                self.assertEqual(manifest['scientificAcceptance'],'NOT_ASSERTED')
                html = z.read('report.html').decode()
                for term in [heading,'990325','1082725','2357500','3250000',digest(self.card),"default-src 'none'"]:
                    self.assertIn(term,html)
                self.assertNotIn('<script',html)
        self.assertEqual(pack(self.book),self.card)

    def test_non_water_archive_and_escaped_source(self):
        d = CityDesk()
        key = self.current['doc']['id']
        d.books[key]=deepcopy(self.book)
        def issue(op,**values):
            return d.request(dict(op=op,id=key,revision=d.books[key]['current']['doc']['revision'],**values),None)
        for layer,settings in [('tail',dict(self.current['tail'],water=None)),
                               ('plant',dict(self.current['plant'],source='<b>unit</b>',buyer=None))]:
            change = issue(layer,next=settings)
            d.commit(dict(op='commit',ticket=change['ticket'],confirm=True))
        def download(op,**values):
            return base64.b64decode(issue(op,**values)['data'],validate=True)
        raw = download('plant-report',lang='en')
        card = download('save-copy')
        result = verify_plant_report(raw,card,download('plant-process'),download('plant-market'),'en')
        self.assertEqual(result['tables'],7)
        with ZipFile(BytesIO(raw)) as z:
            self.assertNotIn('Site_Water.csv',z.namelist())
            page = z.read('report.html').decode()
            self.assertIn('&lt;b&gt;unit&lt;/b&gt;',page)
            self.assertNotIn('<b>unit</b>',page)
            self.assertIn('No finite pickup rate',page)
        with self.assertRaises(ValueError):
            d.request(dict(op='plant-report',lang='en',id=key,revision=1),None)

    def test_extra_missing_corrupt_and_stale_members(self):
        variants = [dict(self.contents,extra=b'x'), {k:v for k,v in self.contents.items() if k!='Routing.csv'}]
        for name in [CITY, 'report.html','manifest.json',*tables(self.current).values()]:
            variants.append({**self.contents,name:self.contents[name]+b' '})
        for parts in variants:
            with self.assertRaises(ValueError):
                verify_plant_report(stored_archive(parts), self.card,self.contents[PROCESS],self.contents[MARKET],'tr')
        for lang in ['de','ru',None]:
            with self.assertRaises(ValueError):
                verify_plant_report(self.archive,self.card,self.contents[PROCESS],self.contents[MARKET],lang)

    def test_stale_study_and_different_recovery_document(self):
        stale = deepcopy(self.view)
        stale['plantStudy']['years'][0]['sold'] += 1
        with self.assertRaises(ValueError):
            build_plant_report(stale,self.card,'en')
        altered = deepcopy(self.book)
        altered['current']['plant']['land']='12'
        with self.assertRaises(ValueError):
            build_plant_report(self.view,pack(altered),'en')
