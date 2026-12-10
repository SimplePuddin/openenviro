import base64
import hashlib
import json
from pathlib import Path
import random
import tempfile
import unittest

from product_preflight import ROOT, measure, parse_index, report_file

HTML='''<!doctype html><html lang="en"><head><title>OpenEnviro test</title>
<meta name="description" content="A reproducible scientific screening environment for education and research.">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta property="og:title" content="OpenEnviro"><meta property="og:description" content="Test">
<meta property="og:image" content="https://simplepuddin.github.io/openenviro/icons/icon-512.png">
<link rel="canonical" href="https://simplepuddin.github.io/openenviro/">
<link rel="manifest" href="/openenviro/manifest.webmanifest">
<link rel="stylesheet" href="/openenviro/assets/main.css">
<script type="module" src="/openenviro/assets/main.js"></script>
<link rel="modulepreload" href="/openenviro/assets/react-vendor-test.js">
</head><body><div id="root"></div><noscript>JavaScript required.</noscript></body></html>'''


def digest(data): return hashlib.sha256(data).hexdigest()


class ProductPreflightTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory(); self.addCleanup(temp.cleanup); self.base=Path(temp.name)
        self.dist=self.base/'dist'; self.dist.mkdir()
        self.files={'index.html':HTML.encode(),'manifest.webmanifest':b'{}','assets/main.css':b'body{}',
                    'assets/main.js':b'console.log("main");','assets/react-vendor-test.js':b'export const x=1;',
                    'icons/icon-192.png':b'icon','icons/icon-512.png':b'icon','templates/population.csv':b'year,population',
                    'templates/population.xlsx':b'fixture','license.txt':b'fixture'}
        self.write()

    def write(self):
        entries=[]
        for name,data in sorted(self.files.items()):
            p=self.dist/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
            entries.append({'path':name,'sha256':digest(data),'size':len(data)})
        compact=lambda x:json.dumps(x,separators=(',',':'),ensure_ascii=False)
        template=(ROOT/'apps/web/build/openenviro-sw.txt').read_bytes().decode('utf-8')
        manifest={'version':digest((compact(entries)+'\n'+template).encode())[:32],'entries':entries}
        (self.dist/'openenviro-shell.json').write_bytes(compact(manifest).encode())
        (self.dist/'sw.js').write_bytes(template.replace('/*__OE_SHELL__*/null',compact([manifest['version'],[[e['path'],base64.b64encode(bytes.fromhex(e['sha256'])).decode('ascii'),e['size']] for e in entries]])).encode())

    def test_index_contract(self):
        p=parse_index(HTML);self.assertEqual(p['roots'],1);self.assertTrue(p['noscript']);self.assertEqual(p['title'],'OpenEnviro test')
        self.assertEqual(p['scripts'],[{'type':'module','src':'/openenviro/assets/main.js'}]);self.assertEqual(len(p['links']),4)

    def test_duplicate_attribute(self):
        with self.assertRaisesRegex(ValueError,'Duplicate HTML attribute'):parse_index('<html lang="en" lang="tr">')

    def test_duplicate_meta(self):
        with self.assertRaisesRegex(ValueError,'Duplicate startup metadata'):parse_index(HTML.replace('</head>','<meta name="viewport" content="bad"></head>'))

    def test_good_measurement_and_report(self):
        r=measure(ROOT,self.dist)
        self.assertEqual(r['metrics']['initialRaw'],len(self.files['assets/main.js'])+len(self.files['assets/react-vendor-test.js']))
        self.assertEqual(r['metrics']['offlineBytes'],sum(p.stat().st_size for p in self.dist.rglob('*') if p.is_file()))
        self.assertEqual(r['warningKeys'],[])
        self.assertEqual(r['deploymentDecoder'],{'status':'PASS','files':len(self.files)+2,'liveAcceptance':'NOT_ASSERTED'})
        target=self.base/'receipt.json';result=report_file(ROOT,self.dist,target)
        self.assertEqual(result,json.loads(target.read_text(encoding='utf-8')));self.assertEqual(result['browserAcceptance'],'NOT_ASSERTED')
        with self.assertRaisesRegex(ValueError,'new report'):report_file(ROOT,self.dist,target)

    def test_deployment_decoder_rejection_is_blocking(self):
        from unittest.mock import patch
        with patch('product_preflight.inspect_dist',side_effect=ValueError('Deployment decoder rejects valid build')):
            with self.assertRaisesRegex(ValueError,'Deployment decoder rejects'):
                measure(ROOT,self.dist)
    def test_changed_asset_bytes(self):
        (self.dist/'assets/main.js').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError,'Shell hash or size mismatch'):measure(ROOT,self.dist)

    def test_extra_file(self):
        (self.dist/'extra').write_bytes(b'extra')
        with self.assertRaisesRegex(ValueError,'does not cover complete web build'):measure(ROOT,self.dist)

    def test_valid_hashes_cannot_hide_bad_metadata(self):
        self.files['index.html']=HTML.replace('width=device-width, initial-scale=1.0','width=device-width, initial-scale=1.0, maximum-scale=1').encode();self.write()
        with self.assertRaisesRegex(ValueError,'Product asset contract failed'):measure(ROOT,self.dist)

    def test_warning_without_relaxing_budget(self):
        self.files['assets/main.js']=b'const sample="'+base64.b64encode(random.Random(1).randbytes(248000))+b'";';self.write()
        r=measure(ROOT,self.dist);self.assertIn('initialGzip',r['warningKeys']);self.assertLessEqual(r['metrics']['initialGzip'],270000)

    def test_overbudget_reports_failure(self):
        self.files['assets/main.js']=b'const sample="'+base64.b64encode(random.Random(2).randbytes(280000))+b'";';self.write()
        target=self.base/'failure.json'
        with self.assertRaisesRegex(ValueError,'Product asset contract failed'):report_file(ROOT,self.dist,target)
        self.assertEqual(json.loads(target.read_text(encoding='utf-8'))['status'],'FAIL')


if __name__=='__main__': unittest.main()
