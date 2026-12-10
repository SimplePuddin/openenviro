import copy
import json
import unittest
from openenviro import FACILITY_NETWORK_VERSION, ValidationError, validate_facility_network, make_thermal_facility_network, make_thermal_record

SRC = dict(kind='SYNTHETIC', citation='Hand-calculated teaching fixture; not field data.')


def port(i, kg):
    return dict(id=i, kgPerDay=kg)


def node(i, kind, kg, outputs, cap=None):
    return dict(id=i, kind=kind, externalKgPerDay=kg, externalStreamId=i+'-external' if kg else None, externalSource=SRC if kg else None, maxIncomingKgPerDay=cap, capacitySource=SRC if cap is not None else None, outputs=outputs, source=SRC)


def route(n, p, target, kg):
    return dict(fromNode=n, fromPort=p, toNode=target, kgPerDay=kg)


def fixture():
    return copy.deepcopy(dict(schemaVersion=FACILITY_NETWORK_VERSION, nodes=[node('feed','source',1000,[port('waste',1000)]),node('sort','facility',100,[port('recovery',500),port('residue',300)],700),node('finish','facility',0,[port('solid',200),port('other',100)],300),node('market','sink',0,[]),node('landfill','sink',0,[]),node('other','sink',0,[])], routes=[route('feed','waste','sort',700),route('feed','waste','landfill',300),route('sort','recovery','market',500),route('sort','residue','finish',300),route('finish','solid','landfill',200),route('finish','other','other',100)]))


class FacilityNetworkTests(unittest.TestCase):
    def test_independent_mass_ledger_and_order(self):
        data = fixture(); before = copy.deepcopy(data); r = validate_facility_network(data)
        self.assertEqual((r['externalKgPerDay'],r['terminalKgPerDay'],r['residualKgPerDay']), (1100,1100,0))
        self.assertEqual(r['order'], ['feed','sort','finish','landfill','market','other'])
        rows = {n['id']: n for n in r['nodes']}
        self.assertEqual(rows['sort']['receivedKgPerDay'],700); self.assertEqual(rows['sort']['outputKgPerDay'],800)
        self.assertEqual([rows[i]['terminalKgPerDay'] for i in ('landfill','market','other')],[500,500,100]); self.assertEqual(data,before)
        data['nodes'].reverse(); data['routes'].reverse()
        for n in data['nodes']: n['outputs'].reverse()
        self.assertEqual(validate_facility_network(data),r)

    def test_adversarial_changes(self):
        changes = {
            'oversplit':lambda n:n['routes'][0].update(kgPerDay=701), 'undersplit':lambda n:n['routes'][0].update(kgPerDay=699),
            'duplicate route':lambda n:n['routes'].append(n['routes'][0]), 'unknown port':lambda n:n['routes'][0].update(fromPort='missing'),
            'unknown node':lambda n:n['routes'][0].update(toNode='missing'), 'incoming source':lambda n:n['routes'][5].update(toNode='feed'),
            'unrouted zero':lambda n:n['nodes'][1]['outputs'].append(port('zero',0)), 'duplicate port':lambda n:n['nodes'][1]['outputs'].append(port('recovery',0)),
            'duplicate node':lambda n:n['nodes'].append(n['nodes'][1]), 'duplicate stream':lambda n:n['nodes'][1].update(externalStreamId=n['nodes'][0]['externalStreamId']),
            'missing external ID':lambda n:n['nodes'][1].update(externalStreamId=None), 'missing provenance':lambda n:n['nodes'][1].update(externalSource=None),
            'capacity exceeded':lambda n:n['nodes'][1].update(maxIncomingKgPerDay=699), 'capacity source missing':lambda n:n['nodes'][1].update(capacitySource=None),
            'node balance':lambda n:n['nodes'][1].update(externalKgPerDay=99), 'nan':lambda n:n['routes'][0].update(kgPerDay=float('nan')),
            'negative':lambda n:n['routes'][0].update(kgPerDay=-1), 'bool':lambda n:n['routes'][0].update(kgPerDay=True),
            'nonfinite':lambda n:n['nodes'][0].update(externalKgPerDay=float('inf')), 'extra field':lambda n:n['nodes'][0].update(unexpected=True),
            'terminal external mass':lambda n:n['nodes'][3].update(externalKgPerDay=1,externalStreamId='extra',externalSource=SRC),
            'bad citation':lambda n:n['nodes'][1].update(source=dict(kind='ASSUMPTION',citation='\n')), 'disconnected sink':lambda n:n['nodes'].append(node('unlinked','sink',0,[])),
            'bounds':lambda n:n.update(routes=[n['routes'][0]]*513), 'unsafe id':lambda n:n['nodes'][0].update(id='../outside'),
            'newline ID':lambda n:n['nodes'][0].update(id='feed\n'),
            'unicode blank source':lambda n:n['nodes'][1].update(source=dict(kind='SYNTHETIC',citation='\u0085\ufeff')),
            'wrong schema':lambda n:n.update(schemaVersion='future'),
        }
        for name, mutate in changes.items():
            with self.subTest(name=name):
                n=fixture(); mutate(n)
                with self.assertRaises(ValidationError): validate_facility_network(n)

    def test_cycle_zero_and_zero_capacity(self):
        n=fixture(); n['nodes'][2]['outputs'].append(port('loop',0)); n['routes'].append(route('finish','loop','sort',0))
        with self.assertRaisesRegex(ValidationError,'Cycle'): validate_facility_network(n)
        n=dict(schemaVersion=FACILITY_NETWORK_VERSION,nodes=[node('feed','source',0,[port('zero',0)]),node('plant','facility',0,[port('zero',0)],0),node('sink','sink',0,[])],routes=[route('feed','zero','plant',0),route('plant','zero','sink',0)])
        self.assertEqual(validate_facility_network(n)['terminalKgPerDay'],0)

    def test_thermal_reference_cases(self):
        # Existing self-contained reference fixtures also run against the installed wheel.
        from test_thermal_conversion import VECTORS
        for v in VECTORS['vectors']:
            with self.subTest(id=v['id']):
                r=make_thermal_record(v['operation'],v['input']); t=r['result']['throughput']
                d={p:'out-'+p for p in r['result']['products']}; d['bypass']='out-bypass'
                result=make_thermal_facility_network(json.dumps(r),d); ledger=result['ledger']; rows={n['id']:n for n in ledger['nodes']}
                self.assertEqual(result['authenticity'],'NOT_ESTABLISHED'); self.assertEqual(result['modelFingerprint'],r['modelFingerprint'])
                self.assertAlmostEqual(ledger['externalKgPerDay'],t['requestedWetKgPerDay']+t['agentKgPerDay'],places=7)
                self.assertAlmostEqual(ledger['terminalKgPerDay'],t['requestedWetKgPerDay']+t['agentKgPerDay'],places=7)
                self.assertAlmostEqual(rows['thermal']['receivedKgPerDay'],t['processedWetKgPerDay'],places=7)
                self.assertAlmostEqual(rows['out-bypass']['terminalKgPerDay'],t['bypassWetKgPerDay'],places=7)
                self.assertAlmostEqual(rows['thermal']['externalKgPerDay'],t['agentKgPerDay'],places=7)
                self.assertEqual(next(n for n in result['network']['nodes'] if n['id']=='thermal')['capacitySource'],r['input']['operation']['source'])
                for p, product in r['result']['products'].items(): self.assertAlmostEqual(rows['out-'+p]['terminalKgPerDay'],product['massKgPerDay'],places=7)
                self.assertEqual(validate_facility_network(result['network']),ledger)
                merged=make_thermal_facility_network(json.dumps(r),{p:'terminal' for p in d})
                self.assertAlmostEqual(merged['ledger']['terminalKgPerDay'],ledger['terminalKgPerDay'],places=7)
                with self.assertRaises(ValidationError): make_thermal_facility_network(json.dumps(r),dict(d,bypass='feed'))
                with self.assertRaises(ValidationError): make_thermal_facility_network(json.dumps(r),{k:v for k,v in d.items() if k!='bypass'})
                r['result']['mass']['inputKgPerDay']+=1
                with self.assertRaises(ValidationError): make_thermal_facility_network(json.dumps(r),d)


if __name__=='__main__': unittest.main()
