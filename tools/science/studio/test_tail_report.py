"""The printed case, independent tables and private recovery file stay together."""
import base64
from copy import deepcopy
from io import BytesIO
import json
import unittest
from zipfile import ZipFile

from workspace import digest
from city_desk import CityDesk, pack, snapshot
from tail_report import CITY, FILES, indicators, verify_report, build_report


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.desk = CityDesk()
        self.view = self.approve(dict(op='tail-example'))
        self.key = dict(id=self.view['doc']['id'], revision=self.view['doc']['revision'])

    def approve(self, action):
        preview = self.desk.request(action, None)
        return self.desk.commit(dict(op='commit', ticket=preview['ticket'], confirm=True))['view']

    def download(self, op, **more):
        r = self.desk.request(dict(op=op, **self.key, **more), None)
        raw = base64.b64decode(r['data'], validate=True)
        self.assertEqual(r['sha256'], digest(raw))
        return raw

    def test_private_archive_rebuilds_in_three_languages(self):
        card = self.download('save-copy')
        tables = {op: self.download(op) for op in FILES}
        for lang, title in [('en', 'Residuals and site capacity'), ('tr', 'Kalıntılar ve saha kapasitesi'),
                            ('de', 'Reststoffe und Standortkapazität')]:
            raw = self.download('tail-report', lang=lang)
            self.assertEqual(verify_report(raw, card, tables, lang)['status'], 'PASS')
            with ZipFile(BytesIO(raw)) as z:
                self.assertEqual(z.namelist(), [CITY, *FILES.values(), 'report.html', 'manifest.json'])
                self.assertEqual(z.read(CITY), card)
                for op, name in FILES.items():
                    self.assertEqual(z.read(name), tables[op])
                text = z.read('report.html').decode()
                self.assertIn(title, text)
                self.assertIn(digest(card), text)
                self.assertIn('1027175', text)
                self.assertIn('5940', text)
                m = json.loads(z.read('manifest.json'))
                self.assertEqual(m['lang'], lang)
                self.assertEqual(m['scientificAcceptance'], 'NOT_ASSERTED')
                self.assertEqual(m['sha256'], {name: digest(z.read(name)) for name in z.namelist()[:-1]})
        self.assertEqual(self.download('save-copy'), card)

    def test_calendar_peaks_and_reserve(self):
        _, _, limits = indicators(snapshot(self.view))
        self.assertEqual(limits, dict(receiver=20, water=9, volume=703010, reserve=2045, full=2046))
        # First-year collection is below later steady accumulation.
        v = snapshot(self.view)
        v['tail'] = dict(v['tail'], end='2030', start='2020', spill='unresolved', water=None)
        _, _, closed = indicators(v)
        self.assertEqual(closed['receiver'], 0)
        self.assertIsNone(closed['volume'])
        self.assertIsNone(closed['water'])

    def test_exact_whole_volume_does_not_gain_a_cubic_metre(self):
        v = snapshot(self.view)
        v['tail'] = dict(v['tail'], density='0.7', space='803440')
        _, _, limits = indicators(v)
        self.assertEqual(limits['volume'], 803440)
        self.assertIsNone(limits['reserve'])
        v['tail']['density'] = '0.699999'
        self.assertEqual(indicators(v)[2]['volume'], 803442)

    def test_refused_mass_excluded_and_untrusted_labels_escaped(self):
        t = dict(self.view['tail'], minCN='16', water=None, source='<b>Sample</b>', receiver='A & B')
        self.view = self.approve(dict(op='tail', next=t, **self.key))
        self.key['revision'] += 1
        self.assertEqual(indicators(snapshot(self.view))[2]['receiver'], 0)
        raw = self.download('tail-report', lang='en')
        with ZipFile(BytesIO(raw)) as z:
            self.assertNotIn(FILES['tail-water'], z.namelist())
            text = z.read('report.html').decode()
            for value in ('No water inputs.', '&lt;b&gt;Sample&lt;/b&gt;', 'A &amp; B', "default-src 'none'"):
                self.assertIn(value, text)
            self.assertNotIn('<b>Sample</b>', text)
            self.assertNotIn('<script', text)
        tables = {op: self.download(op) for op in FILES if op != 'tail-water'}
        verify_report(raw, self.download('save-copy'), tables, 'en')

    def test_stale_or_tampered_study_never_packs(self):
        card = pack(self.desk.books[self.key['id']])
        for key in ['total', 'accepted']:
            study = deepcopy(self.view)
            study['tailStudy']['years'][0][key] += 1
            with self.assertRaises(ValueError):
                build_report(study, card, 'tr')
        self.view['tail']['fee'] = '100'
        with self.assertRaises(ValueError):
            build_report(self.view, card, 'en')

    def test_archive_corruption_and_language_mismatch(self):
        card = self.download('save-copy')
        tables = {op: self.download(op) for op in FILES}
        raw = self.download('tail-report', lang='tr')
        for altered, lang in [(raw+b'x', 'tr'), (raw[:-1], 'tr'), (raw, 'de')]:
            with self.assertRaises(ValueError):
                verify_report(altered, card, tables, lang)
        del tables['tail-water']
        with self.assertRaises(ValueError):
            verify_report(raw, card, tables, 'tr')
        for lang in ['xx', None, True]:
            with self.assertRaises(ValueError):
                self.download('tail-report', lang=lang)

    def test_approval_required_and_old_ticket_blocked(self):
        preview = self.desk.request(dict(op='tail', next=dict(self.view['tail'], capacity='10'), **self.key), None)
        self.assertEqual(self.download('tail-report', lang='en'), self.download('tail-report', lang='en'))
        with self.assertRaises(ValueError):
            self.desk.request(dict(op='tail-report', lang='en', id=self.key['id'], revision=2), None)
        self.desk.commit(dict(op='commit', ticket=preview['ticket'], confirm=True))
        with self.assertRaises(ValueError):
            self.download('tail-report', lang='en')
