"""Independent fixed-design schedule and physical/HTTP replay regressions."""
from copy import deepcopy
from tempfile import TemporaryDirectory
from http.client import HTTPConnection
from math import fsum
from types import SimpleNamespace
from unittest.mock import patch
import base64, json, threading, unittest, subprocess, sys
from pathlib import Path
from workspace import Workspace, server, encode, MAX_PLANNERS
from example import fixture
from bounds import sha
import portfolio_review as port
import portfolio_planner as pp
import process_review as bio
import thermal_review as wte
import conversion_review as conv


class PlannerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=TemporaryDirectory();cls.addClassCleanup(cls.tmp.cleanup)
        raw,review,c=fixture();cls.w=Workspace(cls.tmp.name)
        opened=cls.w.opened(raw,c['archive'],json.loads(review));cls.session=opened['session'];r=opened['review'];r['acknowledged']=True
        cls.key=cls.w.calculate(cls.session,r)['id'];cls.parent,cls.binding,_=cls.w.decision_parent(cls.session,cls.key)
        cls.start=cls.parent['years'][0]['year'];cls.end=cls.parent['years'][-1]['year'];cls.rate=cls.parent['files']['network.json']['network']['realDiscount']
    def query(self,techs=('compost',),cap=20):
        plan=self.parent['plans'][0]['id'];settings={**bio.examples(),'wte':wte.example(),**conv.examples()}
        routes=[dict(technology=k,plan=plan,material='Food',fraction=1/len(techs),capacityTDay=cap,source='Explicit synthetic teaching input',settings=deepcopy(settings[k]),acknowledged=True) for k in techs]
        t=dict(technology='portfolio',plan=plan,routes=routes,capacities=dict.fromkeys(port.CAPACITIES,1000),fates={name:dict(treatment=float(bool(t)),disposal=float(bool(d and not t))) for name,_,t,d in port.stream_specs(routes)},source='Synthetic receiving envelopes',acknowledged=True)
        return dict(technology='portfolio-planner',template=t,priceYear=self.binding['priceYear'],source='Synthetic price and climate factors',boundary='Declared residual subsystem only; no market, revenue or avoided burden',routes={k:dict(capitalEUR=100000,capitalKgCO2e=20000,fixedEURYear=5000,variableEURt=10,otherKgCO2eT=5,inboundKm=0) for k in techs},destinations={k:dict(feeEURt=0,kgCO2eT=0,loadedKm=0) for k in port.CAPACITIES},objective='grossCost',limits={'processed':cap*365},investment={k:dict(earliestYear=self.start,latestYear=self.end,lifeYears=10,replacementEUR=50000,replacementKgCO2e=5000) for k in techs},acknowledged=True)
    def calc(self,q):return pp.evaluate(self.parent,self.binding,q)['result']
    def test_optimal_late_commission_independent_discount_oracle(self):
        q=self.query();before=encode(self.parent);r=self.calc(q);self.assertEqual(r['status'],'OPTIMAL_DECLARED_MODEL');p=r['plan'];self.assertEqual(p['commissioned'],{'compost':self.end});self.assertAlmostEqual(p['metrics']['processed'],7300);self.assertAlmostEqual(p['metrics']['grossCost'],100000/(1+self.rate)**24+(5000+73000)/(1+self.rate)**25,places=5);self.assertAlmostEqual(p['metrics']['climate'],20000+7300*5);self.assertTrue(all(a['processedT']==0 for a in p['annual'][:-1]));self.assertEqual(encode(self.parent),before)
    def test_replacements_start_year_and_full_capacity(self):
        q=self.query();q['investment']['compost']['latestYear']=self.start;q['limits']['processed']=7300*25;p=self.calc(q)['plan'];a=p['annual'];self.assertEqual([i for i,r in enumerate(a) if r['replacementEUR']],[10,20]);self.assertEqual([i for i,r in enumerate(a) if r['capitalEUR']],[0]);self.assertAlmostEqual(p['metrics']['grossCost'],100000+sum(50000/(1+self.rate)**i for i in (10,20))+sum(78000/(1+self.rate)**i for i in range(1,26)),places=5);self.assertAlmostEqual(p['metrics']['climate'],20000+10000+5*7300*25);self.assertTrue(all(r['processedT']==7300 for r in a))
    def test_five_technologies_common_feed_and_actual_replay(self):
        q=self.query(tuple(port.ENGINES),10);q['limits']['processed']=5*10*365;q['template']['routes'][2]['settings']['fossilCarbonFraction']=.3
        for v in q['investment'].values():v['earliestYear']=v['latestYear']=self.end
        p=self.calc(q)['plan'];a=p['annual'][-1];self.assertEqual(p['commissioned'],dict.fromkeys(port.ENGINES,self.end));self.assertAlmostEqual(a['processedT'],18250);self.assertEqual(set(a['flowsT']),set(port.ENGINES))
        for k in port.ENGINES:self.assertAlmostEqual(a['flowsT'][k],3650)
        self.assertAlmostEqual(a['outletsT']['compost.product'],3650*.4*.7/.6);self.assertAlmostEqual(a['outletsT']['pyrolysis.char'],3650*.1594);self.assertAlmostEqual(a['outletsT']['gasification.rawGas'],3650*.326);self.assertGreater(a['fossilWtEKgCO2'],0);self.assertAlmostEqual(a['baselineResidualT']+a['externalT'],fsum(a['receivingT'].values())+a['boundaryOtherT'])
    def test_capacity_and_budget_infeasible_never_issue_plan(self):
        q=self.query();q['limits']['processed']=7300*25+1;r=self.calc(q);self.assertEqual(r['status'],'INFEASIBLE');self.assertIsNone(r['plan']);q=self.query();q['limits']['grossCost']=1;self.assertIsNone(self.calc(q)['plan']);q=self.query();q['template']['capacities']['solidTreatment']=0;self.assertIsNone(self.calc(q)['plan'])
    def test_climate_objective_and_no_build(self):
        q=self.query();q['limits']={};r=self.calc(q)['plan'];self.assertIsNone(r['commissioned']['compost']);self.assertEqual(r['metrics']['processed'],0);q['objective']='climate';q['destinations']['rawDisposal']['kgCO2eT']=100;q['investment']['compost']['replacementKgCO2e']=0
        p=self.calc(q)['plan'];self.assertEqual(p['commissioned']['compost'],self.start);self.assertAlmostEqual(p['metrics']['processed'],7300*25)
        q['limits']['climate']=1;self.assertIsNone(self.calc(q)['plan'])
    def test_joint_material_and_receiving_constraints(self):
        q=self.query(('compost','ad'),100);q['limits']['processed']=fsum(91250*1.01**i*.35 for i in range(25))+1;self.assertIsNone(self.calc(q)['plan'])
        q=self.query(('compost','ad'),10);q['limits']['processed']=7300
        for v in q['investment'].values():v['earliestYear']=v['latestYear']=self.end
        unit=pp.coefficients(self.parent,self.binding,q);a=unit['compost']['masses']['product']*10;b=unit['ad']['masses']['cake']*10
        q['template']['capacities']['solidTreatment']=max(a,b)+min(a,b)/2
        self.assertIsNone(self.calc(q)['plan'])
        q['template']['capacities']['solidTreatment']=a+b+.001;self.assertEqual(self.calc(q)['status'],'OPTIMAL_DECLARED_MODEL')
    def test_nonoptimal_status_never_issues_incumbent(self):
        with patch.object(pp,'milp',return_value=SimpleNamespace(status=1,x=[1],mip_gap=.1)):
            r=self.calc(self.query());self.assertEqual(r['status'],'NONOPTIMAL');self.assertIsNone(r['plan'])
    def test_missing_fates_factor_or_window_refused(self):
        for edit in ('fate','life','price','consent','cost','window'):
            q=self.query()
            if edit=='fate':q['template']['fates']['rawResidual']['disposal']=0
            elif edit=='life':q['investment']['compost']['lifeYears']=0
            elif edit=='price':q['priceYear']=1900
            elif edit=='consent':q['acknowledged']=False
            elif edit=='cost':q['routes']['compost']['capitalEUR']=None
            else:q['investment']['compost']['earliestYear']=self.start-1
            with self.assertRaises(ValueError,msg=edit):self.calc(q)
    def test_restore_only_inputs_stale_before_lookup_and_tamper(self):
        q=self.query();r=pp.evaluate(self.parent,self.binding,q);self.assertEqual(pp.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False});r['result']['plan']['metrics']['grossCost']=0
        with self.assertRaisesRegex(ValueError,'checksum'):pp.restore(encode(r),self.parent,self.binding)
        r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'});self.assertEqual(pp.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False})
        with self.assertRaisesRegex(ValueError,'different study, plan or algorithm'):pp.restore(encode(r),{**self.parent,'binding':'f'*64,'plans':[]},self.binding)
        with self.assertRaisesRegex(ValueError,'different study, plan or algorithm'):pp.restore(encode(r),{**self.parent,'plans':[]},self.binding)
        other=deepcopy(self.parent);other['files']['site.json']['materials']=[]
        with self.assertRaisesRegex(ValueError,'different study, plan or algorithm'):pp.restore(encode(r),other,self.binding)
    def test_evidence_verification_imports_without_solver_site_packages(self):
        script="import sys;sys.path.insert(0,sys.argv[1]);import scientific_studio_evidence;assert 'numpy' not in sys.modules and 'scipy' not in sys.modules"
        p=subprocess.run([sys.executable,'-B','-S','-c',script,str(Path(__file__).resolve().parent)],capture_output=True,timeout=30)
        self.assertEqual(p.returncode,0,p.stderr.decode('utf8','replace'))
    def test_actual_http_download_reopen_changed_study_and_limits(self):
        q=self.query();before=(self.w.total_planners,self.w.total_processes,self.w.total_accountings)
        _,review,_=fixture();rev=json.loads(review);rev['sortProcessEURt']=12;rev['acknowledged']=True;new=self.w.calculate(self.session,rev)['id']
        with server(self.tmp.name) as s:
            s.workspace=self.w;t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
            headers={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
            def post(path,body):
                c=HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                try:c.request('POST','/api/'+path,body=encode(body),headers=headers);r=c.getresponse();return r.status,r.read()
                finally:c.close()
            try:
                a={'session':self.session,'id':self.key};st,raw=post('process',{**a,'query':q});self.assertEqual(st,200,raw);issued=json.loads(raw);st,raw=post('process-download',{**a,'process':issued['id']});self.assertEqual(st,200);self.assertEqual(raw,encode(issued['record']));record=base64.b64encode(raw).decode();st,rest=post('process-restore',{**a,'record':record});self.assertEqual(st,200,rest);restored=json.loads(rest);self.assertFalse(restored['acknowledged']);self.assertEqual(post('process',{**a,'query':restored})[0],400);restored['acknowledged']=True;st,fresh=post('process',{**a,'query':restored});self.assertEqual(st,200,fresh);self.assertEqual(json.loads(fresh)['record']['result'],issued['record']['result']);st,err=post('process-restore',{'session':self.session,'id':new,'record':record});self.assertEqual(st,400);self.assertIn(b'different study, plan or algorithm',err)
            finally:s.shutdown();t.join()
        self.assertEqual((self.w.total_planners,self.w.total_processes,self.w.total_accountings),(before[0]+2,before[1],before[2]))
        old=self.w.total_planners;self.w.total_planners=MAX_PLANNERS
        try:
            with self.assertRaisesRegex(ValueError,'Planner limit'):self.w.process(self.session,self.key,q)
        finally:self.w.total_planners=old
