"""Hand-balanced references and strict AD boundaries, including installed SDK."""
import copy
import json
from pathlib import Path
import math
import unittest
from openenviro.anaerobic_digestion import calculate_anaerobic_digestion
from openenviro.ad_mrf_link import calculate_ad_from_mrf
from openenviro.ad_record import make_ad_record, replay_ad_record, parse_ad_json, compare_ad_values
from openenviro.errors import ValidationError
ROOT=Path(__file__).resolve().parents[3]
VECTORS=json.loads((ROOT/'docs/models/ad-reference-vectors.json').read_text(encoding='utf-8'))['vectors']

def base():return copy.deepcopy(VECTORS[0]['input'])
def linked():return copy.deepcopy(VECTORS[2]['input'])

class AdTests(unittest.TestCase):
    def close(self,a,b):self.assertTrue(math.isfinite(a) and math.isclose(a,b,abs_tol=1e-7,rel_tol=1e-10),(a,b))
    def test_references(self):
        for v in VECTORS:
            before=copy.deepcopy(v['input']);r=make_ad_record(v['operation'],v['input'])
            for path,e in v['expected'].items():
                x=r['result']
                for key in path.split('.'):x=x[int(key)] if type(x) is list else x[key]
                self.close(x,e)
            self.assertEqual(before,v['input']);self.assertEqual(replay_ad_record(r)['status'],'REPLAY_VERIFIED')
    def test_zero(self):
        a=base();a['feeds'][0]['wetKgPerDay']=0;r=calculate_anaerobic_digestion(a)
        self.assertEqual(r['reactor']['workingVolumeM3'],0);self.assertIsNone(r['reactor']['achievedHrtDays']);self.assertIsNone(r['gas']['methaneFraction']);self.assertIsNone(r['gas']['actualMethaneNm3PerKgVs'])
    def test_no_conversion(self):
        a=base();a['feeds'][0]['conversionFraction']=0;r=calculate_anaerobic_digestion(a)
        self.assertGreater(r['gas']['theoreticalMethaneNm3PerDay'],0);self.assertEqual(r['gas']['methaneNm3PerDay'],0);self.close(r['digestate']['wetKgPerDay'],10000)
    def test_hrt_governs(self):
        a=base();a['minHrtDays']=100;r=calculate_anaerobic_digestion(a);self.close(r['reactor']['workingVolumeM3'],1000);self.close(r['reactor']['achievedHrtDays'],100)
    def test_heat_scenario(self):
        a=base();cold=calculate_anaerobic_digestion(a);a.update(regime='THERMOPHILIC',reactorTempC=55);hot=calculate_anaerobic_digestion(a);self.close(hot['energy']['sensibleHeatKwhPerDay']-cold['energy']['sensibleHeatKwhPerDay'],10000*4.18*20/3600);self.close(hot['gas']['methaneNm3PerDay'],cold['gas']['methaneNm3PerDay'])
    def test_digester_and_digester_split(self):
        r=calculate_anaerobic_digestion(VECTORS[1]['input']);d=r['digestate'];self.close(d['cake']['wetKgPerDay']+d['liquid']['wetKgPerDay'],d['wetKgPerDay']);self.close(d['cake']['ammoniaEquivalentKgPerDay']+d['liquid']['ammoniaEquivalentKgPerDay'],d['retainedAmmoniaEquivalentKgPerDay']);self.close(d['cake']['freeWaterKgPerDay']+d['liquid']['freeWaterKgPerDay'],d['freeWaterKgPerDay'])
    def test_methane_routing(self):
        a=base();a.update(chpFractionOfCaptured=.4,flareFractionOfCaptured=.3)
        for f in [0,.5,1]:
            a['gasCaptureFraction']=f;r=calculate_anaerobic_digestion(a);g=r['methaneManagement'];self.close(g['chpOxidizedNm3PerDay']+g['flareOxidizedNm3PerDay']+g['emittedNm3PerDay']+g['otherCapturedNm3PerDay'],r['gas']['methaneNm3PerDay']);self.close(g['otherCapturedNm3PerDay'],g['capturedNm3PerDay']*.3)
    def test_link_zero(self):
        a=linked();a['declarations'][0]['routeFraction']=0;r=calculate_ad_from_mrf(a);self.assertEqual(r['result']['gas']['methaneNm3PerDay'],0);self.close(r['allocations'][0]['remainingWetKgPerDay'],7500)
    def test_link_invalid(self):
        for key,val in [('streamKey','unknown'),('declarations',[])]:
            a=linked();a[key]=val
            with self.assertRaises(ValidationError):calculate_ad_from_mrf(a)
        for key,val in [('id','wrong'),('routeFraction',1.1),('substrate',{'C':.55,'H':.08,'O':.37,'N':0,'S':0})]:
            a=linked();a['declarations'][0][key]=val
            with self.assertRaises(ValidationError):calculate_ad_from_mrf(a)
        a=linked();c=a['process']['components'][0];c['remainingDryMass']=c['dryMass'];c['biodegradableDryMass']=0
        with self.assertRaises(ValidationError):calculate_ad_from_mrf(a)
    def test_parse(self):
        for s in ['{"x":1,"x":2}','{"x":1,"\\u0078":2}','1e999','NaN','01','{"a":1,}','[1,]','{"x":true}junk','['*42+']'*42,' '*524289]:
            with self.subTest(s=s[:30]),self.assertRaises(ValidationError):parse_ad_json(s)
        self.assertEqual(parse_ad_json('{"__proto__":1}'),{'__proto__':1})
    def test_replay_tamper(self):
        for field,val in [('modelFingerprint','bad'),('schemaVersion','bad'),('extra',0)]:
            r=make_ad_record('calculate',base());r[field]=val
            with self.assertRaises(ValidationError):replay_ad_record(r)
        r=make_ad_record('calculate',base());r['result']['gas']['methaneNm3PerDay']+=1
        with self.assertRaises(ValidationError):replay_ad_record(r)
        with self.assertRaises(ValidationError):compare_ad_values(1,True)

# Individual boundary cases are independently counted by unittest.
def invalid_global(field,value):
    def run(self):
        a=base();a[field]=value
        with self.assertRaises(ValidationError):calculate_anaerobic_digestion(a)
    return run
for _name,_value in [('addedWaterKgPerDay',-1),('slurryDensityKgPerM3',0),('minHrtDays',0),('maxOlrKgVsPerM3Day',0),('workingVolumeFraction',0),('reactorTempC',55),('gasCaptureFraction',1.1),('flareFractionOfCaptured',.5),('chpHeatEfficiency',.9),('heatLossKwhPerDay',-1),('auxElectricKwhPerDay',-1),('methaneLhvKwhPerNm3',0),('minHrtDays',None),('gasCaptureFraction',True),('addedWaterKgPerDay','0'),('heatLossKwhPerDay',float('inf')),('unexpected',0),('feeds',[])]:
    setattr(AdTests,'test_invalid_global_'+_name+'_'+str(_value).replace('.','_'),invalid_global(_name,_value))
def invalid_feed(field,value):
    def run(self):
        a=base();a['feeds'][0][field]=value
        with self.assertRaises(ValidationError):calculate_anaerobic_digestion(a)
    return run
for _name,_value in [('wetKgPerDay',-1),('totalSolidsFraction',2),('volatileFractionOfSolids',1.01),('conversionFraction',-.1),('degradableFractionOfVs',1.01),('substrate',{'C':0,'H':0,'O':1,'N':0,'S':0}),('substrate',{'C':.01,'H':.99,'O':0,'N':0,'S':0}),('wetKgPerDay',1e-200),('id',''),('source',{'kind':'SYNTHETIC','citation':''})]:
    setattr(AdTests,'test_invalid_feed_'+_name+'_'+str(_value).replace('.','_'),invalid_feed(_name,_value))
