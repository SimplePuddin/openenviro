import base64, hashlib, io, json, os, subprocess, tarfile, tempfile, unittest, warnings, zipfile
from pathlib import Path
import capsule

class CapsuleTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name); self.cache=self.root/'original'; self.cache.mkdir()
        self.lock=self.root/'package-lock.json'; self.z=self.root/'capsule.zip'
        self.tar=self.root/'sample.tgz'
        with tarfile.open(self.tar,'w:gz') as t:
            for n,s in {'package/package.json':'{"name":"oe-probe","version":"1.0.0","main":"index.js","license":"MIT"}','package/index.js':'module.exports=42;\n'}.items():
                b=s.encode(); i=tarfile.TarInfo(n);i.size=len(b);i.mode=0o644;t.addfile(i,io.BytesIO(b))
        self.b=self.tar.read_bytes(); self.h=hashlib.sha512(self.b).hexdigest()
        self.lock_obj={'name':'probe-app','version':'1.0.0','lockfileVersion':3,'requires':True,'packages':{'':{'name':'probe-app','version':'1.0.0','dependencies':{'oe-probe':'1.0.0'}},'node_modules/oe-probe':{'version':'1.0.0','resolved':'https://registry.npmjs.org/oe-probe/-/oe-probe-1.0.0.tgz','integrity':'sha512-'+base64.b64encode(bytes.fromhex(self.h)).decode(),'license':'MIT'}}}
        self.write_lock()
        self.content=capsule.content_path(self.cache,self.h);self.content.parent.mkdir(parents=True);self.content.write_bytes(self.b)
    def write_lock(self):self.lock.write_text(json.dumps(self.lock_obj))
    def export(self):return capsule.export(self.lock,self.cache,self.z)
    def rewrite_zip(self, transform):
        with zipfile.ZipFile(self.z) as z: records=[(i.filename,z.read(i)) for i in z.infolist()]
        with zipfile.ZipFile(self.z,'w') as z:
            with warnings.catch_warnings():
                warnings.simplefilter('ignore',UserWarning)
                for n,b in transform(records):z.writestr(n,b)
    def test_inventory(self):self.assertEqual(capsule.lock_contract(self.lock)['hashes'],[self.h])
    def test_reject_private_registry(self):
        self.lock_obj['packages']['node_modules/oe-probe']['resolved']='https://user:password@example.invalid/probe.tgz';self.write_lock()
        with self.assertRaisesRegex(ValueError,'registry'):capsule.lock_contract(self.lock)
    def test_reject_bad_integrity(self):
        self.lock_obj['packages']['node_modules/oe-probe']['integrity']='sha512-eA==';self.write_lock()
        with self.assertRaisesRegex(ValueError,'length'):capsule.lock_contract(self.lock)
    def test_missing_cache(self):
        self.content.unlink()
        with self.assertRaisesRegex(ValueError,'no matching'):self.export()
        self.assertFalse(self.z.exists())
    def test_corrupt_cache(self):
        self.content.write_bytes(b'corrupt')
        with self.assertRaisesRegex(ValueError,'integrity'):self.export()
    def test_manifest_roundtrip_and_no_cache_metadata(self):
        (self.cache/'private.npmrc').write_text('not exported')
        r=self.export(); self.assertEqual(r,capsule.validate(self.lock,self.z));self.assertEqual(r['missing'],[])
        with zipfile.ZipFile(self.z) as z:self.assertEqual(set(z.namelist()),{'manifest.json',f'tarballs/{self.h}.tgz'})
    def test_overwrite_rejected(self):
        self.export(); before=self.z.read_bytes()
        with self.assertRaisesRegex(ValueError,'overwrite'):self.export()
        self.assertEqual(self.z.read_bytes(),before)
    def test_changed_lock_rejected(self):
        self.export();self.lock.write_text(self.lock.read_text()+'\n')
        with self.assertRaisesRegex(ValueError,'different lockfile'):capsule.validate(self.lock,self.z)
    def test_archive_traversal_rejected(self):
        self.export();self.rewrite_zip(lambda r:r+[('../unexpected',b'bad')])
        with self.assertRaisesRegex(ValueError,'unexpected archive'):capsule.validate(self.lock,self.z)
    def test_duplicate_entry_rejected(self):
        self.export();self.rewrite_zip(lambda r:r+[r[-1]])
        with self.assertRaisesRegex(ValueError,'duplicate'):capsule.validate(self.lock,self.z)
    def test_bad_tarball_rejected(self):
        self.export();self.rewrite_zip(lambda r:[(n,(b'x'+b[1:]) if n.endswith('.tgz') else b) for n,b in r])
        with self.assertRaisesRegex(ValueError,'SHA-512'):capsule.validate(self.lock,self.z)
    def test_partial_capsule_reports_missing(self):
        p=dict(self.lock_obj['packages']['node_modules/oe-probe']);p['integrity']='sha512-'+base64.b64encode(bytes(64)).decode();self.lock_obj['packages']['node_modules/other']=p;self.write_lock()
        r=self.export();self.assertEqual(len(r['missing']),1);self.assertEqual(r['acceptance'],'OFFLINE_INSTALL_NOT_PROVEN')
        capsule.validate(self.lock,self.z)
    def test_real_seed_install_execute_and_negative(self):
        self.export();target=self.root/'new-cache';result=capsule.seed(self.lock,self.z,target);self.assertEqual(result['seeded'],1)
        exported=self.root/'from-real-npm-cache.zip';capsule.export(self.lock,target,exported)
        self.assertEqual(capsule.validate(self.lock,exported)['included'],capsule.validate(self.lock,self.z)['included'])
        app=self.root/'app';app.mkdir();(app/'package-lock.json').write_bytes(self.lock.read_bytes());(app/'package.json').write_text(json.dumps(self.lock_obj['packages']['']))
        cfg=self.root/'user.npmrc';cfg.touch();gcfg=self.root/'global.npmrc';gcfg.touch()
        env={'PATH':os.environ['PATH'],'HOME':str(self.root),'LANG':'C.UTF-8','npm_config_userconfig':str(cfg),'npm_config_globalconfig':str(gcfg),'npm_config_cache':str(target),'npm_config_offline':'true','npm_config_audit':'false','npm_config_fund':'false','npm_config_fetch_retries':'0'}
        r=subprocess.run(['npm','ci','--offline','--ignore-scripts','--no-audit','--no-fund'],cwd=app,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=30)
        self.assertEqual(r.returncode,0,r.stdout.decode(errors='replace'))
        r=subprocess.run(['node','-e','if(require("oe-probe")!==42)process.exit(1)'],cwd=app,env=env,timeout=15);self.assertEqual(r.returncode,0)
        with self.assertRaisesRegex(ValueError,'fresh cache'):capsule.seed(self.lock,self.z,target)
        # Lock tampering is rejected before the seeder starts a child process.
        self.lock.write_text(self.lock.read_text()+'\n')
        with self.assertRaisesRegex(ValueError,'different lockfile'):capsule.seed(self.lock,self.z,self.root/'bad-cache')
        self.assertFalse((self.root/'bad-cache').exists())

if __name__=='__main__':unittest.main(verbosity=2)
