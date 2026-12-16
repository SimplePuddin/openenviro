"""Declared yield and joint allocation oracles on a fresh issued study."""
from copy import deepcopy
from math import fsum
import json, threading, base64
from tempfile import TemporaryDirectory
from http.client import HTTPConnection
import unittest
from workspace import Workspace, server, encode
from bounds import sha
from example import fixture
import process_review as bio
import thermal_review as wte
import conversion_review as conv
import portfolio_review as port

class PortfolioTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp=TemporaryDirectory();cls.addClassCleanup(cls.tmp.cleanup)
        cls.raw,r,c=fixture();cls.w=Workspace(cls.tmp.name);cls.c=c
        opened=cls.w.opened(cls.raw,c['archive'],json.loads(r));cls.session=opened['session'];rr=deepcopy(opened['review']);rr['acknowledged']=True
        cls.base=cls.w.calculate(cls.session,rr);cls.key=cls.base['id'];cls.parent,cls.binding,_=cls.w.decision_parent(cls.session,cls.key)
        cls.bundle=cls.w.download(cls.session,cls.key,'bundle')[0]
    def route(self,tech,share=.25,cap=20):
        settings={**bio.examples(),'wte':wte.example(),**conv.examples()}[tech]
        return dict(plan=self.parent['plans'][0]['id'],material='Food',technology=tech,fraction=share,capacityTDay=cap,source='Explicit synthetic teaching inputs',settings=settings,acknowledged=True)
    def portfolio(self,techs=('compost','ad','wte','pyrolysis','gasification'),share=.2,cap=10):
        routes=[self.route(t,share,cap) for t in techs]
        return dict(technology='portfolio',plan=routes[0]['plan'],routes=routes,capacities=dict.fromkeys(port.CAPACITIES,1000),fates={k:dict(treatment=.25 if t else 0,disposal=.25 if d else 0) for k,_,t,d in port.stream_specs(routes)},source='Synthetic outlet accounting envelopes, no site acceptance',acknowledged=True)
    def calc(self,q):return port.evaluate(self.parent,self.binding,q)
    def convert(self,q):return conv.evaluate(self.parent,self.binding,q)
    def test_pyrolysis_independent_element_and_energy_oracle(self):
        r=self.convert(self.route('pyrolysis'));z=r['result']['totals'];m=20*365*25
        self.assertEqual(z['processedT'],m)
        for k,v in {'charT':.1594,'organicCondensateT':.0863,'noncondensableGasT':.0683,'aqueousT':.686}.items():self.assertAlmostEqual(z[k],m*v)
        self.assertAlmostEqual(z['productChemicalKWh'],m*1000*6/3.6,places=4);self.assertAlmostEqual(z['feedChemicalKWh'],m*1000*8/3.6,places=4);self.assertAlmostEqual(z['deliveredHeatKWh'],m*1000/3.6,places=4);self.assertAlmostEqual(z['importedElectricKWh'],m*40);self.assertEqual(z['agentT'],0)
        for k,v in {'C':.18,'N':.01,'S':.0008,'Cl':.0012,'ash':.044}.items():self.assertAlmostEqual(z['input_'+k+'T'],m*v);self.assertAlmostEqual(z['output_'+k+'T'],m*v)
        for a in r['result']['annual']:self.assertAlmostEqual(a['processedT'],20*365);self.assertAlmostEqual(a['processedT'],sum(a[k+'T'] for k in conv.PRODUCTS['pyrolysis']))
    def test_gasification_independent_agent_species_mass_oracle(self):
        z=self.convert(self.route('gasification'))['result']['totals'];m=20*365*25
        self.assertEqual(z['processedT'],m)
        for k,v in {'agentT':.25,'rawGasT':.326,'oxygenT':.05,'nitrogenT':.1,'steamT':.1,'rawGas_COT':.08,'rawGas_H2T':.006,'input_NT':.11,'input_ashT':.044}.items():self.assertAlmostEqual(z[k],m*v)
        self.assertAlmostEqual(fsum(z[n+'T'] for n in conv.PRODUCTS['gasification']),m*1.25);self.assertAlmostEqual(z['productChemicalKWh'],m*1000*5/3.6,places=4)
    def test_conversion_rejects_missing_nonfinite_and_excess_yields(self):
        for tech,key,value,reason in [('pyrolysis','char_C',.2,'conservation'),('pyrolysis','char_energy',100,'chemical energy'),('gasification','oxygenKgPerKgWetFeed',3,'substoichiometric'),('gasification','rawGas_CO',0,'conservation'),('gasification','ashDryFraction',.2,'CHONSCl'),('pyrolysis','char_C',float('nan'),'non-finite')]:
            q=self.route(tech);q['settings'][key]=value
            with self.assertRaisesRegex(ValueError,reason):self.convert(q)
        q=self.route('pyrolysis');q['settings'].pop('char_C')
        with self.assertRaisesRegex(ValueError,'Expected exactly'):self.convert(q)
        for edits in (dict(acknowledged=False),dict(source=''),dict(source='api-key: secret'),dict(capacityTDay=True)):
            q=self.route('pyrolysis');q.update(edits)
            with self.assertRaises(ValueError):self.convert(q)
    def test_conversion_restore_is_query_only_and_source_bound(self):
        q=self.route('gasification');r=self.convert(q);self.assertEqual(conv.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False});r['result']['totals']['rawGasT']=0
        with self.assertRaisesRegex(ValueError,'checksum'):conv.restore(encode(r),self.parent,self.binding)
        r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'});self.assertEqual(conv.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False})
        r['source']['reviewSha256']='0'*64;r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'})
        with self.assertRaisesRegex(ValueError,'different study'):conv.restore(encode(r),self.parent,self.binding)
    def test_five_routes_exclusive_common_feed_and_closure(self):
        q=self.portfolio();before=encode(self.parent);r=self.calc(q)['result'];z=r['totals'];m=10*365*25
        self.assertEqual(len(r['annual']),25);self.assertEqual(z['routes'],dict.fromkeys(port.ENGINES,m));self.assertEqual(z['processedT'],5*m);self.assertAlmostEqual(z['baselineResidualT'],sum(91250*1.01**i-240*.35*365 for i in range(25)))
        self.assertAlmostEqual(z['rawResidualT'],z['baselineResidualT']-5*m)
        for i,a in enumerate(r['annual']):
            self.assertAlmostEqual(a['materialRemainingT']['Food'],91250*1.01**i*.35-5*10*365);self.assertAlmostEqual(a['rawResidualT'],a['baselineResidualT']-5*10*365)
            self.assertAlmostEqual(a['baselineResidualT']+a['externalInputsT'],a['treatmentT']+a['disposalT']+a['unresolvedT']+a['boundaryOtherT'])
            for k,x in a['outlets'].items():self.assertAlmostEqual(x['massT'],x['treatmentT']+x['disposalT']+x['unresolvedT']);self.assertAlmostEqual(x['treatmentT'],x['massT']*q['fates'][k]['treatment']);self.assertAlmostEqual(x['disposalT'],x['massT']*q['fates'][k]['disposal'])
        self.assertAlmostEqual(z['outlets']['compost.product']['massT'],m*.4*.7/.6);self.assertAlmostEqual(z['outlets']['pyrolysis.char']['massT'],m*.1594);self.assertAlmostEqual(z['outlets']['gasification.rawGas']['massT'],m*.326)
        self.assertEqual(encode(self.parent),before);self.assertEqual(self.w.raw,self.raw);self.assertEqual(self.w.c['archive'],self.c['archive']);self.assertFalse(r['baselineChanged']);self.assertFalse(r['projectWritten'])
    def test_portfolio_rejects_overlapping_request_and_duplicate_facilities(self):
        q=self.portfolio();q['routes'][0]['fraction']=.2000001
        with self.assertRaisesRegex(ValueError,'shares exceed'):self.calc(q)
        q=self.portfolio(('compost','ad'),.5);q['routes'][1]=deepcopy(q['routes'][0])
        with self.assertRaisesRegex(ValueError,'one separately sized'):self.calc(q)
        q=self.portfolio(('compost','ad'),.5);q['routes'][1]['plan']='0'*64
        with self.assertRaisesRegex(ValueError,'same issued plan'):self.calc(q)
    def test_portfolio_shared_capacity_refuses_joint_overrun(self):
        q=self.portfolio(('compost','ad'),.5,20);peak=self.calc(q)['result']['peakCapacityUseTDay']['solidTreatment'];self.assertGreater(peak,0)
        q['capacities']['solidTreatment']=peak-.01
        for tech in ('compost','ad'):
            one=self.portfolio((tech,),.5,20);one['capacities']['solidTreatment']=peak-.01;self.calc(one)
        with self.assertRaisesRegex(ValueError,'Shared capacity exceeded: solidTreatment'):self.calc(q)
        q['capacities']['solidTreatment']=peak;self.calc(q)
    def test_portfolio_explicit_fates_and_zero_capacity_unresolved(self):
        q=self.portfolio(('pyrolysis','gasification'),.5,20);q['capacities']=dict.fromkeys(port.CAPACITIES,0);q['fates']={k:dict(treatment=0,disposal=0) for k in q['fates']};z=self.calc(q)['result']['totals'];self.assertEqual(z['treatmentT'],0);self.assertEqual(z['disposalT'],0);self.assertAlmostEqual(z['unresolvedT'],z['baselineResidualT']+z['externalInputsT']);q['fates']['gasification.rawGas']['disposal']=.1
        with self.assertRaisesRegex(ValueError,'Unsupported destination'):self.calc(q)
        q['fates']['gasification.rawGas']['disposal']=0;q['fates']['pyrolysis.char'].update(treatment=.6,disposal=.5)
        with self.assertRaisesRegex(ValueError,'Fate shares exceed'):self.calc(q)
    def test_portfolio_missing_fields_consent_and_stale_parent(self):
        for key in ('capacities','fates','source'):
            q=self.portfolio();del q[key]
            with self.assertRaises(ValueError):self.calc(q)
        q=self.portfolio();q['acknowledged']=False
        with self.assertRaisesRegex(ValueError,'acknowledgement'):self.calc(q)
        q=self.portfolio();q['routes'][0]['acknowledged']=False
        with self.assertRaisesRegex(ValueError,'acknowledgement'):self.calc(q)
        q=self.portfolio();q['fates'].pop('rawResidual')
        with self.assertRaisesRegex(ValueError,'Expected exactly'):self.calc(q)
        with self.assertRaisesRegex(ValueError,'stale'):self.w.process(self.session+1,self.key,self.portfolio())
    def test_portfolio_actual_http_download_restore_and_replay(self):
        q=self.portfolio(('compost','gasification'),.5,20)
        with server(self.tmp.name) as s:
            s.workspace=self.w;t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
            good={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
            def post(path,body,headers=good):
                c=HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                try:c.request('POST','/api/'+path,body=encode(body),headers=headers);r=c.getresponse();return r.status,r.read()
                finally:c.close()
            a={'session':self.session,'id':self.key}
            try:
                self.assertEqual(post('process',{**a,'query':q},dict(good,Origin='https://elsewhere.example'))[0],403)
                status,raw=post('process',{**a,'query':q});self.assertEqual(status,200,raw);record=json.loads(raw);self.assertEqual(record['record']['result']['status'],'CAPACITY_SCREENING')
                status,raw=post('process-download',{**a,'process':record['id']});self.assertEqual(status,200);self.assertEqual(raw,encode(record['record']))
                status,settings=post('process-restore',{**a,'record':base64.b64encode(raw).decode()});self.assertEqual(status,200,settings);self.assertEqual(json.loads(settings),{**q,'acknowledged':False});self.assertEqual(post('process',{**a,'query':json.loads(settings)})[0],400)
                self.assertEqual(post('process',{**a,'query':q})[0],200)
            finally:s.shutdown();t.join(timeout=5)
    def test_portfolio_record_tamper_and_result_not_trusted(self):
        q=self.portfolio();r=self.calc(q);self.assertEqual(port.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False});r['result']['totals']['rawResidualT']=0
        with self.assertRaisesRegex(ValueError,'checksum'):port.restore(encode(r),self.parent,self.binding)
        r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'});self.assertEqual(port.restore(encode(r),self.parent,self.binding),{**q,'acknowledged':False})
        r['source']['routes'][0]['algorithm']='foreign';r['sha256']=sha({k:v for k,v in r.items() if k!='sha256'})
        with self.assertRaisesRegex(ValueError,'different study'):port.restore(encode(r),self.parent,self.binding)
    def test_capacity_bypass_and_annual_source_balance(self):
        q=self.portfolio(('compost','ad'),.5,10);q['routes'][0]['fraction']=.1;z=self.calc(q)['result'];self.assertAlmostEqual(z['totals']['routes']['compost'],sum(min(91250*1.01**i*.35*.1,3650) for i in range(25)));self.assertEqual(z['totals']['routes']['ad'],10*365*25)
        for a in z['annual']:self.assertGreaterEqual(a['routes']['ad']['capacityBypassT'],0);self.assertAlmostEqual(a['routes']['compost']['feedDryT']+a['routes']['compost']['feedWaterT'],a['routes']['compost']['processedT'])

    def test_changed_study_http_rejects_portfolio_and_both_conversions_before_plan_lookup(self):
        # Reproduce the browser sequence: export from an issued study, change the
        # sorting price, calculate a fresh study, then import against that study.
        records=[self.convert(self.route(t)) for t in ('pyrolysis','gasification')]
        records.append(self.calc(self.portfolio(('compost','gasification'),.5,20)))
        review=json.loads(fixture()[1]);review['sortProcessEURt']=12;review['acknowledged']=True
        newer=self.w.calculate(self.session,review);key=newer['id']
        parent,b,_=self.w.decision_parent(self.session,key)
        self.assertNotEqual(parent['binding'],self.parent['binding'])
        self.assertNotEqual(b['reviewSha256'],self.binding['reviewSha256'])
        self.assertTrue(all(r['query']['plan'] not in {p['id'] for p in parent['plans']} for r in records))
        before=(encode(parent),encode(self.parent),self.w.raw,self.w.total_processes)
        with server(self.tmp.name) as s:
            s.workspace=self.w;t=threading.Thread(target=s.serve_forever,daemon=True);t.start()
            try:
                headers={'Host':s.host,'Origin':'http://'+s.host,'X-OpenEnviro-Session':s.token,'Content-Type':'application/json'}
                for r in records:
                    with self.subTest(schema=r['schema'],technology=r['query']['technology']):
                        payload=base64.b64encode(encode(r)).decode()
                        def restore(study):
                            c=HTTPConnection('127.0.0.1',s.server_port,timeout=60)
                            try:
                                c.request('POST','/api/process-restore',body=encode(dict(session=self.session,id=study,record=payload)),headers=headers)
                                response=c.getresponse();return response.status,response.read()
                            finally:c.close()
                        status,raw=restore(key);self.assertEqual(status,400,raw)
                        self.assertIn(b'different study, plan or algorithm',raw)
                        status,raw=restore(self.key);self.assertEqual(status,200,raw)
                        self.assertEqual(json.loads(raw),{**r['query'],'acknowledged':False})
            finally:s.shutdown();t.join(timeout=5)
        self.assertEqual((encode(parent),encode(self.parent),self.w.raw,self.w.total_processes),before)

    def test_same_study_missing_plan_and_material_refused_before_source_lookup(self):
        for engine,record in [(conv,self.convert(self.route('pyrolysis'))),(port,self.calc(self.portfolio(('compost','gasification'),.5,20)))]:
            with self.subTest(schema=record['schema']):
                altered=deepcopy(record);q=altered['query'];q['plan']='0'*64;altered['source']['plan']=q['plan']
                for route in q.get('routes',[]):route['plan']=q['plan']
                altered['sha256']=sha({k:v for k,v in altered.items() if k!='sha256'})
                with self.assertRaisesRegex(ValueError,'different study, plan or algorithm'):
                    engine.restore(encode(altered),self.parent,self.binding)
                altered=deepcopy(record);q=altered['query'];target=q.get('routes',[q])[0];target['material']='MissingMaterial'
                altered['sha256']=sha({k:v for k,v in altered.items() if k!='sha256'})
                with self.assertRaisesRegex(ValueError,'different study, plan or algorithm'):
                    engine.restore(encode(altered),self.parent,self.binding)
