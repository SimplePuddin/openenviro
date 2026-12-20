"""Exercise the same approval path as the local Studio, including lookalike copies."""
from base64 import b64encode
from pathlib import Path
import json
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[2]
STUDIO = ROOT / 'tools/science/studio'


class ReportAssistantTests(unittest.TestCase):
    def test_study_and_language_contracts(self):
        with TemporaryDirectory() as temp:
            proof = Path(temp) / 'proof.json'
            for args in (['report_intent_checks.py'], ['assistant_audit.py', '--out', str(proof)]):
                subprocess.run([sys.executable, '-B', STUDIO/args[0], *args[1:]], check=True,
                               cwd=ROOT, timeout=240, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            r = json.loads(proof.read_bytes())
        self.assertEqual(r['status'], 'PASS')
        self.assertEqual(r['scope'], 'REPORT_ASSISTANT')
        self.assertEqual(r['checks'], 'X01 X02 X05 X06 X07 X09 X10 X11 X12 X13 X14 X15 X17'.split())
        self.assertEqual(r['externalAcceptance'], 'NOT_ASSERTED')

    def test_recheck_binds_consent_to_copy_request_and_both_studies(self):
        saved = sys.path[:]
        self.addCleanup(setattr, sys, 'path', saved)
        sys.path[:0] = [str(STUDIO), str(STUDIO.parent/'profile'), str(STUDIO.parent/'study')]
        from city_desk import CityDesk, pack
        from investment_audit import PRESET
        from report_review import explain, review
        desk = CityDesk()

        def approve(request):
            ticket = desk.request(request, None)['ticket']
            doc = desk.commit(dict(op='commit', ticket=ticket, confirm=True))['view']['doc']
            site = desk.request(dict(op='split-context', id=doc['id'], revision=doc['revision']), None)
            return {k: site[k] for k in ('id', 'revision', 'basis', 'recovery')}

        project = approve(dict(op='plant-example'))
        original = pack(desk.current(project['id'], project['revision']))
        copy = approve(dict(op='restore-copy', data=b64encode(original).decode('ascii')))
        self.assertNotEqual(project['id'], copy['id'])
        self.assertEqual(project['basis'], copy['basis'])
        q = dict(**project, focus=25, year=2031, lang='tr', settings=PRESET.copy(),
                 question='Elektrik satış fiyatı %80,1 düşerse?')
        proposal = explain(desk, q)
        twin = explain(desk, dict(q, **copy))
        self.assertEqual(twin['signature'], proposal['signature'])
        self.assertNotEqual(twin['binding'], proposal['binding'])
        data = dict(query=q, signature=proposal['signature'], proposed=proposal['preview']['signature'],
                    binding=proposal['binding'], confirm=True)
        for edit in (dict(confirm=False), dict(confirm=1), dict(binding=twin['binding']), dict(price=0),
                     dict(signature='0'*64), dict(proposed='0'*64)):
            with self.assertRaises(ValueError):
                review(desk, dict(data, **edit))
        for edit in (copy, dict(year=2032), dict(lang='de'), dict(revision=2), dict(focus=0),
                     dict(settings=dict(PRESET, power='21')), dict(question='Satış fiyatı %90 düşsün')):
            with self.assertRaises(ValueError):
                review(desk, dict(data, query=dict(q, **edit)))
        result = review(desk, data)
        self.assertEqual(result['settings'], dict(PRESET, stress='80.1'))
        self.assertEqual(result['winners']['regret'], 0)
        self.assertFalse(result['projectWritten'])
        self.assertEqual(pack(desk.current(project['id'], project['revision'])), original)
        self.assertFalse(desk.pending)
