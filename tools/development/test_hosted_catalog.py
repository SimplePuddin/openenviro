"""Deterministic staging and live verification fault tests; no external requests."""
import copy
import base64
import zlib
from html.parser import HTMLParser
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'studios'))
import hosted_catalog as h
from test_remote_pages import wire

COMMIT = 'a' * 64


class Links(HTMLParser):
    def __init__(self):
        super().__init__(); self.links=[]; self.tags=[]
    def handle_starttag(self, tag, pairs):
        self.tags.append(tag)
        if tag == 'a': self.links.append(dict(pairs))


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name); self.root = self.base/'repo'; self.dist=self.root/'dist'
        self.dist.mkdir(parents=True)
        template = self.root/'tools/studios/catalog.html'; template.parent.mkdir(parents=True)
        template.write_bytes((h.ROOT/'tools/studios/catalog.html').read_bytes())
        entries=[]
        for name in sorted(h.remote_gate.REQUIRED):
            p=self.dist/name; p.parent.mkdir(parents=True,exist_ok=True); raw=name.encode(); p.write_bytes(raw)
            entries.append({'path':name,'size':len(raw),'sha256':h.sha(raw)})
        self.shell={'version':'a'*32,'entries':entries}
        self.write_shell()
        self.studio=self.base/'studio.html'; self.studio.write_bytes(b'fixture HTML')
        a=patch.object(h,'STUDIO_SHA',h.sha(self.studio.read_bytes())); b=patch.object(h,'STUDIO_BYTES',self.studio.stat().st_size)
        a.start(); b.start(); self.addCleanup(a.stop); self.addCleanup(b.stop)
        self.material=self.base/'material.html'; self.material.write_bytes(b'material fixture HTML')
        a=patch.object(h,'MATERIAL_SHA',h.sha(self.material.read_bytes())); b=patch.object(h,'MATERIAL_BYTES',self.material.stat().st_size)
        a.start(); b.start(); self.addCleanup(a.stop); self.addCleanup(b.stop)
        self.residue=self.base/'residue.html'; self.residue.write_bytes(b'residue fixture HTML')
        a=patch.object(h,'RESIDUE_SHA',h.sha(self.residue.read_bytes())); b=patch.object(h,'RESIDUE_BYTES',self.residue.stat().st_size)
        a.start(); b.start(); self.addCleanup(a.stop); self.addCleanup(b.stop)
        page=template.with_name('projects.html')
        page.write_bytes((h.ROOT/'tools/studios/projects.html').read_bytes())
        launcher=template.with_name('owned-project-hosted.html')
        launcher.write_bytes((h.ROOT/'tools/studios/owned-project-hosted.html').read_bytes())
        modules=[[f'oe/Fixture{i:02d}', 'export const x = '+str(i)+'; // \u011f'] for i in range(70)]
        raw=json.dumps(['<!doctype html>',modules,'<title>Fixture</title>'],ensure_ascii=False,separators=(',',':')).encode('utf-8')
        imports={key:'data:text/javascript;base64,'+base64.b64encode(value.encode()).decode('ascii') for key,value in modules}
        html=('<!doctype html><script type="importmap">'+json.dumps({'imports':imports},separators=(',',':'))+'</script><title>Fixture</title>').encode('utf-8')
        obj=zlib.compressobj(wbits=-15); compressed=obj.compress(raw)+obj.flush()
        pack=b'OEHOST1\n'+(1).to_bytes(4,'big')+len(raw).to_bytes(4,'big')+len(compressed).to_bytes(4,'big')+compressed
        self.own=self.base/'own.html';self.own.write_bytes(html)
        self.pack=self.base/'own.oehtml';self.pack.write_bytes(pack)
        for key,value in [('OWN_SHA',h.sha(html)),('OWN_BYTES',len(html)),('PACK_SHA',h.sha(pack)),('PACK_BYTES',len(pack))]:
            a=patch.object(h,key,value);a.start();self.addCleanup(a.stop)
        self.out=self.base/'staged'

    def write_shell(self):
        (self.dist/'openenviro-shell.json').write_bytes(h.canonical(self.shell))
        (self.dist/'sw.js').write_bytes(wire(self.shell))

    def stage(self):
        return h.stage(self.root,self.dist,self.studio,self.material,self.residue,self.own,self.pack,self.out,COMMIT)

    def transport(self,url,limit):
        p=urlsplit(url); self.assertEqual(p.netloc,'simplepuddin.github.io')
        raw=(self.out/p.path.removeprefix('/openenviro/')).read_bytes()
        self.assertLessEqual(len(raw),limit); return raw

    def test_exact_core_and_opt_in_inventory(self):
        before=h.remote_gate.inspect_dist(self.dist); report=self.stage()
        self.assertEqual(h.remote_gate.inspect_dist(self.dist),before)
        self.assertEqual(report['coreFiles'],len(before[1]))
        self.assertEqual(report['coreBytes'],sum(e['size'] for e in before[1].values()))
        self.assertEqual(set(report['annexFiles']),h.EXTRAS)
        self.assertFalse(report['automaticCache'])
        self.assertEqual(report['sourceCommit'],COMMIT)
        self.assertEqual((self.out/'studios/city-thermal.html').read_bytes(),self.studio.read_bytes())
        self.assertEqual((self.out/'studios/material-routing.html').read_bytes(),self.material.read_bytes())
        m=json.loads((self.out/'studios/manifest.json').read_bytes())
        self.assertEqual(m['sourceCommit'],COMMIT)
        self.assertEqual(m['projects'],{'path':'projects.html','automaticCache':False,
                          **h.ident((self.out/'studios/projects.html').read_bytes())})
        self.assertEqual(m['catalog']['sha256'],h.sha((self.out/'studios/index.html').read_bytes()))
        self.assertEqual(m['studios'][0]['sha256'],h.STUDIO_SHA)
        self.assertIs(m['studios'][0]['automaticCache'],False)
        self.assertEqual([s['id'] for s in m['studios']],['city-thermal','material-routing','residue-storage'])
        self.assertEqual(m['studios'][1]['sha256'],h.MATERIAL_SHA)
        self.assertEqual(m['studios'][1]['bytes'],h.MATERIAL_BYTES)
        self.assertIs(m['studios'][1]['automaticCache'],False)
        self.assertEqual((self.out/'studios/residue-storage.html').read_bytes(),self.residue.read_bytes())
        self.assertEqual(m['studios'][2]['sha256'],h.RESIDUE_SHA)
        self.assertEqual(m['studios'][2]['bytes'],h.RESIDUE_BYTES)
        self.assertIs(m['studios'][2]['automaticCache'],False)
        own=m['ownProject'];self.assertEqual(own['offlineHtml'],h.ident(self.own.read_bytes()));self.assertEqual(own['transport']['sha256'],h.PACK_SHA)
        self.assertEqual((self.out/'studios/own-project.oehtml').read_bytes(),self.pack.read_bytes())
        self.assertEqual(h.unpack_owned_project(self.pack.read_bytes()),self.own.read_bytes())
        self.assertFalse(own['automaticCache']);self.assertEqual(own['offlineUse'],'VERIFIED_RECONSTRUCTED_HTML_DOWNLOAD')
        parser=Links(); parser.feed((self.out/'studios/index.html').read_text(encoding='utf-8'))
        self.assertFalse(set(parser.tags)&{'script','form','iframe','img','link'})
        self.assertEqual(len([a for a in parser.links if a.get('download')=='OpenEnviro_City_Thermal_Studio.html' and a.get('href')=='city-thermal.html']),3)
        self.assertEqual(len([a for a in parser.links if a.get('href')=='city-thermal.html' and 'download' not in a]),3)
        self.assertEqual(len([a for a in parser.links if a.get('download')=='OpenEnviro_Material_Routing_Studio.html' and a.get('href')=='material-routing.html']),3)
        self.assertEqual(len([a for a in parser.links if a.get('href')=='material-routing.html' and 'download' not in a]),3)
        self.assertEqual(len([a for a in parser.links if a.get('download')=='OpenEnviro_Residue_Workspace.html' and a.get('href')=='residue-storage.html']),3)
        self.assertEqual(len([a for a in parser.links if a.get('href')=='residue-storage.html' and 'download' not in a]),3)
        self.assertEqual({a['href'] for a in parser.links},{'#en','#tr','#de','../','city-thermal.html','material-routing.html','residue-storage.html','own-project.html#en','own-project.html#tr','own-project.html#de','manifest.json','../license.txt','projects.html#en','projects.html#tr','projects.html#de'})
        with self.assertRaises(ValueError):h.remote_gate.inspect_dist(self.out) # not an offline shell

    def test_wrong_residue_same_size_fails_before_staging(self):
        raw=self.residue.read_bytes();self.residue.write_bytes(b'X'+raw[1:])
        with self.assertRaisesRegex(ValueError,'Residue workspace bytes'):self.stage()
        self.assertFalse(self.out.exists())

    def test_missing_residue_fails_before_staging(self):
        self.residue.unlink()
        with self.assertRaisesRegex(ValueError,'residue workspace source'):self.stage()
        self.assertFalse(self.out.exists())

    def test_residue_local_tamper_detected(self):
        report=self.stage();p=self.out/'studios/residue-storage.html';raw=p.read_bytes();p.write_bytes(b'X'+raw[1:])
        with self.assertRaises(ValueError):h.verify_live(self.out,report,COMMIT,1,fetch=lambda *_:self.fail('network contacted'))

    def test_stale_residue_live_detected(self):
        report=self.stage()
        def changed(url,limit):
            raw=self.transport(url,limit);return b'X'+raw[1:] if 'residue-storage.html?' in url else raw
        self.assertEqual(h.verify_live(self.out,report,COMMIT,1,fetch=changed),{'status':'ASSET_MISMATCH','asset':'studios/residue-storage.html'})

    def test_own_transport_wrong_same_size_rejected(self):
        raw=self.pack.read_bytes();self.pack.write_bytes(b'X'+raw[1:])
        with self.assertRaisesRegex(ValueError,'transport identity'):self.stage()
        self.assertFalse(self.out.exists())

    def test_own_original_wrong_same_size_rejected(self):
        raw=self.own.read_bytes();self.own.write_bytes(b'X'+raw[1:])
        with self.assertRaisesRegex(ValueError,'does not reproduce'):self.stage()
        self.assertFalse(self.out.exists())

    def test_rehashed_invalid_block_lengths_rejected(self):
        original=self.pack.read_bytes()
        for altered in (original[:12]+(240001).to_bytes(4,'big')+original[16:], original+b'X',original[:-1]):
            with patch.object(h,'PACK_SHA',h.sha(altered)),patch.object(h,'PACK_BYTES',len(altered)):
                with self.assertRaises((ValueError,zlib.error)):h.unpack_owned_project(altered)

    def test_missing_launcher_marker_rejected(self):
        p=self.root/'tools/studios/owned-project-hosted.html';p.write_bytes(p.read_bytes().replace(b'@@PACK_SHA@@',b'missing'))
        with self.assertRaisesRegex(ValueError,'marker inventory'):self.stage()
        self.assertFalse(self.out.exists())

    def test_stale_own_transport_live_detected(self):
        report=self.stage()
        def changed(url,limit):
            raw=self.transport(url,limit);return b'X'+raw[1:] if 'own-project.oehtml?' in url else raw
        self.assertEqual(h.verify_live(self.out,report,COMMIT,1,fetch=changed),{'status':'ASSET_MISMATCH','asset':'studios/own-project.oehtml'})

    def test_local_own_transport_tamper_detected(self):
        report=self.stage();p=self.out/'studios/own-project.oehtml';raw=p.read_bytes();p.write_bytes(b'X'+raw[1:])
        with self.assertRaises(ValueError):h.verify_live(self.out,report,COMMIT,1,fetch=lambda *_:self.fail('network contacted'))

    def test_missing_residue_catalog_marker(self):
        p=self.root/'tools/studios/catalog.html';p.write_bytes(p.read_bytes().replace(b'@@RESIDUE_SHA256@@',b'missing'))
        with self.assertRaises(ValueError):self.stage()
        self.assertFalse(self.out.exists())

    def test_wrong_studio_same_size_fails_before_staging(self):
        raw=self.studio.read_bytes();self.studio.write_bytes(b'X'+raw[1:])
        with self.assertRaises(ValueError):self.stage()
        self.assertFalse(self.out.exists())

    def test_wrong_material_same_size_fails_before_staging(self):
        raw=self.material.read_bytes();self.material.write_bytes(b'X'+raw[1:])
        with self.assertRaisesRegex(ValueError,'Material routing Studio bytes'):self.stage()
        self.assertFalse(self.out.exists())

    def test_missing_material_fails_before_staging(self):
        self.material.unlink()
        with self.assertRaisesRegex(ValueError,'material routing Studio source'):self.stage()
        self.assertFalse(self.out.exists())

    def test_bad_material_template_marker(self):
        p=self.root/'tools/studios/catalog.html';p.write_bytes(p.read_bytes().replace(b'@@MATERIAL_SHA256@@',b'missing'))
        with self.assertRaises(ValueError):self.stage()
        self.assertFalse(self.out.exists())

    def test_bad_template_marker(self):
        p=self.root/'tools/studios/catalog.html'; p.write_bytes(p.read_bytes().replace(b'@@SHA256@@',b'missing'))
        with self.assertRaises(ValueError):self.stage()
        self.assertFalse(self.out.exists())

    def test_invalid_core_fails_before_staging(self):
        (self.dist/'untracked.txt').write_bytes(b'secret')
        with self.assertRaises(ValueError):self.stage()
        self.assertFalse(self.out.exists())

    def test_casefold_collision_fails(self):
        name='Studios/index.html'; p=self.dist/name; p.parent.mkdir(); p.write_bytes(b'collision')
        self.shell['entries'].append({'path':name,'size':9,'sha256':h.sha(b'collision')}); self.shell['entries'].sort(key=lambda e:e['path']);self.write_shell()
        with self.assertRaisesRegex(ValueError,'collision'):self.stage()
        self.assertFalse(self.out.exists())

    def test_output_cannot_overwrite_or_contaminate_source(self):
        self.stage(); sentinel=self.out/'studios/index.html'; raw=sentinel.read_bytes()
        with self.assertRaises(ValueError):self.stage()
        self.assertEqual(sentinel.read_bytes(),raw)
        with self.assertRaises(ValueError):h.stage(self.root,self.dist,self.studio,self.material,self.residue,self.own,self.pack,self.root/'new',COMMIT)
        self.assertFalse((self.root/'new').exists())

    def test_stage_detects_extra_and_corrupted_core(self):
        self.stage(); files={n:(self.out/n).read_bytes() for n in h.EXTRAS}
        p=self.out/'index.html';raw=p.read_bytes();p.write_bytes(b'X'+raw[1:])
        with self.assertRaisesRegex(ValueError,'Core byte mismatch'):h.inspect_stage(self.dist,self.out,files)
        p.write_bytes(raw); (self.out/'private.txt').write_bytes(b'private')
        with self.assertRaisesRegex(ValueError,'inventory differs'):h.inspect_stage(self.dist,self.out,files)

    def test_live_exact_and_stale_bytes(self):
        report=self.stage();calls=[]
        def fetch(url,limit):calls.append(url);return self.transport(url,limit)
        live=h.verify_live(self.out,report,COMMIT,1,fetch=fetch)
        self.assertEqual(live['status'],'PASS');self.assertEqual(live['filesCompared'],8);self.assertEqual(live['materialStudioSha256'],h.MATERIAL_SHA)
        self.assertEqual(len(calls),9); self.assertTrue(any('projects.html?' in url for url in calls)); self.assertIn('manifest.json?',calls[0]); self.assertIn('manifest.json?',calls[-1])
        def changed_page(url,limit):
            raw=self.transport(url,limit)
            return b'X'+raw[1:] if 'projects.html?' in url else raw
        self.assertEqual(h.verify_live(self.out,report,COMMIT,1,fetch=changed_page),
                         {'status':'ASSET_MISMATCH','asset':'studios/projects.html'})
        def changed(url,limit):
            raw=self.transport(url,limit);return b'X'+raw[1:] if 'city-thermal.html?' in url else raw
        self.assertEqual(h.verify_live(self.out,report,COMMIT,1,fetch=changed),{'status':'ASSET_MISMATCH','asset':'studios/city-thermal.html'})

    def test_stale_material_live_detected(self):
        report=self.stage()
        def changed(url,limit):
            raw=self.transport(url,limit);return b'X'+raw[1:] if 'material-routing.html?' in url else raw
        self.assertEqual(h.verify_live(self.out,report,COMMIT,1,fetch=changed),{'status':'ASSET_MISMATCH','asset':'studios/material-routing.html'})

    def test_material_local_tamper_detected(self):
        report=self.stage();p=self.out/'studios/material-routing.html';raw=p.read_bytes();p.write_bytes(b'X'+raw[1:])
        with self.assertRaises(ValueError):h.verify_live(self.out,report,COMMIT,1,fetch=lambda *_:self.fail('network contacted'))

    def test_mixed_live_deploy_detected(self):
        report=self.stage(); calls=0
        def changed(url,limit):
            nonlocal calls
            raw=self.transport(url,limit)
            if 'manifest.json?' in url:
                calls+=1
                if calls==2:return b'X'+raw[1:]
            return raw
        self.assertEqual(h.verify_live(self.out,report,COMMIT,1,fetch=changed)['asset'],'studios/manifest.json')

    def test_invalid_local_and_unavailable_remote_fail_closed(self):
        report=self.stage(); bad=copy.deepcopy(report); bad['annexFiles']['../private.txt']=bad['annexFiles'].pop('studios/index.html')
        for invalid,commit in [(bad,COMMIT),(report,'b'*64)]:
            with self.assertRaises(ValueError):h.verify_live(self.out,invalid,commit,1,fetch=lambda *_:self.fail('network contacted'))
        def unavailable(*_):raise OSError('offline')
        self.assertEqual(h.verify_live(self.out,report,COMMIT,1,fetch=unavailable)['status'],'UNAVAILABLE')
        p=self.out/'studios/index.html';p.write_bytes(b'tampered')
        with self.assertRaises(ValueError):h.verify_live(self.out,report,COMMIT,1,fetch=lambda *_:self.fail('network contacted'))


if __name__=='__main__':unittest.main()
