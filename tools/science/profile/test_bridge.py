import json
import tempfile
from copy import deepcopy
from pathlib import Path, PureWindowsPath
import unittest
from bridge import capture,template,build_inputs,prepare,run,parse,encode,digest,checksums
from example import fixture


class ProfileBridge(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw,cls.review_raw,cls.c=fixture();cls.review=parse(cls.review_raw)

    def test_exact_archive_and_numeric_mapping(self):
        c=capture(self.raw,self.c['archive']);self.assertEqual(c,self.c)
        spec=build_inputs(c,self.review)['network.json'];n=spec['network'];a,b=n['options']
        self.assertEqual((n['years'],n['days'],n['priceYear']),(25,365,2030));self.assertEqual((a['capacity'],b['capacity']),(380,240));self.assertEqual(n['landfillExitLimitTDay'],360);self.assertEqual(b['product'],.35)
        self.assertEqual((a['variable'],b['variable'],spec['prices']['storedEURt']),(0,10,23));self.assertEqual(n['capexLimit'],18500000);self.assertEqual(n['realDiscount'],.04)

    def test_missing_review_and_missing_cost_refused(self):
        with self.assertRaises(ValueError):build_inputs(self.c,template(self.c))
        r=deepcopy(self.review);r['sortProcessEURt']=None
        with self.assertRaises(ValueError):build_inputs(self.c,r)

    def test_stale_and_corrupt_archive_or_profile_refused(self):
        p=parse(self.raw);p['base']['revision']+=1
        with self.assertRaises(ValueError):capture(encode(p),self.c['archive'])
        with self.assertRaises(ValueError):capture(self.raw,self.c['archive']+b'x')
        with self.assertRaises(ValueError):capture(b'{"schemaVersion":1,"schemaVersion":1}')
        p=parse(self.raw);p['draft']['raw']['price']=''
        with self.assertRaises(ValueError):capture(encode(p))

    def test_declared_profile_not_relabelled_synthetic(self):
        p=parse(self.raw);p['draft']['kind']='declared'
        with self.assertRaisesRegex(ValueError,'synthetic'):capture(encode(p))

    def test_price_rebasing_and_cost_boundary(self):
        r=deepcopy(self.review);r['priceMultiplier']=2
        spec=build_inputs(self.c,r)['network.json'];n=spec['network'];self.assertEqual(n['capexLimit'],37000000);self.assertEqual(n['options'][1]['capex'],8600000);self.assertEqual(spec['prices']['productEURt'],156);self.assertEqual(n['options'][1]['variable'],10)
        r['priceMultiplier']=None
        with self.assertRaises(ValueError):build_inputs(self.c,r)
        r=deepcopy(self.review);r['prices']['storedEURt']=100
        with self.assertRaises(ValueError):build_inputs(self.c,r)

    def test_wrong_review_binding_refused(self):
        for key in ('archiveSha256','profileSha256'):
            r=deepcopy(self.review);r[key]='f'*64
            with self.assertRaises(ValueError):build_inputs(self.c,r)

    def test_prepare_preserves_bytes_and_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as td:
            out=Path(td)/'review';prepare(self.raw,out,self.c['archive']);self.assertEqual((out/'profile.oeprofile.json').read_bytes(),self.raw);self.assertEqual((out/'baseline.openenviro').read_bytes(),self.c['archive']);self.assertFalse(parse((out/'review-input.json').read_bytes())['acknowledged'])
            self.assertIn('Review before calculation',(out/'review-guide.html').read_text(encoding='utf8'))
            with self.assertRaises(ValueError):prepare(self.raw,out,self.c['archive'])

    def test_infeasibility_is_not_a_report_or_project_change(self):
        p=parse(self.raw);p['draft']['raw']['budget']='0';raw=encode(p);c=capture(raw);r=deepcopy(self.review);r.update(profileSha256=c['profileSha256'],archiveSha256=c['archiveSha256'])
        with tempfile.TemporaryDirectory() as td:
            out,b=run(raw,encode(r),Path(td)/'blocked',c['archive']);self.assertEqual(b['studyStatus'],'BLOCKED');self.assertFalse(b['projectWritten']);self.assertFalse((out/'study').exists());self.assertTrue((out/'blocked.json').is_file());self.assertEqual((out/'profile.oeprofile.json').read_bytes(),raw)


class CanonicalChecksumTests(unittest.TestCase):
    def test_archive_paths_use_literal_string_order(self):
        with tempfile.TemporaryDirectory() as td:
            folder=Path(td);(folder/'study').mkdir()
            values={'study-notes.txt':b'notes','study/SHA256SUMS':b'inner checksum','study/annual.csv':b'rows'}
            for name,raw in values.items():(folder/name).write_bytes(raw)
            (folder/'SHA256SUMS').write_bytes(b'old outer checksum')
            expected=''.join(digest(values[name])+'  '+name+'\n' for name in ('study-notes.txt','study/SHA256SUMS','study/annual.csv')).encode('ascii')
            self.assertEqual(checksums(folder),expected)

    def test_windows_path_order_cannot_change_bundle_manifest(self):
        # The Windows comparator case-folds Path objects even when the actual
        # ZIP member names must remain case-sensitive. Exercise that comparator
        # on either host using real file bytes, including a nested manifest.
        class WindowsOrderedPath(type(Path())):
            def __lt__(self,other):
                return PureWindowsPath(self.as_posix()) < PureWindowsPath(other.as_posix())
        with tempfile.TemporaryDirectory() as td:
            folder=WindowsOrderedPath(td);(folder/'study').mkdir();(folder/'study'/'inputs').mkdir()
            values={'profile.oeprofile.json':b'profile','study/SHA256SUMS':b'inner','study/annual.csv':b'rows','study/inputs/brief.json':b'brief','study/review.html':b'html'}
            for name,raw in values.items():(folder/name).write_bytes(raw)
            self.assertTrue(all(isinstance(p,WindowsOrderedPath) for p in folder.rglob('*')))
            native_order=[p.relative_to(folder).as_posix() for p in sorted(folder.rglob('*')) if p.is_file()]
            self.assertNotEqual(native_order,sorted(values))
            expected=''.join(digest(values[name])+'  '+name+'\n' for name in sorted(values)).encode('ascii')
            self.assertEqual(checksums(folder),expected)
            (folder/'study'/'SHA256SUMS').write_bytes(b'changed inner')
            self.assertNotEqual(checksums(folder),expected)
