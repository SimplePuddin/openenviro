import base64
import hashlib
import json
from pathlib import Path, PurePosixPath, PureWindowsPath
import random
import tempfile
import unittest

from product_preflight import ROOT, fingerprint, measure, parse_index, report_file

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
        template=(ROOT/'apps/web/build/openenviro-sw.txt').read_bytes().decode('utf-8').replace('\r\n','\n')
        manifest={'version':digest((compact(entries)+'\n'+template).encode())[:32],'entries':entries}
        (self.dist/'openenviro-shell.json').write_bytes(compact(manifest).encode())
        (self.dist/'sw.js').write_bytes(template.replace('/*__OE_SHELL__*/null',compact([manifest['version'],[[e['path'],base64.b64encode(bytes.fromhex(e['sha256'])).decode('ascii'),e['size']] for e in entries]])).encode())

    def test_worker_template_eol_and_exact_output(self):
        from unittest.mock import patch
        from product_preflight import check_shell
        source=ROOT/'apps/web/build/openenviro-sw.txt'
        lf=source.read_bytes().replace(b'\r\n',b'\n')
        self.assertIn(b'\n',lf)
        template=self.base/source.relative_to(ROOT)
        template.parent.mkdir(parents=True)
        outputs=[]
        for data in (lf,lf.replace(b'\n',b'\r\n')):
            template.write_bytes(data)
            with patch(__name__+'.ROOT',self.base):
                self.write()
            check_shell(self.dist,template)
            outputs.append(tuple((self.dist/name).read_bytes() for name in ('openenviro-shell.json','sw.js')))
        self.assertEqual(outputs[0],outputs[1])
        (self.dist/'sw.js').write_bytes(outputs[0][1].replace(b'\n',b'\r\n'))
        with self.assertRaisesRegex(ValueError,'Worker contents differ from manifest'):
            check_shell(self.dist,template)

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


class FingerprintOrderingTests(unittest.TestCase):
    # pathlib's Windows ordering folds case. Simulate both path flavors, but
    # require one byte identity for the exact case-sensitive relative names.
    def test_cross_platform_ordering(self):
        files = [('assets/Z9.js', b'z'), ('assets/_a.js', b'_'),
                 ('assets/a0.js', b'a'), ('assets/nested/z.js', b'n'),
                 ('assets/nested.js', b's'), ('index.html', b'i')]
        expected = digest(b''.join((name + '\0' + digest(data) + '\n').encode('utf-8') for name, data in files))

        class File:
            def __init__(self, path, data): self.path, self.data = path, data
            def __lt__(self, other): return self.path < other.path
            def relative_to(self, dist): return self.path
            def is_file(self): return True
            def read_bytes(self): return self.data

        class Dist:
            def __init__(self, rows, flavor): self.rows = [File(flavor(name), data) for name, data in reversed(rows)]
            def rglob(self, pattern): return iter(self.rows)

        self.assertNotEqual(sorted(name for name, _ in files), sorted((name for name, _ in files), key=PureWindowsPath))
        for flavor in (PurePosixPath, PureWindowsPath):
            with self.subTest(flavor=flavor):
                self.assertEqual(fingerprint(Dist(files, flavor)), expected)
                self.assertNotEqual(fingerprint(Dist(files[:-1], flavor)), expected)
                self.assertNotEqual(fingerprint(Dist(files + [('extra.txt', b'')], flavor)), expected)
                self.assertNotEqual(fingerprint(Dist([('assets/z9.js', b'z'), *files[1:]], flavor)), expected)
                self.assertNotEqual(fingerprint(Dist([('assets/Z9.js', b'changed'), *files[1:]], flavor)), expected)

    def test_real_tree_with_mixed_case(self):
        with tempfile.TemporaryDirectory() as directory:
            dist = Path(directory)
            files = [('assets/B.js', b'b'), ('assets/a.js', b'a'), ('index.html', b'i')]
            for name, data in reversed(files):
                path = dist / name; path.parent.mkdir(parents=True, exist_ok=True); path.write_bytes(data)
            expected = digest(b''.join((name + '\0' + digest(data) + '\n').encode('utf-8') for name, data in files))
            self.assertEqual(fingerprint(dist), expected)


if __name__=='__main__': unittest.main()
