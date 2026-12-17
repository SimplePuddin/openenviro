"""Mixed-feed network, source-bound revisions and two independent reconstructions."""
import base64
from copy import deepcopy
import tempfile
import unittest

from workspace import Workspace, digest, parse, encode
from routing_evidence import verify_routing


def settings():
    def site(share,cap,mode,yield_pct,km):
        return dict(share=share,capacity=cap,days='365',mode=mode,km=km,fee='10',
                    onward='5',**{'yield':yield_pct})
    return dict(version=1,kind='synthetic',source='Mixed teaching case',priceYear='2031',
                days='365',capacity='80',freight='0,1',rate='20',sites=[
                site('50','60','sort','40','10'),site('30','40','sort','20','20'),
                site('20','20','transfer','','30')])


class RoutingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        t=tempfile.TemporaryDirectory()
        cls.addClassCleanup(t.cleanup)
        cls.w=Workspace(t.name)
        d=cls.w.desk
        s=d.start('rural')
        f=dict(s['fields'],basePopulation='100000',baseWasteRate='1',designYear='2031')
        p=d.request(dict(op='start',ticket=s['ticket'],fields=f,note='Declared baseline'),cls.w)
        v=d.commit(dict(op='commit',ticket=p['ticket'],confirm=True))['view']
        cls.initial=deepcopy(d.books)
        cls.project_id=v['doc']['id']

    def setUp(self):
        self.d=self.w.desk
        self.d.books=deepcopy(self.initial)
        self.d.pending.clear()
        self.config=settings()

    def current(self):
        return self.d.books[self.project_id]['current']

    def call(self,op,**kw):
        return self.d.request(dict(op=op,id=self.project_id,revision=self.current()['doc']['revision'],**kw),self.w)

    def preview(self,**changed):
        return self.call('route',fields={**self.current()['fields'],**changed},
                         note='Demand study',next=self.config)

    def approve(self,p):
        return self.d.commit(dict(op='commit',ticket=p['ticket'],confirm=True))['view']

    def save(self,**changed):
        return self.approve(self.preview(**changed))['routeStudy']['design']

    def export(self):
        return [base64.b64decode(self.call(k)['data']) for k in ('save-copy','route-csv')]

    def test_declared_mass_and_cost_once(self):
        y=self.save()
        self.assertEqual([x['input'] for x in y['sites']],[50,30,20])
        self.assertEqual((y['product'],y['residue'],y['unknown'],y['balanceKg']),(26,74,0,0))
        self.assertAlmostEqual(y['total'],365*(100*10+(500+600+600+74*5)*.1+74*20))
        self.assertEqual(verify_routing(*self.export())['rows'],80)

    def test_no_clipping_or_automatic_reassignment(self):
        self.config['sites'][2]['capacity']='19'
        self.assertEqual(self.save()['sites'][2]['margin'],-1)
        y=self.save(basePopulation='110000')
        self.assertEqual([r['input'] for r in y['sites']],[55,33,22])
        self.assertEqual(y['sites'][2]['margin'],-3)
        self.assertIsNone(y['total'])
        self.assertEqual(y['limits'],['C','common'])
        self.assertEqual(verify_routing(*self.export())['firstLimit'],2031)

    def test_joint_site_calendar_and_shared_exit(self):
        self.config.update(days='300',capacity='90')
        self.config['sites'][0].update(days='300',capacity='60')
        y=self.save()
        self.assertEqual(y['limits'],['A','common'])
        self.assertAlmostEqual(y['common']['margin'],90-74*365/300)
        self.assertAlmostEqual(y['sites'][0]['demand'],50*365/300)

    def test_unresolved_is_not_recovery(self):
        self.config['sites'][2].update(mode='unknown',onward='')
        y=self.save()
        self.assertEqual((y['product'],y['residue'],y['unknown'],y['total']),(26,54,20,None))
        self.assertEqual(y['status'],'unresolved')
        self.export()

    def test_missing_invalid_and_incompatible_inputs(self):
        for k,val in [('mode','reject'),('mode','bio'),('days','366.1'),('km','2,'),
                      ('share','20.000001'),('share','49'),('share','51'),('share','50.0000001'),
                      ('fee','1e-999'),('fee','1,2.5'),('capacity','-1'),('yield',''),('yield','101')]:
            self.config=settings()
            self.config['sites'][0][k]=val
            with self.subTest(k=k,val=val),self.assertRaises(ValueError):
                self.preview()
        self.assertNotIn('routing',self.current())

    def test_exact_shape_source_and_count(self):
        for k,val in [('source','  '),('source','bad\ntext'),('version',2),('result',{}),
                      ('sites',self.config['sites'][:2]),('sites',self.config['sites']*3),
                      ('kind','measured'),('priceYear',True)]:
            self.config={**settings(),k:val}
            with self.subTest(k=k),self.assertRaises(ValueError):
                self.preview()

    def test_six_gates_and_yield_endpoints(self):
        for s in self.config['sites']:
            s.update(share='10',mode='sort')
            s['yield']='0'
        self.config['sites']+=deepcopy(self.config['sites'])
        self.config['sites'][0].update(share='50',**{'yield':'100'})
        y=self.save()
        self.assertEqual((y['product'],y['residue'],y['status']),(50,50,'ok'))
        self.assertEqual(verify_routing(*self.export())['rows'],140)

    def test_zero_load_and_closed_gate(self):
        self.config['sites'][0]['capacity']='0'
        y=self.save(basePopulation='0')
        self.assertEqual((y['status'],y['total']),('empty',None))
        self.export()
        self.assertEqual(self.save(basePopulation='100000')['limits'],['A'])

    def test_tiny_share_and_decimal_comma(self):
        self.config['sites'][0]['share']='49,999999'
        self.config['sites'][1]['share']='50'
        self.config['sites'][2]['share']='0.000001'
        y=self.save()
        self.assertAlmostEqual(y['sites'][2]['input'],.000001)
        self.export()

    def test_atomic_preview_cancel_and_revision_lock(self):
        p=self.preview()
        self.assertNotIn('routing',self.current())
        self.d.request(dict(op='cancel',ticket=p['ticket']),self.w)
        with self.assertRaises(ValueError):
            self.approve(p)
        p=self.preview()
        self.save()
        with self.assertRaisesRegex(ValueError,'conflict'):
            self.approve(p)
        self.config['kind']='declared'
        with self.assertRaises(ValueError):
            self.preview()

    def test_ordinary_city_edit_recomputes_history(self):
        old=self.save()
        p=self.call('edit',fields={**self.current()['fields'],'basePopulation':'110000'},note='Demand')
        y=self.approve(p)['routeStudy']['design']
        self.assertEqual(y['sites'][2]['margin'],-2)
        self.assertEqual(self.call('undo')['view']['routeStudy']['design'],old)
        self.assertEqual(self.call('redo')['view']['routeStudy']['design'],y)
        self.assertEqual(self.call('fork')['view']['routeStudy']['design'],y)

    def test_recovery_full_history_and_v1(self):
        self.assertTrue(base64.b64decode(self.call('save-copy')['data']).startswith(b'OE-CITY/1\n'))
        y=self.save()
        self.call('undo')
        copy=self.call('save-copy')['data']
        self.assertTrue(base64.b64decode(copy).startswith(b'OE-CITY/2\n'))
        p=self.d.request(dict(op='restore-copy',data=copy),self.w)
        self.project_id=self.approve(p)['doc']['id']
        self.assertEqual(self.call('redo')['view']['routeStudy']['design'],y)

    def test_forged_history_and_wrong_header(self):
        self.save()
        self.save(basePopulation='99000')
        raw,_=self.export()
        data=parse(raw.split(b'\n',2)[2])
        data['past'][-1]['routing']['sites'][0]['share']='51'
        body=encode(data)
        for b in (raw.replace(b'CITY/2',b'CITY/1'),b'OE-CITY/2\n'+digest(body).encode()+b'\n'+body):
            with self.assertRaisesRegex(ValueError,'copy'):
                self.d.request(dict(op='restore-copy',data=base64.b64encode(b).decode()),self.w)

    def test_independent_replay_detects_modified_download(self):
        self.save()
        file,raw=self.export()
        for forged in [raw.replace(b',sort,50,',b',sort,51,'),raw[:-2],
                       raw.replace(b',ok,',b',over,'),raw.replace(digest(file).encode(),b'foreign')]:
            with self.assertRaises(ValueError):
                verify_routing(file,forged)

    def test_growth_and_synthetic_profile_remain_separate(self):
        y=self.save(annualPopulationGrowth='1')
        self.assertEqual(self.current()['routeStudy']['firstLimit'],2031)
        v=self.approve(self.call('teach'))
        self.assertEqual(v['routeStudy']['design'],y)
        self.assertEqual(v['screen']['enumerated'],21)
        self.export()

    def test_boundary_and_decimal_csv_agree(self):
        a,b,_=self.config['sites']
        a['share']='50.000007'
        b.update({'share':'29.999993','yield':'20.000002'})
        self.config['capacity']='73.999998'
        y=self.save()
        self.assertEqual(y['limits'],['common'])
        self.assertAlmostEqual(y['common']['margin'],-1.4e-13,delta=1e-24)
        self.assertIsNone(y['total'])
        self.assertEqual(verify_routing(*self.export())['firstLimit'],2031)

    def test_bounded_minimum_and_below(self):
        y=self.save(basePopulation='1',baseWasteRate='0.000001')
        self.assertEqual(y['status'],'ok')
        self.assertGreater(y['total'],0)
        self.export()
        with self.assertRaisesRegex(ValueError,'domain'):
            self.preview(baseWasteRate='0.000000999999')

    def test_micro_share_on_closed_gate(self):
        a,b,c=self.config['sites']
        a['share'],b['share'],c['share']='59.999999','40','0.000001'
        y=self.save()
        self.assertEqual(y['status'],'ok')
        self.assertGreater(y['sites'][2]['processing'],0)
        c['capacity']='0'
        y=self.save()
        self.assertEqual(y['limits'],['C'])
        self.assertAlmostEqual(y['sites'][2]['margin'],-1e-6)
        self.export()

    def test_open_outlet_sensitivity_is_separate(self):
        self.config['sites'][2].update(mode='unknown',onward='')
        self.config['capacity']='60'
        y=self.save()
        self.assertEqual((y['common']['margin'],y['ifAllDisposed']['margin']),(6,-14))
        self.assertEqual((y['status'],y['total'],y['limits']),('unresolved',None,[]))
        self.assertEqual(y['residue']+y['product']+y['unknown'],y['load'])
        file,raw=self.export()
        self.assertIn(b',common,known_disposal_only,',raw)
        with self.assertRaises(ValueError):
            verify_routing(file,raw.replace(b'known_disposal_only',b'disposal'))
        self.config.update(days='300',capacity='65')
        y=self.save()
        self.assertEqual(y['limits'],['common'])
        self.assertAlmostEqual(y['ifAllDisposed']['margin'],65-27010/300)
        self.assertIsNone(y['total'])
        self.export()

    def test_disposal_calendar_switch(self):
        self.config['days']='338'
        self.assertEqual(self.save()['total'],980755)
        self.config['days']='337'
        y=self.save()
        self.assertEqual(y['limits'],['common'])
        self.assertAlmostEqual(y['common']['margin']*337,-50)
        self.assertIsNone(y['total'])
        self.export()
