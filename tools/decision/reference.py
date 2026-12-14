"""Optional external comparison. Reads the separately obtained, pinned SWOLF-Py model wheel.
Run in a separate benchmark environment. Never distribute the wheel with this project.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
from zipfile import ZipFile

import numpy as np
from network import assess, load, require

SHA='edeed56b4979437484c629ccde6d3af215fb0a47604a70630ae060492075366c'


def benchmark(wheel):
    require(hashlib.sha256(wheel.read_bytes()).hexdigest()==SHA,'unexpected external distribution')
    with tempfile.TemporaryDirectory() as tmp, ZipFile(wheel) as z:
        def module(name):
            p=Path(tmp)/(name+'.py')
            p.write_bytes(z.read('swolfpy_processmodels/'+p.name))
            spec=importlib.util.spec_from_file_location(name,p)
            m=importlib.util.module_from_spec(spec)
            spec.loader.exec_module(m)
            return m
        dist=module('Distance').Distance
        ts=module('TS_subprocess')
        mode='Heavy Duty Truck'
        t=dist.create_distance_table(['origin','gate'],[mode],default_dist=10)
        km=float(dist(t).Distance['origin','gate'][mode])
        # Same synthetic inbound shipment and office/floor electricity only.
        # 2 area units per throughput, 1/4 offices, intensities 5 and 1.
        # Second case doubles the office/floor intensity. No other TS equipment.
        rows=[]
        for office,floor,declared in [(5,1,4),(10,2,8)]:
            e=SimpleNamespace(Electricity={k:{'amount':x} for k,x in
                dict(Area_rate=2,Frac_office=.25,Elec_office=office,Elec_floor=floor).items()})
            mass=np.array([4.0])
            lci=ts.LCI(['mixed'])
            ts.Electricity(mass,e,lci)
            ref=float(lci.LCI[0,lci.ColDict[('Technosphere','Electricity_consumption')]])
            d=load(Path(__file__).with_name('case.json'))
            d['options'][0]['gridKWh']=declared
            test=assess(d,[[4,0,0,0]])['annualInventory']
            electricity=test['gridKWh']/d['days']
            tkm=test['tonneKm']/d['days']
            require(ref==electricity==declared*4 and km*4==tkm==40,'comparison failed')
            rows.append({'office':office,'floor':floor,'externalKWhDay':ref,'candidateKWhDay':electricity,
                         'externalKmTimesTonnes':km*4,'candidateTkmDay':tkm})
        return dict(package='swolfpy-processmodels 1.1.0',wheelSha256=SHA,
                    boundary='4 wet t/d, 10 km inbound, building electricity only. No process or whole LCA comparison.',cases=rows)


if __name__=='__main__':
    print(json.dumps(benchmark(Path(sys.argv[1]))))
