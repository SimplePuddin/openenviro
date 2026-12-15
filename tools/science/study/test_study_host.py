import base64
import csv
import io
from copy import deepcopy
from hashlib import sha256
from pathlib import Path
import tempfile
import unittest
from bounds import HERE, ROOT, encode, sha
from study_host import evaluate, example_context, archive_context, input_files, projection
from report import export, verified, html


class ArchiveStudy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files=input_files(HERE)
        cls.result=evaluate(cls.files,example=True)
        cls.raw=base64.b64decode(cls.result['context']['archive'],validate=True)

    def test_annual_archive_and_oracle(self):
        r=self.result
        self.assertEqual(r['status'],'PREVIEW')
        self.assertIs(r['projectWritten'],False)
        self.assertEqual(r['source']['archiveSha256'],sha256(self.raw).hexdigest())
        self.assertEqual(len(r['years']),25)
        for i,y in enumerate(r['years']):
            self.assertEqual(y['year'],2030+i)
            self.assertAlmostEqual(y['annual'],91250*1.01**i,places=6)
        self.assertEqual(len(r['plans']),3)
        self.assertEqual(r['risk']['minimax']['build'],['bypass','remote'])
        for p in r['plans']:
            self.assertAlmostEqual(p['audit']['totalT'],91250*((1.01**25-1)/.01),places=6)
            self.assertAlmostEqual(p['physical']['hydrology']['totals']['balance_error_m3'],0,places=6)

    def test_current_archive_replay_and_unchanged_source(self):
        ctx=archive_context(self.raw)
        self.assertEqual(projection(ctx),self.result['years'])
        self.assertEqual(ctx['document'],self.result['context']['document'])
        self.assertEqual(ctx['run'],self.result['context']['run'])
        self.assertEqual(base64.b64decode(ctx['archive']),self.raw)
        replay=evaluate(self.files,archive=self.raw)
        self.assertEqual(replay['source'],self.result['source'])
        self.assertEqual([p['audit']['metrics'] for p in replay['plans']],[p['audit']['metrics'] for p in self.result['plans']])
        self.assertEqual(list(__import__('report').series(replay)),list(__import__('report').series(self.result)))
        # The accepted example has existing recycling and composting allocations.
        original=(ROOT/'data/projects/synthetic-medium.openenviro').read_bytes()
        allocated=archive_context(original)
        rows=projection(allocated)
        self.assertGreater(allocated['rows'][0]['annualRecycled'],0)
        self.assertGreater(rows[0]['annual'],allocated['rows'][0]['annualLandfill'])
        self.assertEqual((ROOT/'data/projects/synthetic-medium.openenviro').read_bytes(),original)

    def test_corrupt_wrong_scope_or_time_refused(self):
        for raw in (b'not a valid archive at all',self.raw[:50],self.raw+b'x'):
            with self.assertRaises(ValueError):archive_context(raw)
        bad=deepcopy(self.files);bad['network.json']['prices']['priceYear']=2031
        with self.assertRaises(ValueError):evaluate(bad,archive=self.raw)
        with self.assertRaises(ValueError):evaluate(self.files)
        with self.assertRaises(ValueError):evaluate(self.files,archive=self.raw,example=True)
        with self.assertRaises(ValueError):evaluate({k:v for k,v in self.files.items() if k!='site.json'},example=True)

    def test_infeasible_cannot_emit_plan(self):
        bad=deepcopy(self.files);bad['network.json']['network']['capexLimit']=0
        r=evaluate(bad,archive=self.raw)
        self.assertEqual(r['status'],'BLOCKED')
        self.assertNotIn('plans',r)
        self.assertIs(r['projectWritten'],False)

    def test_no_credential_or_unqualified_facility_inputs(self):
        bad=deepcopy(self.files);bad['site.json']['source']='password=example'
        with self.assertRaisesRegex(ValueError,'credential-like'):evaluate(bad,archive=self.raw)
        bad=deepcopy(self.files);bad['site.json']['kind']='measured'
        with self.assertRaisesRegex(ValueError,'synthetic'):evaluate(bad,archive=self.raw)

    def test_report_immutable_and_exact_archive(self):
        r=self.result
        bad=deepcopy(r);bad['plans'][0]['audit']['metrics']['npc']=0
        with self.assertRaises(ValueError):verified(bad,sha(r))
        with self.assertRaises(ValueError):verified(bad,sha(bad))
        bad=deepcopy(r);bad['files']['brief.json']['text']='<script>bad</script>'
        self.assertIn('&lt;script&gt;bad',html(bad));self.assertNotIn('<script>',html(bad))
        with tempfile.TemporaryDirectory() as tmp:
            out=Path(tmp)/'report';export(r,out,sha(r))
            self.assertEqual((out/'baseline.openenviro').read_bytes(),self.raw)
            rows=list(csv.DictReader(io.StringIO((out/'annual.csv').read_text(encoding='utf-8-sig'))))
            self.assertEqual(len(rows),75)
            for i,p in enumerate(r['plans'],1):
                sel=[x for x in rows if int(x['plan'])==i]
                self.assertAlmostEqual(sum(float(x['PV_cost_EUR']) for x in sel)+p['audit']['metrics']['capex'],p['audit']['metrics']['npc'],places=5)
            with self.assertRaises(FileExistsError):export(r,out,sha(r))
