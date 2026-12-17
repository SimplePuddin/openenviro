"""Local workspace transactions against real Node core and Python replay."""
import base64
from copy import deepcopy
import json
import subprocess
import tempfile
import unittest
from workspace import Workspace, ROOT, digest
from example import fixture


def b64(raw):
    return base64.b64encode(raw).decode()


class CityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw, review, cls.fixture = fixture()
        cls.review = json.loads(review)

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.w = Workspace(tmp.name)
        self.d = self.w.desk

    def call(self, op, **data):
        return self.d.request(dict(op=op,**data), self.w)

    def apply(self, preview):
        v = self.call('commit',ticket=preview['ticket'],confirm=True)['view']
        self.key = {k:v['doc'][k] for k in ('id','revision')}
        return v

    def rural(self):
        s = self.call('seed',seed='rural')
        return self.apply(self.call('start',ticket=s['ticket'],fields=s['fields'],note=''))

    def change(self, v, **edits):
        return self.call('edit',**self.key,fields={**v['fields'],**edits},note='User inputs')

    def test_blank_zero_and_incomplete(self):
        b = self.call('seed',seed='blank')
        self.assertEqual(set(b['fields'].values()),{''})
        with self.assertRaises(ValueError):
            self.call('commit',ticket=b['ticket'],confirm=True)
        with self.assertRaises(ValueError):
            self.call('start',ticket=b['ticket'],fields=b['fields'],note='x')
        s=self.call('seed',seed='rural')
        v=self.call('start',ticket=b['ticket'],fields={**s['fields'],'basePopulation':'0'},note='Zero population')['view']
        self.assertEqual(v['row']['dailyGenerated'],0)
        self.assertEqual({x['source'] for x in v['doc']['parameters'].values()},{'user'})

    def test_seed_recovery_and_cancel(self):
        s=self.call('seed',seed='small')
        self.assertEqual(s,self.call('resume',ticket=s['ticket']))
        p=self.call('start',ticket=s['ticket'],fields=s['fields'],note='')
        self.call('cancel',ticket=p['ticket'])
        with self.assertRaises(ValueError):
            self.apply(p)
        self.assertFalse(self.d.books)

    def test_atomic_mass_and_provenance(self):
        v=self.rural()
        p=self.change(v,basePopulation='10000',baseWasteRate='1,25',recyclingFraction='20')
        self.assertEqual(self.call('read',**self.key)['view']['summary']['dailyGenerated'],3.25)
        u=self.apply(p)
        self.assertAlmostEqual(u['row']['dailyGenerated'],12.5)
        self.assertAlmostEqual(u['row']['annualLandfill'],12.5*.8*(1-.3*.94)*365)
        a=u['doc']['parameters']
        self.assertEqual(a['basePopulation']['source'],'user')
        self.assertEqual(a['daysInYear']['source'],'synthetic')
        self.assertEqual(a['recyclingFraction']['value'],.2)
        with self.assertRaises(ValueError):
            self.apply(p)

    def test_decimal_ambiguity_exponents_fraction_and_order(self):
        v=self.rural()
        for field,val in [('basePopulation','1.5'),('baseWasteRate','1,2.3'),('baseWasteRate','1e999'),
                          ('baseWasteRate','1e-999'),('baseWasteRate',''),('recyclingFraction','101'),
                          ('basePopulation','9007199254740992'),('designYear','2029')]:
            with self.subTest(field=field,val=val), self.assertRaises(ValueError):
                self.change(v,**{field:val})
        self.assertEqual(self.call('read',**self.key)['view'],v)

    def test_dependency_reuse(self):
        u=self.change(self.rural(),designYear='2044')['view']
        self.assertEqual(u['modelRun']['reused'],['annual-waste-v1'])
        self.assertEqual(u['row']['year'],2044)

    def test_conflicting_preview_and_fork_recovery(self):
        v=self.rural()
        key=self.key.copy()
        a,b=self.change(v,basePopulation='7000'),self.change(v,basePopulation='8000')
        self.apply(a)
        with self.assertRaisesRegex(ValueError,'conflict'):
            self.apply(b)
        self.assertEqual(v['doc'],self.call('recover',**key)['view']['doc'])
        fork=self.apply(self.call('branch',**key,fields=b['view']['fields'],note='test'))
        self.assertNotEqual(key['id'],fork['doc']['id'])
        self.assertEqual(fork['row']['population'],8000)
        self.assertEqual(self.d.books[key['id']]['current']['row']['population'],7000)

    def test_undo_redo_monotone_and_new_branch(self):
        v=self.rural()
        self.apply(self.change(v,basePopulation='9000'))
        a=self.call('undo',**self.key)
        self.assertEqual(a['view']['doc']['revision'],3)
        self.assertEqual(a['view']['row'],v['row'])
        key=dict(id=self.key['id'],revision=3)
        b=self.call('redo',**key)
        self.assertEqual(b['view']['doc']['revision'],4)
        self.assertEqual(b['view']['row']['population'],9000)
        self.call('undo',id=key['id'],revision=4)
        self.key['revision']=5
        self.apply(self.change(v,basePopulation='6200'))
        with self.assertRaises(ValueError):
            self.call('redo',**self.key)

    def test_corrupt_oversize_profile_and_archive(self):
        v=self.rural()
        raw=base64.b64decode(v['archive'])
        for data in [b64(raw[:-6]),b64(b'x'*1048577),b64(b'{"a":1,"a":1}'),b64(b'{}'),'!!']:
            with self.assertRaises(ValueError):
                self.call('import',data=data)
        self.assertEqual(self.call('read',**self.key)['view'],v)
        fork=self.apply(self.call('import',data=v['archive']))
        self.assertNotEqual(v['doc']['id'],fork['doc']['id'])
        self.assertEqual(v['row'],fork['row'])

    def test_v1_through_v9_strict_read_city_only(self):
        records=['projects/synthetic-medium','engineering/connected-teaching','operations/operations-teaching',
                 'transport/transport-teaching','material/material-teaching','water/water-teaching',
                 'mrf/mrf-with-water','ad/v8-manual']
        blobs=[(ROOT/'data'/(x+'.openenviro')).read_bytes() for x in records]
        script="""import {wteProjectVectors} from './tools/projects/wte_project_vectors.mjs';
import {encodeWteArchive} from './packages/core/src/wteArchive.ts';
process.stdout.write(await encodeWteArchive(wteProjectVectors().find(x=>x.id==='shared-ad-wte').document))"""
        blobs.append(subprocess.check_output(['node','--import','./tools/connect/deny_net.mjs',
                                             '--input-type=module','-e',script],cwd=ROOT,timeout=45))
        for version,raw in enumerate(blobs,1):
            with self.subTest(version=version):
                p=self.call('import',data=b64(raw))
                self.assertEqual(p['parent']['fileSha256'],digest(raw))
                self.assertEqual(p['view']['doc']['kind'],'openenviro-project')
                self.assertIsNone(p['view']['facility'])
        self.assertFalse(self.d.books)

    def test_real_facility_refresh_and_explicit_teaching(self):
        v=self.rural()
        self.assertIsNone(v['screen'])
        u=self.apply(self.call('teach',**self.key))
        self.assertEqual(u['screen']['plan']['wet']['input'],3.25)
        edited=self.apply(self.change(u,basePopulation='10000'))
        self.assertEqual(edited['screen']['plan']['wet']['input'],6.5)
        self.assertNotEqual(u['screen']['projectDigest'],edited['screen']['projectDigest'])
        self.assertEqual(edited['screen']['enumerated'],21)
        self.assertEqual(json.loads(edited['profile'])['base'],edited['doc'])

    def test_bound_study_variant_requires_fresh_approval(self):
        v=self.apply(self.call('import',data=b64(self.raw)))
        m=self.call('send',**self.key)
        self.assertFalse(m['review']['acknowledged'])
        q={**self.review,'profileSha256':m['review']['profileSha256'],'archiveSha256':m['review']['archiveSha256']}
        run=self.w.calculate(m['session'],q)
        data=dict(**self.key,session=m['session'],run=run['id'],plan=run['plans'][0]['id'])
        with self.assertRaises(ValueError):
            self.call('variant',**{**data,'plan':'unknown'})
        p=self.call('variant',**data)
        self.assertEqual(len(self.d.books),1)
        self.assertEqual(p['evidence']['status'],'HISTORICAL_REFERENCE')
        self.assertAlmostEqual(p['evidence']['npc'],16010500.817548197,places=2)
        variant=self.apply(p)
        self.assertNotEqual(variant['doc']['id'],v['doc']['id'])
        self.assertFalse(self.call('send',**self.key)['review']['acknowledged'])
        self.assertFalse(self.w.runs)

    def test_changed_revision_refuses_old_handoff(self):
        v=self.apply(self.call('import',data=b64(self.raw)))
        opened=self.call('send',**self.key)
        self.apply(self.change(v,basePopulation='250100'))
        with self.assertRaisesRegex(ValueError,'conflict'):
            self.w.calculate(opened['session'],self.review)
        self.assertFalse(self.w.runs)

    def test_declared_facilities_never_become_teaching_inputs(self):
        obj=json.loads(self.raw)
        obj['draft']['kind']='declared'
        v=self.apply(self.call('import',data=b64(json.dumps(obj).encode())))
        self.assertEqual(v['facility']['kind'],'declared')
        with self.assertRaisesRegex(ValueError,'synthetic'):
            self.call('send',**self.key)
        with self.assertRaises(ValueError):
            self.call('teach',**self.key)

    def test_reject_injected_results_unconfirmed_or_wrong_revision(self):
        v=self.rural()
        p=self.change(v,basePopulation='7000')
        for confirm in (1,None,False):
            with self.assertRaises(ValueError):
                self.call('commit',ticket=p['ticket'],confirm=confirm)
        with self.assertRaises(ValueError):
            self.call('commit',ticket=p['ticket'],confirm=True,summary={})
        with self.assertRaises(ValueError):
            self.call('read',id=self.key['id'],revision=True)
        self.assertEqual(self.call('read',**self.key)['view'],v)

    def backup(self):
        r=self.call('save-copy',**self.key)
        raw=base64.b64decode(r['data'])
        self.assertEqual(digest(raw),r['sha256'])
        return raw

    def test_restart_and_both_stacks(self):
        v=self.rural()
        v=self.apply(self.change(v,basePopulation='8200'))
        self.apply(self.call('teach',**self.key))
        self.call('undo',**self.key)
        self.key['revision']=4
        raw=self.backup()
        with tempfile.TemporaryDirectory() as folder:
            other=Workspace(folder)
            def invoke(op,**kw):
                return other.desk.request(dict(op=op,**kw),other)
            p=invoke('restore-copy',data=b64(raw))
            self.assertEqual(p['view']['doc']['id'],self.key['id'])
            self.assertFalse(other.desk.books)
            self.assertEqual(p['view']['row'],v['row'])
            s=invoke('commit',ticket=p['ticket'],confirm=True)
            self.assertTrue(s['undo'] and s['redo'])
            self.assertEqual(raw,base64.b64decode(invoke('save-copy',**self.key)['data']))
            self.assertIsNone(other.desk.link)
            self.assertTrue(invoke('redo',**self.key)['view']['profile'])

    def test_restore_collision_isolated_and_cancelable(self):
        a=self.rural()
        self.apply(self.change(a,basePopulation='7000'))
        key=self.key
        data=b64(self.backup())
        p=self.call('restore-copy',data=data)
        self.call('cancel',ticket=p['ticket'])
        with self.assertRaises(ValueError):
            self.apply(p)
        self.assertEqual(len(self.d.books),1)
        self.apply(self.call('restore-copy',data=data))
        self.assertNotEqual(key,self.key)
        restored=self.call('undo',**self.key)['view']
        self.assertEqual(restored['doc']['id'],self.key['id'])
        self.assertEqual(restored['row'],a['row'])
        self.assertEqual(self.call('read',**key)['view']['row']['population'],7000)

    def test_copy_bytes_and_version(self):
        self.rural()
        raw=self.backup()
        pending=deepcopy(self.d.pending)
        for bad in [raw[:-1],raw+b' ',raw.replace(b'/1',b'/2',1),b'x',b'x'*1048577]:
            with self.assertRaisesRegex(ValueError,'copy'):
                self.call('restore-copy',data=b64(bad))
        self.assertEqual(pending,self.d.pending)
        self.assertEqual(raw,self.backup())

    def test_rehashed_history_rejected(self):
        from bounds import encode
        v=self.rural()
        self.apply(self.change(v,basePopulation='100'))
        raw=self.backup()
        pending=deepcopy(self.d.pending)
        for change in ['id','revision','value','result','facility','size','excess']:
            data=json.loads(raw.split(b'\n',2)[2])
            old=data['past'][0]
            if change=='id': old['doc']['id']='another'
            if change=='revision': old['doc']['revision']=2
            if change=='value': old['doc']['parameters']['recyclingFraction']['value']=2
            if change=='result': old['approved']=True
            if change=='facility': old['facility']={'kind':'synthetic'}
            if change=='size': data['future']=[old]*21
            if change=='excess': data['current']['doc']['summary']={}
            body=encode(data)
            bad=b'OE-CITY/1\n'+digest(body).encode()+b'\n'+body
            with self.assertRaisesRegex(ValueError,'copy'):
                self.call('restore-copy',data=b64(bad))
        self.assertEqual(pending,self.d.pending)
        self.assertEqual(raw,self.backup())

    def test_backup_revision_guard(self):
        v=self.rural()
        old=self.key
        self.apply(self.change(v,basePopulation='11000'))
        with self.assertRaisesRegex(ValueError,'conflict'):
            self.call('save-copy',**old)
        with self.assertRaises(ValueError):
            self.call('save-copy',**self.key,approved=True)
        self.assertEqual(self.backup(),self.backup())

    def joint(self, v, *, city=None, raw=None, source='Pilot input', note='Projection A', **extra):
        draft=v['facility'] or json.loads(self.raw)['draft']
        return self.call('joint',**self.key,fields={**v['fields'],**(city or {})},note=note,
                         raw={**draft['raw'],**(raw or {})},source=source,**extra)

    def test_combined_preview_is_atomic(self):
        a=self.rural()
        old=deepcopy(self.d.books)
        p=self.joint(a,city={'baseWasteRate':'1,25'},raw={'price':'5,25'})
        self.assertEqual(old,self.d.books)
        self.call('cancel',ticket=p['ticket'])
        self.assertEqual(old,self.d.books)
        v=self.apply(self.joint(a,city={'baseWasteRate':'1,25'},raw={'price':'5,25'}))
        self.assertEqual(v['doc']['revision'],a['doc']['revision']+1)
        self.assertEqual(v['facility']['kind'],'declared')
        self.assertEqual(v['facility']['raw']['price'],'5.25')
        self.assertEqual(v['doc']['parameters']['baseWasteRate']['value'],1.25)
        self.assertEqual(v['screen']['profileHash'],digest(v['profile'].encode()))
        with self.assertRaisesRegex(ValueError,'synthetic'):
            self.call('send',**self.key)

    def test_joint_invalid_digits_and_limits(self):
        a=self.rural()
        old=deepcopy(self.d.books)
        for key,value in [('directCapacity','0'),('sortCapacity',''),('directKm','100001'),
                          ('directCapital','-1'),('sortFixed','NaN'),('landfill','1e-999'),
                          ('sortVariable','0x2'),('directVariable','4,1.3'),('years','2.5'),
                          ('years','101'),('yield','100,01'),('discount','1.'),('price','1e-13'),
                          ('price','3'*257),('budget',True),('extra','0')]:
            with self.subTest(key=key,value=value), self.assertRaises(ValueError):
                self.joint(a,raw={key:value})
        self.assertEqual(old,self.d.books)
        self.assertFalse(self.d.pending and any('view' in item for item in self.d.pending.values()))

    def test_joint_reject_injection_or_missing_source(self):
        a=self.rural()
        for extra in [dict(kind='synthetic'),dict(source='  '),dict(screen={}),
                      dict(source='a\nb'),dict(note='',city={'basePopulation':'10'})]:
            with self.assertRaises(ValueError):
                self.joint(a,**extra)
        self.assertIsNone(self.d.current(**dict(key=self.key['id'],revision=self.key['revision']))['current']['facility'])

    def test_joint_conflict_and_historical_link(self):
        self.rural()
        a=self.apply(self.call('teach',**self.key))
        self.call('send',**self.key)
        p=self.joint(a,raw={'budget':'0'})
        v=self.apply(self.joint(a,raw={'discount':'0'}))
        self.assertEqual(v['facility']['kind'],'synthetic')
        with self.assertRaisesRegex(ValueError,'conflict'):
            self.apply(p)
        with self.assertRaisesRegex(ValueError,'conflict'):
            self.d.linked()
        with self.assertRaisesRegex(ValueError,'unchanged'):
            self.joint(v)

    def test_capacity_binding_and_revision_replay(self):
        a=self.rural()
        v=self.apply(self.joint(a,raw={'budget':'0'}))
        s=v['screen']
        self.assertIsNone(s['plan'])
        self.assertIsNone(s['study']['chosen'])
        self.assertEqual(s['study']['years'],[])
        self.assertEqual(len(s['study']['options']),21)
        for row in s['study']['options']:
            self.assertEqual(row['status'],'budget')
            self.assertNotIn('cost',row)
        u=self.call('undo',**self.key)['view']
        self.assertIsNone(u['facility'])
        redo=self.call('redo',id=u['doc']['id'],revision=u['doc']['revision'])['view']
        self.assertEqual(redo['screen']['study'],s['study'])
        self.assertNotEqual(redo['screen']['profileHash'],s['profileHash'])

    def test_capacity_growth_and_grid_costs(self):
        a=self.rural()
        v=self.apply(self.joint(a,city={'basePopulation':'10000','baseWasteRate':'1,25',
          'annualPopulationGrowth':'5','designYear':'2031'},raw={'directCapacity':'8','sortCapacity':'12',
          'sortCapital':'5000','sortFixed':'100','directVariable':'5','landfill':'9','price':'5,25','yield':'50'}))
        s=v['screen']['study']
        self.assertEqual([p['directLots'] for p in s['options'] if p['status']=='ok'],list(range(2,8)))
        self.assertEqual(s['chosen'],7)
        self.assertEqual(s['firstLimit'],2032)
        self.assertEqual(s['years'][1]['limits'],['landfill'])
        self.assertEqual(len(s['years'][-1]['limits']),3)
        for i,r in enumerate(s['years'],1):
            self.assertAlmostEqual(r['load'],12.5*1.05**i)
            self.assertAlmostEqual(r['landfill']+r['product'],r['load'])
        self.assertAlmostEqual(s['options'][7]['sales'],13.125*.65*.5*365*5.25)

    def test_capacity_zero_daily_does_not_issue_plan(self):
        v=self.apply(self.joint(self.rural(),city={'basePopulation':'0'}))
        self.assertIsNone(v['screen'])
        self.assertTrue(v['profile'])

    def test_capacity_approved_copy_recomputes_only_inputs(self):
        v=self.apply(self.joint(self.rural(),raw={'yield':'0','freight':'0','discount':'0'}))
        raw=self.backup()
        self.assertNotIn(b'"screen"',raw)
        copy=self.apply(self.call('restore-copy',data=b64(raw)))
        self.assertNotEqual(copy['doc']['id'],v['doc']['id'])
        self.assertEqual(copy['screen']['study'],v['screen']['study'])
        self.assertNotEqual(copy['screen']['profileHash'],v['screen']['profileHash'])

    def test_startup_guard(self):
        with tempfile.TemporaryDirectory() as tmp:
            check = subprocess.run(['node','--import','./tools/connect/deny_net.mjs',
                                    'tools/science/studio/startup_checks.mjs',tmp],
                                   cwd=ROOT,capture_output=True,text=True,timeout=30)
            self.assertEqual(check.returncode,0,check.stderr)
            self.assertEqual(check.stdout.strip(),'12 startup policies verified')
