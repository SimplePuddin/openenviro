"""Independent finite portfolio ledger, selection and real HTTP replay cases."""
from copy import deepcopy
from math import fsum
from tempfile import TemporaryDirectory
from http.client import HTTPConnection
import base64, json, threading, unittest
from workspace import Workspace, server, encode, MAX_ACCOUNTINGS, MAX_PROCESSES
from bounds import sha
from example import fixture
import process_review as bio
import thermal_review as wte
import portfolio_review as port
import portfolio_accounting as accounting


class AccountingTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=TemporaryDirectory();cls.addClassCleanup(cls.tmp.cleanup)
        cls.raw,r,c=fixture();cls.w=Workspace(cls.tmp.name);cls.c=c
        opened=cls.w.opened(cls.raw,c['archive'],json.loads(r));cls.session=opened['session'];rr=deepcopy(opened['review']);rr['acknowledged']=True
        cls.base=cls.w.calculate(cls.session,rr);cls.key=cls.base['id'];cls.parent,cls.binding,_=cls.w.decision_parent(cls.session,cls.key)

    def portfolio(self,share=.5,tech='compost',cap=20,complete=True):
        route=dict(plan=self.parent['plans'][0]['id'],material='Food',technology=tech,fraction=share,capacityTDay=cap,source='Explicit synthetic teaching inputs',settings=bio.examples()[tech] if tech in ('compost','ad') else wte.example(),acknowledged=True)
        return dict(technology='portfolio',plan=route['plan'],routes=[route],capacities=dict.fromkeys(port.CAPACITIES,1000),fates={name:dict(treatment=float(bool(t and complete)),disposal=float(bool(d and not t and complete))) for name,_,t,d in port.stream_specs([route])},source='Synthetic outlet accounting envelopes, no site acceptance',acknowledged=True)

    def query(self,alts=None):
        alts=[self.portfolio(.1),self.portfolio(.5)] if alts is None else alts
        routes={r['technology'] for a in alts for r in a['routes']}
        return dict(technology='portfolio-accounting',alternatives=alts,priceYear=self.binding['priceYear'],source='Synthetic constant EUR and kg CO2e factors; no market data',boundary='Declared residual subsystem, no avoided burden or revenue; synthetic receiving stage.',routes={k:dict(capitalEUR=100000,capitalKgCO2e=20000,fixedEURYear=5000,variableEURt=10,otherKgCO2eT=5,inboundKm=8) for k in routes},destinations={k:dict(feeEURt=2,kgCO2eT=20,loadedKm=4) for k in port.CAPACITIES},objective='grossCost',limits={},acknowledged=True)

    def calc(self,q):return accounting.evaluate(self.parent,self.binding,q)

    def oracle(self,share):
        n=self.parent['files']['network.json']['network'];out=[]
        for i in range(25):
            waste=91250*1.01**i;processed=min(waste*.35*share,20*365);raw=waste-240*.35*365-processed
            product=processed*.4*.7/.6;receiving=raw+product;tkm=8*processed+4*receiving
            annual=5000+10*processed+2*receiving+n['freightPrice']*tkm
            climate=5*processed+20*receiving+n['freightKgCO2e']*tkm
            out.append((processed,raw,product,tkm,annual,climate,annual/(1+n['realDiscount'])**(i+1)))
        return out

    def test_independent_annual_discount_cost_climate_and_transport(self):
        q=self.query();before=encode(self.parent);result=self.calc(q)['result']
        for i,share in enumerate((.1,.5)):
            z=result['alternatives'][i];expect=self.oracle(share)
            self.assertTrue(z['eligible']);self.assertEqual(z['status'],'DECLARED_BOUNDARY_COMPLETE')
            self.assertAlmostEqual(z['totals']['knownGrossEUR'],100000+fsum(x[6] for x in expect),places=5)
            self.assertAlmostEqual(z['totals']['knownClimateKgCO2e'],20000+fsum(x[5] for x in expect),places=5)
            for row,x in zip(z['annual'],expect,strict=True):
                self.assertAlmostEqual(row['processedT'],x[0]);self.assertAlmostEqual(row['loadedTkm'],x[3]);self.assertAlmostEqual(row['knownOperatingEUR'],x[4]);self.assertAlmostEqual(row['knownOperatingKgCO2e'],x[5]);self.assertAlmostEqual(row['knownDiscountedEUR'],x[6]);self.assertEqual(row['unresolvedT'],0)
        self.assertEqual(encode(self.parent),before);self.assertEqual(self.w.raw,self.raw);self.assertFalse(result['projectWritten']);self.assertFalse(result['baselineChanged'])

    def test_finite_ranking_and_pareto_tradeoff(self):
        q=self.query();a,b=(self.oracle(s) for s in (.1,.5));self.assertLess(fsum(x[6] for x in a),fsum(x[6] for x in b));self.assertGreater(fsum(x[5] for x in a),fsum(x[5] for x in b))
        r=self.calc(q)['result'];self.assertEqual(r['rank'],[1,2]);self.assertEqual(r['selected'],1);self.assertEqual(r['pareto'],[1,2])
        q['objective']='climate';r=self.calc(q)['result'];self.assertEqual(r['rank'],[2,1]);self.assertEqual(r['selected'],2)
        q['limits']={'grossCost':(r['alternatives'][0]['metrics']['grossCost']+r['alternatives'][1]['metrics']['grossCost'])/2};r=self.calc(q)['result'];self.assertEqual(r['rank'],[1]);self.assertEqual(r['alternatives'][1]['violations'],['grossCost'])
        q['limits']={'processed':1e9};r=self.calc(q)['result'];self.assertEqual(r['status'],'NO_ELIGIBLE_ALTERNATIVE');self.assertIsNone(r['selected']);self.assertEqual(r['pareto'],[])

    def test_unresolved_is_not_ranked_or_zero_cost(self):
        q=self.query([self.portfolio(.1,complete=False),self.portfolio(.5)]);z=self.calc(q)['result'];a=z['alternatives'][0];self.assertIsNone(a['metrics']);self.assertFalse(a['eligible']);self.assertGreater(a['totals']['knownGrossEUR'],0);self.assertGreater(a['totals']['unresolvedT'],0);self.assertEqual(z['rank'],[2]);self.assertEqual(z['selected'],2)
        z=self.calc(self.query([self.portfolio(complete=False)]))['result'];self.assertEqual(z['status'],'NO_ELIGIBLE_ALTERNATIVE');self.assertIsNone(z['selected'])

    def test_wte_fossil_separate_from_declared_other_emissions(self):
        q=self.query([self.portfolio(.5,'wte')]);q['alternatives'][0]['routes'][0]['settings']['fossilCarbonFraction']=.3;record=port.evaluate(self.parent,self.binding,q['alternatives'][0]);fossil=record['result']['routeTotals']['wte']['fossilCo2T']*1000
        r=self.calc(q)['result']['alternatives'][0];z=r['totals'];self.assertGreater(fossil,0);self.assertAlmostEqual(z['modelledFossilWtEKgCO2'],fossil);self.assertAlmostEqual(z['otherProcessKgCO2e'],5*z['processedT']);self.assertAlmostEqual(z['knownClimateKgCO2e'],20000+z['otherProcessKgCO2e']+fossil+z['receivingKgCO2e']+z['freightKgCO2e'])

    def test_missing_numeric_price_source_and_consent_refused(self):
        for edits in ({'priceYear':2000},{'acknowledged':False},{'source':''},{'boundary':'api-key: secret'}):
            q=self.query();q.update(edits)
            with self.assertRaises(ValueError):self.calc(q)
        for bad in (None,True,-1,float('nan'),float('inf')):
            q=self.query();q['routes']['compost']['variableEURt']=bad
            with self.assertRaises(ValueError):self.calc(q)
        q=self.query();q['destinations']['solidTreatment'].pop('feeEURt')
        with self.assertRaisesRegex(ValueError,'Expected exactly'):self.calc(q)

    def test_incomparable_design_capacity_and_duplicate_refused(self):
        for field,value in (('capacityTDay',21),('material','Fibre')):
            q=self.query();q['alternatives'][1]['routes'][0][field]=value
            with self.assertRaisesRegex(ValueError,'retain its design'):self.calc(q)
        q=self.query();q['alternatives'][1]['capacities']['solidTreatment']=999
        with self.assertRaisesRegex(ValueError,'share receiving capacities'):self.calc(q)
        q=self.query();q['alternatives'][1]=deepcopy(q['alternatives'][0]);q['alternatives'][1]['source']='Different note'
        with self.assertRaisesRegex(ValueError,'Duplicate'):self.calc(q)
        q=self.query();q['alternatives'][0]['capacities']['rawDisposal']=q['alternatives'][1]['capacities']['rawDisposal']=0
        with self.assertRaisesRegex(ValueError,'Shared capacity exceeded'):self.calc(q)

    def test_restore_never_trusts_claimed_result_and_wrong_price_or_study(self):
        q=self.query();r=self.calc(q);self.assertEqual(accounting.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False})
        r['result']['selected']=99
        with self.assertRaisesRegex(ValueError,'checksum'):accounting.restore(encode(r),self.parent,self.binding)
        r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'});self.assertEqual(accounting.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False});self.assertEqual(self.calc(q)['result']['selected'],1)
        other={**self.parent,'binding':'f'*64,'plans':[]}
        with self.assertRaisesRegex(ValueError,'different study, plan or algorithm'):accounting.restore(encode(r),other,self.binding)
        r['source']['reviewSha256']='0'*64;r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'})
        with self.assertRaisesRegex(ValueError,'different study, plan or algorithm'):accounting.restore(encode(r),self.parent,self.binding)

    def test_real_http_download_restore_recalculate_and_changed_study(self):
        q=self.query();review=json.loads(fixture()[1]);review['sortProcessEURt']=12;review['acknowledged']=True
        newer=self.w.calculate(self.session,review);key=newer['id'];before=self.w.total_accountings;processes=self.w.total_processes
        with server(self.tmp.name) as s:
            s.workspace=self.w;t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
            headers={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
            def post(path,body,h=headers):
                c=HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                try:c.request('POST','/api/'+path,body=encode(body),headers=h);r=c.getresponse();return r.status,r.read()
                finally:c.close()
            a={'session':self.session,'id':self.key}
            try:
                self.assertEqual(post('process',{**a,'query':q},dict(headers,Origin='https://elsewhere.example'))[0],403)
                status,raw=post('process',{**a,'query':q});self.assertEqual(status,200,raw);record=json.loads(raw);self.assertEqual(record['record']['result']['selected'],1)
                status,raw=post('process-download',{**a,'process':record['id']});self.assertEqual(status,200);self.assertEqual(raw,encode(record['record']));payload=base64.b64encode(raw).decode()
                status,restored=post('process-restore',{**a,'record':payload});self.assertEqual(status,200,restored);settings=json.loads(restored);self.assertEqual(settings,{**q,'acknowledged':False});self.assertEqual(post('process',{**a,'query':settings})[0],400)
                status,raw=post('process-restore',{'session':self.session,'id':key,'record':payload});self.assertEqual(status,400);self.assertIn(b'different study, plan or algorithm',raw)
                status,raw=post('process',{**a,'query':{**settings,'acknowledged':True}});self.assertEqual(status,200,raw);self.assertEqual(json.loads(raw)['record'],record['record'])
            finally:s.shutdown();t.join(timeout=5)
        self.assertEqual(self.w.total_accountings,before+2);self.assertEqual(self.w.total_processes,processes)

    def test_accounting_limits_do_not_consume_or_weaken_process_limits(self):
        before=(self.w.total_accountings,self.w.total_processes)
        try:
            self.w.total_accountings=MAX_ACCOUNTINGS
            with self.assertRaisesRegex(ValueError,'Accounting review limit'):self.w.process(self.session,self.key,self.query())
            self.w.total_processes=MAX_PROCESSES
            with self.assertRaisesRegex(ValueError,'Process review limit'):self.w.process(self.session,self.key,self.portfolio())
        finally:self.w.total_accountings,self.w.total_processes=before
