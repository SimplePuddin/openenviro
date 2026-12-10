"""Offline tests: never publish receipts or contact a live site."""
import base64, copy, hashlib, json, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import unquote,urlsplit
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'sdk'))
import remote_gate as r


def wire(m,compact=True):
    obj=[m['version'],[[e['path'],base64.b64encode(bytes.fromhex(e['sha256'])).decode(),e['size']] for e in m['entries']]] if compact else m
    return ('const SHELL = '+json.dumps(obj,separators=(',',':'))+';\n').encode()


class GateTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.dist=Path(self.temp.name)
        self.entries=[]
        for name in sorted(r.REQUIRED):
            p=self.dist/name;p.parent.mkdir(parents=True,exist_ok=True);b=name.encode();p.write_bytes(b)
            self.entries.append({'path':name,'size':len(b),'sha256':hashlib.sha256(b).hexdigest()})
        self.manifest={'version':'a'*32,'entries':self.entries}
        self.metadata()
    def tearDown(self):self.temp.cleanup()
    def metadata(self,compact=True):
        (self.dist/'openenviro-shell.json').write_bytes(json.dumps(self.manifest).encode())
        (self.dist/'sw.js').write_bytes(wire(self.manifest,compact))
    def transport(self,url,limit):
        name=unquote(urlsplit(url).path.removeprefix('/openenviro/'))
        self.assertNotIn('..',name);raw=(self.dist/name).read_bytes();self.assertLessEqual(len(raw),limit);return raw
    def gate(self,transport=None,attempts=1):
        with patch.object(r,'fetch',side_effect=transport or self.transport),patch.object(r.time,'sleep'):
            return r.check_pages(self.dist,'a'*64,attempts)
    def test_compact_full_sha256(self):
        self.assertEqual(r.worker_manifest(wire(self.manifest)),self.manifest)
        self.assertEqual(self.gate()['status'],'PASS')
        self.assertEqual(self.gate()['files_compared'],len(self.entries)+2)
    def test_legacy_worker(self):
        self.metadata(False);self.assertEqual(self.gate()['status'],'PASS')
    def test_worker_truncated_digest(self):
        bad=wire(self.manifest).replace(base64.b64encode(bytes.fromhex(self.entries[0]['sha256'])),b'AAAA=')
        with self.assertRaises(ValueError):r.worker_manifest(bad)
    def test_worker_noncanonical_base64(self):
        raw=base64.b64encode(bytes.fromhex(self.entries[0]['sha256']));alph=b'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
        bad=raw[:-2]+bytes([alph[alph.index(raw[-2])+1]])+b'='
        with self.assertRaises(ValueError):r.worker_manifest(wire(self.manifest).replace(raw,bad))
    def test_malformed_worker_terminator(self):
        with self.assertRaises(ValueError):r.worker_manifest(wire(self.manifest).replace(b';',b' '))
    def test_unsafe_path(self):
        bad=copy.deepcopy(self.manifest);bad['entries'][0]['path']='../a'
        with self.assertRaises(ValueError):r.validate_manifest(bad)
    def test_duplicate_entry(self):
        bad=copy.deepcopy(self.manifest);bad['entries'].insert(0,bad['entries'][0])
        with self.assertRaises(ValueError):r.validate_manifest(bad)
    def test_duplicate_json_key(self):
        with self.assertRaises(ValueError):r.strict_json(b'{"a":0,"a":1}')
    def test_extra_local_file(self):
        (self.dist/'extra').write_bytes(b'x')
        with patch.object(r,'fetch') as fetch:
            self.assertEqual(r.check_pages(self.dist,'a'*64,1)['status'],'LOCAL_INVALID');fetch.assert_not_called()
    def test_same_size_local_corruption(self):
        p=self.dist/'index.html';p.write_bytes(b'x'+p.read_bytes()[1:]);self.assertEqual(self.gate()['status'],'LOCAL_INVALID')
    def test_same_size_remote_corruption(self):
        def trans(url,limit):
            b=self.transport(url,limit);return b'x'+b[1:] if '/index.html?' in url else b
        self.assertEqual(self.gate(trans),{'status':'ASSET_MISMATCH','asset':'index.html'})
    def test_stale_manifest(self):
        def trans(url,limit):
            b=self.transport(url,limit);return b.replace(b'a'*32,b'b'*32) if '/openenviro-shell.json?' in url else b
        self.assertEqual(self.gate(trans)['status'],'ASSET_MISMATCH')
    def test_worker_bytes_differ(self):
        def trans(url,limit):
            b=self.transport(url,limit);return b.replace(b';',b' ',1) if '/sw.js?' in url else b
        self.assertEqual(self.gate(trans)['asset'],'sw.js')
    def test_metadata_changes_mid_transfer(self):
        count=0
        def trans(url,limit):
            nonlocal count
            b=self.transport(url,limit)
            if '/openenviro-shell.json?' in url:
                count+=1
                if count==2:b=b.replace(b'a'*32,b'b'*32)
            return b
        self.assertEqual(self.gate(trans)['status'],'ASSET_MISMATCH')
    def test_retry_after_transient(self):
        calls=0
        def trans(url,limit):
            nonlocal calls
            calls+=1
            if calls==1:raise OSError('temporary')
            return self.transport(url,limit)
        self.assertEqual(self.gate(trans,2)['status'],'PASS')
    def test_unavailable_never_pass(self):
        def trans(url,limit):raise OSError('offline')
        self.assertEqual(self.gate(trans)['status'],'UNAVAILABLE')
    def test_invalid_commit(self):
        with patch.object(r,'fetch') as fetch,self.assertRaises(ValueError):r.check_pages(self.dist,'abcd',1)
        fetch.assert_not_called()


    def test_early_local_validation_checks_all_hash_bits(self):
        manifest, files = r.inspect_dist(self.dist)
        self.assertEqual(manifest,self.manifest)
        self.assertEqual(set(files),set(r.REQUIRED)|r.META)
        self.assertEqual(files['sw.js']['sha256'],hashlib.sha256((self.dist/'sw.js').read_bytes()).hexdigest())
    def test_duplicate_or_case_colliding_paths(self):
        bad=copy.deepcopy(self.manifest)
        bad['entries'].append({'path':'INDEX.HTML','sha256':'a'*64,'size':0})
        bad['entries'].sort(key=lambda x:x['path'])
        with self.assertRaises(ValueError):r.validate_manifest(bad)
    def test_missing_manifest_and_worker(self):
        for name in ('sw.js','openenviro-shell.json'):
            p=self.dist/name;old=p.read_bytes();p.unlink()
            self.assertEqual(self.gate()['status'],'LOCAL_INVALID')
            p.write_bytes(old)
    def test_oversized_remote_asset_never_passes(self):
        def trans(url,limit):
            raw=self.transport(url,limit)
            return raw+b'x' if '/index.html?' in url else raw
        self.assertEqual(self.gate(trans)['status'],'ASSET_MISMATCH')
    def test_fetch_rejects_redirect_to_other_origin(self):
        from unittest.mock import MagicMock
        response=MagicMock();response.__enter__.return_value=response
        response.geturl.return_value='https://other.example/openenviro/index.html'
        with patch.object(r,'urlopen',return_value=response),self.assertRaises(ValueError):
            r.fetch(r.PAGES+'index.html',10)
        response.read.assert_not_called()
