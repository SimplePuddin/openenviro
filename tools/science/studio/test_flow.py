"""Synthetic sorting and city-level integration checks."""
import base64
import copy
import tempfile
import unittest

from workspace import Workspace, digest, encode, parse
from routing_evidence import verify_routing
from flow_evidence import verify_flow
from test_routing import settings


def sample():
    parts=[dict(name='Fibre',share='60',water='20',pick='80',C='40',H='6',O='35',N='1',P='0.5',S='0.5',bio='50'),
           dict(name='Organics',share='40',water='50',pick='10',C='45',H='6',O='38',N='3',P='0.5',S='0.5',bio='75')]
    return dict(version=1,kind='synthetic',source='Teaching',gate='A',speed='4',hours='10',availability='100',
                receiver='Mill',limit='6570',purity='90',distance='25',fee='4',target='0',excess='common',
                bypass='common',reject='common',parts=parts)


class FlowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp=tempfile.TemporaryDirectory()
        cls.addClassCleanup(tmp.cleanup)
        cls.w=Workspace(tmp.name)
        d=cls.w.desk
        seed=d.start('rural')
        fields=dict(seed['fields'],basePopulation='100000',baseWasteRate='1',annualPopulationGrowth='0',
                    annualWasteRateGrowth='0',designYear='2031')
        p=d.request(dict(op='start',ticket=seed['ticket'],fields=fields,note='Declared demand'),cls.w)
        v=d.commit(dict(op='commit',ticket=p['ticket'],confirm=True))['view']
        cls.k=v['doc']['id']
        p=d.request(dict(op='route',id=cls.k,revision=v['doc']['revision'],fields=v['fields'],note='',next=settings()),cls.w)
        d.commit(dict(op='commit',ticket=p['ticket'],confirm=True))
        cls.start=copy.deepcopy(d.books)

    def setUp(self):
        self.d=self.w.desk
        self.d.books=copy.deepcopy(self.start)
        self.d.pending.clear()
        self.f=sample()

    def now(self):
        return self.d.books[self.k]['current']

    def ask(self,op,**kw):
        return self.d.request(dict(op=op,id=self.k,revision=self.now()['doc']['revision'],**kw),self.w)

    def approve(self,p):
        return self.d.commit(dict(op='commit',ticket=p['ticket'],confirm=True))['view']

    def run_line(self,**changes):
        return self.approve(self.ask('flow',next={**self.f,**changes}))['flowStudy']['design']

    def download(self,op):
        return base64.b64decode(self.ask(op)['data'],validate=True)

    def tables(self):
        card=self.download('save-copy')
        return [verify_flow(card,self.download(op),op=='flow-years') for op in ('flow-years','flow-ledger')]

    def test_separate_gate_and_whole_city_cost(self):
        x=self.run_line()
        for key,n in dict(feed=18250,capacity=14600,bypass=3650,gross=7592,reject=7008,received=6570,
                          excess=1022,disposed=11680,common=27740,margin=1460,otherProducts=2190,
                          purity=12/13,recovery=.64,baseline=980755).items():
            self.assertAlmostEqual(x[key],n)
        self.assertAlmostEqual(x['total'],365*(1000+170+38+76*20+18*6.5))
        self.assertAlmostEqual(x['residual'],0)
        self.assertEqual([r['rows'] for r in self.tables()],[20,100])

    def test_water_elements_and_parallel_dry_inventory(self):
        x=self.run_line()
        wet,water,dry,carbon,*rest=[sum(t) for t in zip(*x['bins'],strict=True)]
        for got,want in zip([wet,water,dry,carbon,rest[-2]],[18250,5840,12410,5146.5,7117.5],strict=True):
            self.assertAlmostEqual(got,want)
        self.assertAlmostEqual(carbon+sum(rest[:-2]),dry)
        self.assertAlmostEqual(sum(rest[-2:]),dry)

    def test_full_dry_closure_and_eight_parts(self):
        a=self.f['parts'][0]
        parts=[dict(a,name=str(i),share='12.5',C='55.2',O='36.8',bio='100') for i in range(8)]
        y=self.run_line(parts=parts,target='7',purity='12,5',limit='1000000000')
        self.assertTrue(all(b[9]==b[11]==0 for b in y['bins']))
        self.assertEqual(self.tables()[1]['rows'],220)
        with self.assertRaises(ValueError):
            self.run_line(parts=parts+[dict(a,name='9',share='0')])

    def test_exact_quality_and_strict_refusal(self):
        for c in self.f['parts']:c['pick']='100'
        self.f.update(speed='5',limit='18250')
        x=self.run_line(purity='60')
        self.assertEqual((x['disposition'],x['received'],x['excess'],x['reject'],x['bypass']),('within',18250,0,0,0))
        self.tables()
        y=self.run_line(purity='60.000001',excess='unresolved')
        self.assertEqual((y['disposition'],y['received'],y['unresolved'],y['total']),('quality',0,18250,None))
        self.tables()

    def test_receiver_micro_shortfall(self):
        y=self.run_line(limit='7591,999999',excess='unresolved')
        self.assertEqual((y['disposition'],y['status'],y['total']),('limit','unresolved',None))
        self.assertAlmostEqual(y['excess'],1e-6,delta=2e-12)
        self.tables()

    def test_outlets_not_counted_twice(self):
        y=self.run_line(bypass='unresolved',reject='unresolved',excess='unresolved')
        self.assertEqual((y['disposed'],y['open'],y['unresolved'],y['common']),(0,11680,11680,16060))
        self.assertIsNone(y['total'])
        self.tables()

    def test_over_and_unknown_both_reported(self):
        y=self.run_line(limit='0',bypass='unresolved')
        self.assertEqual((y['flags'],y['unresolved'],y['total']),(['common'],3650,None))
        self.tables()

    def test_closed_line_still_accepts_gate_feed(self):
        y=self.run_line(availability='0')
        self.assertEqual((y['received'],y['bypass'],y['purity'],y['recovery'],y['status']),(0,18250,None,0,'over'))
        self.tables()

    def test_zero_capture(self):
        for p in self.f['parts']:p['pick']='0'
        y=self.run_line()
        self.assertEqual((y['disposition'],y['reject'],y['excess'],y['purity']),('empty',14600,0,None))
        self.tables()

    def test_zero_demand_has_no_ratio_or_cost(self):
        self.run_line()
        y=self.approve(self.ask('edit',fields=dict(self.now()['fields'],basePopulation='0'),note='No demand'))
        z=y['flowStudy']['design']
        self.assertEqual((z['status'],z['recovery'],z['total'],z['baseline']),('empty',None,None,None))
        self.tables()

    def test_reject_input_without_changing_project(self):
        for k,v in [('gate','C'),('target','2'),('source',' '),('kind','real'),('version',2),('hours','24.001'),
                    ('availability','1e-999'),('reject','stock'),('speed','-2'),('fee',''),('limit','1000000001'),
                    ('receiver','name\n'),('purity','1,0.2'),('total',0)]:
            with self.subTest(key=k),self.assertRaises(ValueError):
                self.run_line(**{k:v})
        self.assertNotIn('flow',self.now())

    def test_component_shape_closure_and_names(self):
        a,b=self.f['parts']
        for parts in ([a],[a,dict(b,name='fibre')],[a,dict(b,share='39,999999')],[dict(a,C='57.000001'),b],
                      [dict(a,share='0'),dict(b,share='100')],[dict(a,pick='101'),b],[dict(a,water=''),b]):
            with self.subTest(parts=parts),self.assertRaises(ValueError):
                self.run_line(parts=parts)

    def test_preview_cancel_stale_and_repeat(self):
        p=self.ask('flow',next=self.f)
        self.d.request(dict(op='cancel',ticket=p['ticket']),self.w)
        with self.assertRaises(ValueError):self.approve(p)
        a=self.ask('flow',next=self.f)
        b=self.ask('flow',next=dict(self.f,speed='7'))
        self.approve(a)
        for stale in (a,b):
            with self.assertRaises(ValueError):self.approve(stale)
        with self.assertRaises(ValueError):self.run_line(kind='declared')

    def test_city_edit_fork_and_recompute(self):
        before=self.run_line()
        changed=self.approve(self.ask('edit',fields=dict(self.now()['fields'],basePopulation='110000'),note='Growth'))
        after=changed['flowStudy']['design']
        self.assertAlmostEqual(after['feed'],20075)
        self.assertIsNone(after['total'])
        self.assertEqual(self.ask('undo')['view']['flowStudy']['design'],before)
        self.assertEqual(self.ask('redo')['view']['flowStudy']['design'],after)
        self.assertEqual(self.ask('fork')['view']['flowStudy']['design'],after)
        self.tables()

    def test_route_edit_cannot_orphan_line(self):
        before=self.run_line()
        r=settings()
        r['sites'][0].update(mode='transfer',**{'yield':''})
        with self.assertRaises(ValueError):
            self.ask('route',fields=self.now()['fields'],note='',next=r)
        self.assertEqual(self.now()['flowStudy']['design'],before)
        self.approve(self.ask('flow',next=None))
        self.assertNotIn('flow',self.now())
        self.assertEqual(self.ask('undo')['view']['flowStudy']['design'],before)

    def test_restore_future_only_and_old_table(self):
        self.assertTrue(self.download('save-copy').startswith(b'OE-CITY/2\n'))
        before=self.run_line()
        self.ask('undo')
        raw=self.download('save-copy')
        self.assertTrue(raw.startswith(b'OE-CITY/3\n'))
        p=self.d.request(dict(op='restore-copy',data=base64.b64encode(raw).decode()),self.w)
        self.k=self.approve(p)['doc']['id']
        self.assertEqual(self.ask('redo')['view']['flowStudy']['design'],before)
        self.assertEqual(verify_routing(self.download('save-copy'),self.download('route-csv'))['rows'],80)

    def test_reject_forged_future_with_valid_checksum(self):
        self.run_line()
        self.ask('undo')
        raw=self.download('save-copy')
        card=parse(raw.split(b'\n',2)[2])
        card['future'][0]['flow']['parts'][1]['share']='41'
        body=encode(card)
        for b in (raw.replace(b'CITY/3',b'CITY/2'),raw+b' ',b'OE-CITY/3\n'+digest(body).encode()+b'\n'+body):
            with self.assertRaises(ValueError):
                self.d.request(dict(op='restore-copy',data=base64.b64encode(b).decode()),self.w)

    def test_tampered_rows_and_other_source(self):
        self.run_line()
        card=self.download('save-copy')
        for op,tag in [('flow-years',b',limit,'),('flow-ledger',b',part1,')]:
            raw=self.download(op)
            for altered in (raw[:-2],raw.replace(tag,b',x,'),raw.replace(b',6570,',b',6571,'),
                            raw.replace(digest(card).encode(),b'other')):
                self.assertNotEqual(altered,raw)
                with self.assertRaises(ValueError):verify_flow(card,altered,op=='flow-years')

    def test_other_gate_uses_own_calendar(self):
        r=settings()
        r['sites'][1].update(days='300')
        self.approve(self.ask('route',fields=self.now()['fields'],note='',next=r))
        y=self.run_line(gate='B',availability='50')
        self.assertEqual((y['capacity'],y['bypass'],y['otherProducts']),(6000,4950,7300))
        self.tables()

    def test_decimal_limit_matches_fixed_reference(self):
        r=settings()
        r['sites'][0]['share']='50.000007'
        r['sites'][1].update({'share':'29.999993','yield':'20.000002'})
        r['capacity']='73.999998'
        self.approve(self.ask('route',fields=self.now()['fields'],note='',next=r))
        for c in self.f['parts']:c['pick']='40'
        y=self.run_line(purity='0',speed='10',limit='100000')
        self.assertEqual((y['flags'],y['total'],y['baseline']),(['common'],None,None))
        self.assertAlmostEqual(y['margin'],-1.4e-13*365,delta=1e-22)
        self.tables()
