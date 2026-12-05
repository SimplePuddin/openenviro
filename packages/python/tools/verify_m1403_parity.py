"""Compare fleet and compost SDK outputs with the actual local TypeScript sources."""
import argparse
from dataclasses import replace
import json
from pathlib import Path
import subprocess
import sys
from openenviro import (
    HCSInput, SCSInput, TransferInput, TransferRoute, calculate_hcs, calculate_scs,
    calculate_transfer, calculate_transfer_network, CompostMaterial, CompostAmendment,
    AerationSettings, calculate_compost_mix, sakarya_compost_feed, sakarya_wood_chips,
    solve_moisture_target, solve_cn_target, solve_joint_targets, solve_water_target,
    sakarya_aerobic_materials, calculate_compost_aeration, WindrowGeometryInput,
    WindrowCapacityInput, calculate_windrow_geometry, calculate_windrow_capacity,
    CompostYieldInput, CompostFacilityInput, calculate_compost_yield, calculate_compost_facility,
)
from verify_m1402_parity import js, compare

NODE_PROGRAM = r'''
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const {source,cases} = JSON.parse(readFileSync(0,'utf8'));
const methods = {};
for (const name of ['hcs','scs','transfer','compostMix','compostConditioning','compostAeration','windrowGeometry','compostFacility']) {
  Object.assign(methods,await import(pathToFileURL(resolve(source,name+'.ts')).href));
}
console.log(JSON.stringify(cases.map(({method,args})=>methods[method](...args))));
'''


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--typescript-root',type=Path,default=Path(__file__).resolve().parents[3]/'packages/core/src')
    options=parser.parse_args()
    cases=[]; expected=[]
    def add(method,args,result):
        args=js(args)
        value=js(result)
        if method.startswith('solve'):
            value={k:v for k,v in value.items() if v is not None}
        if method=='calculateCompostAeration':
            value['oxidizedCHONMass']=value.pop('oxidizedChonMass')
        if method=='calculateCompostFacility' and args[0]['curingGeometry'] is None:
            del args[0]['curingGeometry']
        cases.append(dict(method=method,args=args)); expected.append(value)
    h=HCSInput(766.37253,4,.9,5,5,25,1,.06,.042,20,.0022,.014,8,.15)
    s=SCSInput(766.37253,.8,.9,.25,20,2,10,3,3,1,15,20,.0022,.014,8,.15)
    t=TransferInput(766.37253,20,.9,5,5,25,36,.0022,.014,8,.15)
    for mass in (0,.001,18,100,766.37253,2189.6358):
        for distance in (0,20,100):
            for name,p,fn in [('calculateHCS',h,calculate_hcs),('calculateSCS',s,calculate_scs),('calculateTransfer',t,calculate_transfer)]:
                inp=replace(p,daily_waste=mass,haul_one_way_km=distance)
                add(name,[inp],fn(inp))
    for p in (replace(h,off_route_fraction=1),replace(h,depot_minutes=600),replace(h,daily_waste=3.600000000000001)):
        add('calculateHCS',[p],calculate_hcs(p))
    for p in (replace(s,vehicle_volume=.01),replace(s,off_route_fraction=1),replace(s,max_payload=.01),replace(s,service_minutes=0,between_minutes=0),replace(s,daily_waste=.18)):
        add('calculateSCS',[p],calculate_scs(p))
    for routes in ([],[TransferRoute('Geyve',t)],[TransferRoute('Geyve',t),TransferRoute('Karasu',replace(t,haul_one_way_km=38))],[TransferRoute('No shift',replace(t,off_route_fraction=1))]):
        args=[[dict(name=r.name,**js(r.input)) for r in routes]]
        # Already camelCase: js leaves such keys unchanged.
        add('calculateTransferNetwork',args,calculate_transfer_network(routes))
    a=CompostAmendment('Wood chips',.2,.495,.002)
    for mass in (0,100,766.37253,1000):
        feed=sakarya_compost_feed(mass)
        add('sakaryaCompostFeed',[mass],feed)
        add('sakaryaWoodChips',[mass],sakarya_wood_chips(mass))
        for wood in (0,110,200):
            materials=(*feed,sakarya_wood_chips(wood))
            add('calculateCompostMix',[materials],calculate_compost_mix(materials))
            for ash in (0,.5):
                aerobic=sakarya_aerobic_materials(mass,wood,ash)
                add('sakaryaAerobicMaterials',[mass,wood,ash],aerobic)
                settings=AerationSettings(air_factor=1.5,delivery_hours=12)
                add('calculateCompostAeration',[aerobic,settings],calculate_compost_aeration(aerobic,settings))
        for target in (.55,.6,.7):
            add('solveMoistureTarget',[feed,a,target],solve_moisture_target(feed,a,target))
            add('solveWaterTarget',[feed,target],solve_water_target(feed,target))
        for cn in (15,29,30,32):
            add('solveCNTarget',[feed,a,cn],solve_cn_target(feed,a,cn))
            add('solveJointTargets',[feed,a,.55,cn],solve_joint_targets(feed,a,.55,cn))
    for g in (WindrowGeometryInput(),WindrowGeometryInput(top_width=0),WindrowGeometryInput(top_width=4.5),WindrowGeometryInput(length=100,end_clearance=3)):
        add('calculateWindrowGeometry',[g],calculate_windrow_geometry(g))
        for volume in (0,.01,300,300+1e-12,300.001,47626.78):
            p=WindrowCapacityInput(g,.55,volume)
            add('calculateWindrowCapacity',[p],calculate_windrow_capacity(p))
    for feed in (0,100,873.1577241871918,2000):
        for moisture in (.4,.55,1):
            p=CompostYieldInput(feed,moisture,.4,.4)
            add('calculateCompostYield',[p],calculate_compost_yield(p))
        for days in (0,30,60):
            p=CompostFacilityInput(feed,curing_days=days)
            add('calculateCompostFacility',[p],calculate_compost_facility(p))
        p=CompostFacilityInput(feed,curing_geometry=WindrowGeometryInput(length=100))
        add('calculateCompostFacility',[p],calculate_compost_facility(p))
    try:
        result=subprocess.run(['node','--experimental-strip-types','--input-type=module','-e',NODE_PROGRAM],input=json.dumps(dict(source=str(options.typescript_root.resolve()),cases=cases),allow_nan=False),capture_output=True,text=True,encoding='utf-8',timeout=60,check=True)
        actual=json.loads(result.stdout)
        if len(actual)!=len(expected): raise AssertionError('Unexpected result count')
        count=sum(compare(a,b,f'{i+1}:{cases[i]["method"]}') for i,(a,b) in enumerate(zip(expected,actual)))
    except (OSError,subprocess.SubprocessError,ValueError,AssertionError) as exc:
        print(f'M14.03 parity failed: {exc}',file=sys.stderr)
        if isinstance(exc,subprocess.CalledProcessError): print(exc.stderr,file=sys.stderr)
        return 1
    print(f'M14.03 parity: {len(cases)} cases, {count} scalar fields matched.')
    print('Fleet, compost mixing, conditioning, aeration, geometry and facility checks completed.')
    return 0

if __name__=='__main__':
    raise SystemExit(main())
