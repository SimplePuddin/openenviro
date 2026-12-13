#!/usr/bin/env python3
"""Independent owned-destination AD screening adapter; design-day reactor boundary."""
import argparse
import json
import math
from pathlib import Path
import sys
from terminal_intake import preview_intake, owned, digest, read_plan, shared, need
from openenviro.anaerobic_digestion import calculate_anaerobic_digestion
from openenviro.ad_identity import AD_SOURCE_FINGERPRINT

SCHEMA = 'openenviro-owned-ad-plan-v1'
SCOPE = 'PROJECT_BOUND_OWNED_AD_DESIGN_DAY'
LIMIT = 524288
ELEMENTS = 'CHONSP'
CHONS = ELEMENTS[:5]


def close(a, b, label):
    need(math.isfinite(a) and math.isfinite(b) and abs(a-b) <= max(1e-7, 1e-10*max(abs(a), abs(b))), 'Owned AD balance: '+label)


def qty(x):
    need(type(x) in (int, float) and math.isfinite(x) and x >= 0, 'Invalid AD ledger quantity')
    return x if x else 0


def kg(x):
    return qty(x*1000)


def fraction(x):
    need(type(x) in (int, float) and math.isfinite(x) and 0 <= x <= 1 and (x == 0 or x >= 1e-12), 'Invalid AD fraction')
    return x


def product(a, b):
    n = qty(a*b)
    need(not a or not b or n > 0, 'Positive AD inventory lost to underflow')
    return n


def total(xs):
    n = 0
    for x in xs:
        n = qty(n+x)
    return n


def basis(r):
    return dict(r['basis'], intakePlanSha256=r['intakePlanSha256'], adModelFingerprint=AD_SOURCE_FINGERPRINT)


def replay(a, r, c, i):
    return preview_intake(owned(a, 1048576), owned(r, LIMIT), owned(c, LIMIT), owned(i, LIMIT))


def select(r, dest):
    d = next((x for x in r['destinations'] if x['id'] == dest and x['kind'] == 'AD'), None)
    need(d is not None, 'Unknown or non-AD owned destination')
    return d


def inspect_owned_ad(a, r, c, i, destination_id):
    intake = replay(a, r, c, i)
    d = select(intake, destination_id)
    b = basis(intake)
    return dict(status='PLAN_REQUIRED', scope=SCOPE, basis=b, destination=d, planTemplate=dict(schema=SCHEMA, basis=b, destinationId=d['id'], declarations=[dict(id=x['id'], volatileFractionOfSolids=None, degradableFractionOfVs=None, conversionFraction=None, substrate=None, source=None) for x in d['components']], settings=None))


def preview_owned_ad(a, r, c, i, ad):
    raw = owned(ad, LIMIT)
    p = shared.exact(read_plan(raw), ('schema', 'basis', 'destinationId', 'declarations', 'settings'), 'owned AD plan')
    need(p['schema'] == SCHEMA, 'Unsupported owned AD plan')
    intake = replay(a, r, c, i)
    b = basis(intake)
    d = select(intake, p['destinationId'])
    shared.exact(p['basis'], b.keys(), 'basis')
    for k, v in b.items():
        x = p['basis'][k]
        need((type(x) in (int, float) if type(v) in (int, float) else type(x) is type(v)) and x == v, 'Stale owned AD basis')
    need(type(p['declarations']) is list and len(p['declarations']) == len(d['components']), 'Every owned component requires an ordered AD declaration')
    need(type(p['settings']) is dict and 'feeds' not in p['settings'], 'Explicit settings without fabricated feeds required')
    feeds = []
    for v, x in zip(d['components'], p['declarations']):
        shared.exact(x, ('id', 'volatileFractionOfSolids', 'degradableFractionOfVs', 'conversionFraction', 'substrate', 'source'), 'AD declaration')
        need(x['id'] == v['id'], 'AD component order mismatch')
        wet, dry, water = (kg(v[k]) for k in ('wetMass', 'dryMass', 'waterMass'))
        close(wet, dry+water, 'owned feed')
        need(dry <= wet, 'Dry inventory exceeds wet feed')
        ts = dry/wet if wet else 0
        need(not dry or ts > 0, 'Lost positive dry inventory')
        eligible = product(product(dry, fraction(x['volatileFractionOfSolids'])), fraction(x['degradableFractionOfVs']))
        fraction(x['conversionFraction'])
        need(eligible <= kg(v['biodegradableDryMass']), 'AD eligible VS exceeds owned biodegradable inventory')
        shared.exact(x['substrate'], CHONS, 'substrate')
        for e in CHONS:
            need(product(eligible, fraction(x['substrate'][e])) <= kg(v['elementMasses'][e]), 'AD substrate exceeds owned element inventory: '+e)
        feeds.append(dict(x, wetKgPerDay=wet, totalSolidsFraction=ts))
    ad_input = dict(p['settings'], feeds=feeds)
    result = calculate_anaerobic_digestion(ad_input)
    tot, g, z = (result[k] for k in ('feedTotals', 'gas', 'digestate'))
    residual = []
    for v, f, decl in zip(d['components'], result['feeds'], feeds):
        dry, eligible, converted = kg(v['dryMass']), f['eligibleVsKgPerDay'], f['convertedVsKgPerDay']
        expected_eligible = product(product(dry, decl['volatileFractionOfSolids']), decl['degradableFractionOfVs'])
        expected_converted = product(expected_eligible, decl['conversionFraction'])
        need((expected_eligible == 0) == (eligible == 0) and (expected_converted == 0) == (converted == 0), 'Engine lost positive AD inventory')
        close(eligible, expected_eligible, 'engine eligible')
        close(converted, expected_converted, 'engine converted')
        close(f['wetKgPerDay'], kg(v['wetMass']), 'engine wet')
        close(f['solidsKgPerDay'], dry, 'engine dry')
        close(f['waterKgPerDay'], kg(v['waterMass']), 'engine water')
        need(eligible <= kg(v['biodegradableDryMass']) and converted <= eligible, 'Engine exceeds owned biodegradable inventory')
        remaining = {}
        for e in ELEMENTS:
            available = kg(v['elementMasses'][e])
            used = product(converted, decl['substrate'][e]) if e != 'P' else 0
            if e != 'P':
                need(product(eligible, decl['substrate'][e]) <= available, 'Engine substrate exceeds owned element inventory: '+e)
            need(used <= available, 'Converted mass exceeds owned element')
            remaining[e] = qty(available-used)
        unknown, structural = kg(v['uncharacterizedDryMass']), qty(dry-converted)
        close(structural, unknown+total(remaining.values()), 'residual structural elements')
        residual.append(dict(id=v['id'], eligibleKgPerDay=eligible, convertedKgPerDay=converted, residualStructuralKgPerDay=structural, residualStructuralElementKgPerDay=remaining, uncharacterizedKgPerDay=unknown))
    close(tot['wetKgPerDay'], kg(d['daily']['wetMass']), 'destination wet')
    close(tot['structuralSolidsKgPerDay'], kg(d['daily']['dryMass']), 'destination dry')
    close(tot['freeWaterKgPerDay'], kg(d['daily']['waterMass'])+ad_input['addedWaterKgPerDay'], 'destination water')
    dry_elements = {e: total(v['residualStructuralElementKgPerDay'][e] for v in residual) for e in ELEMENTS}
    close(total(v['residualStructuralKgPerDay'] for v in residual), z['structuralSolidsKgPerDay'], 'structural solids')
    # Independent elemental inventory using molecular mass fractions, before gas oxidation.
    water_h, water_o = 2*1.008/(2*1.008+16), 16/(2*1.008+16)
    methane_c, co2_c = 12.01/(12.01+4*1.008), 12.01/(12.01+2*16)
    ammonia_n, sulfide_s = 14.01/(14.01+3*1.008), 32.06/(32.06+2*1.008)
    close(g['ammoniaEquivalentKgPerDay'], z['retainedAmmoniaEquivalentKgPerDay']+z['separateAmmoniaEquivalentKgPerDay'], 'ammonia partition')
    close(g['sulfideEquivalentKgPerDay'], z['retainedSulfideEquivalentKgPerDay']+z['separateSulfideEquivalentKgPerDay'], 'sulfide partition')
    water_in = kg(d['daily']['waterMass'])+ad_input['addedWaterKgPerDay']
    element_in = {e: kg(d['daily']['elementMasses'][e])+(water_in*water_h if e == 'H' else water_in*water_o if e == 'O' else 0) for e in ELEMENTS}
    element_out = dict(dry_elements, C=dry_elements['C']+g['methaneKgPerDay']*methane_c+g['carbonDioxideKgPerDay']*co2_c,
                       H=dry_elements['H']+z['freeWaterKgPerDay']*water_h+g['methaneKgPerDay']*(1-methane_c)+g['ammoniaEquivalentKgPerDay']*(1-ammonia_n)+g['sulfideEquivalentKgPerDay']*(1-sulfide_s),
                       O=dry_elements['O']+z['freeWaterKgPerDay']*water_o+g['carbonDioxideKgPerDay']*(1-co2_c),
                       N=dry_elements['N']+g['ammoniaEquivalentKgPerDay']*ammonia_n, S=dry_elements['S']+g['sulfideEquivalentKgPerDay']*sulfide_s)
    for e in ELEMENTS:
        close(element_in[e], element_out[e], 'element '+e)
    outputs = dict(digestateKgPerDay=z['wetKgPerDay'], methaneKgPerDay=g['methaneKgPerDay'], carbonDioxideKgPerDay=g['carbonDioxideKgPerDay'], separateAmmoniaEquivalentKgPerDay=z['separateAmmoniaEquivalentKgPerDay'], separateSulfideEquivalentKgPerDay=z['separateSulfideEquivalentKgPerDay'])
    added = ad_input['addedWaterKgPerDay']
    in_mass, out_mass = kg(d['daily']['wetMass'])+added, total(outputs.values())
    close(in_mass, out_mass, 'reactor wet mass')
    other = [dict(id=x['id'], kind=x['kind'], daily=x['daily']) for x in intake['destinations'] if x['id'] != d['id']]
    pending, selected, outside = total(kg(x['daily']['wetMass']) for x in other), kg(intake['closure']['selected']['wetMass']), kg(intake['closure']['outsideSelectionWetMass'])
    close(selected+added, pending+out_mass, 'selected boundary')
    return dict(status='PREVIEW', scope=SCOPE, schema='openenviro-owned-ad-report-v1', basis=b, adPlanSha256=digest(raw), destination=d, adInput=ad_input, result=result, residualByComponent=residual,
                reactorLedger=dict(unit='kg/day', inputKgPerDay=in_mass, externalWaterKgPerDay=added, outputs=outputs, outputKgPerDay=out_mass, massResidualKgPerDay=in_mass-out_mass, elementInputKgPerDay=element_in, elementOutputKgPerDay=element_out),
                selectedBoundary=dict(selectedWetKgPerDay=selected, otherUnprocessedWetKgPerDay=pending, outsideSelectionWetKgPerDay=outside, externalWaterKgPerDay=added, reactorOutputKgPerDay=out_mass, residualKgPerDay=selected+added-pending-out_mass),
                otherUnprocessed=other, annual=None, application='NOT_APPLIED', authenticity='NOT_ESTABLISHED', limitations=['ONE_OWNED_AD_DESTINATION_ONLY','PRE_COMBUSTION_REACTOR_BOUNDARY','DECLARED_VS_AND_CHONS_NOT_INFERRED','CAPACITY_LIMIT_IS_WET_INTAKE_NOT_SLURRY_OR_VERIFIED_DESIGN','NO_ANNUAL_PROCESS_ESTIMATE','NO_DIGESTATE_REUSE_OR_PRODUCT_CREDIT','NO_OTHER_PROCESS_TRANSFORMATION','SEPARATE_REPORTS_ARE_ALTERNATIVES_NOT_ADDITIVE'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('inspect', 'preview'))
    for field in ('archive', 'routing', 'connected', 'intake'):
        parser.add_argument(field, type=Path)
    parser.add_argument('target', help='AD destination ID for inspect, plan file for preview')
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    try:
        files = [shared.bounded_file(args.archive, 1048576), *(shared.bounded_file(getattr(args, x), LIMIT) for x in ('routing', 'connected', 'intake'))]
        report = preview_owned_ad(*files, shared.bounded_file(Path(args.target), LIMIT)) if args.command == 'preview' else inspect_owned_ad(*files, args.target)
        data = (json.dumps(report, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n').encode('utf-8')
        need(len(data) <= 4*1024*1024, 'Report size limit')
        if args.out is None:
            sys.stdout.buffer.write(data)
        else:
            with args.out.open('xb') as f:
                f.write(data)
    except (ValueError, OSError, OverflowError, TypeError, KeyError) as error:
        print('OWNED AD STOP:', error, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
