#!/usr/bin/env python3
"""Owned compost CHON screening and simultaneous biological allocation preview."""
import argparse
from dataclasses import asdict
import json
import math
from pathlib import Path
import sys
from terminal_intake import preview_intake, owned, digest, read_plan, shared, need, declaration
from owned_ad import preview_owned_ad
from openenviro.compost import AerobicMaterial, AerationSettings, calculate_compost_mix, calculate_compost_aeration

ROOT = Path(__file__).resolve().parents[2]
MODEL_PATHS = ('packages/core/src/compostMix.ts', 'packages/core/src/compostAeration.ts', 'packages/python/src/openenviro/compost.py')
COMPOST_MODEL_FINGERPRINT = 'sha256:' + digest(''.join(p + ':' + digest((ROOT / p).read_bytes().replace(b'\r\n', b'\n')) + '\n' for p in MODEL_PATHS).encode())
SCHEMA = 'openenviro-owned-compost-plan-v1'
SCOPE = 'PROJECT_BOUND_OWNED_COMPOST_DESIGN_DAY'
LIMIT = 524288
ELEMENTS = 'CHONSP'
CHON = ELEMENTS[:4]


def number(x, low=0, high=1e9):
    need(type(x) in (int, float) and math.isfinite(x) and low <= x <= high, 'Invalid compost quantity')
    return x if x else 0


def fraction(x):
    return number(x, 0, 1)


def close(a, b, label, scale=None):
    if scale is None:
        scale = max(abs(a), abs(b))
    need(math.isfinite(a) and math.isfinite(b) and math.isfinite(scale) and abs(a-b) <= 1e-10*scale, 'Owned compost balance: '+label)


def same(a, b, label):
    need((a == 0) == (b == 0), 'Lost positive compost inventory: '+label)
    close(a, b, label)


def product(a, b):
    value = number(a*b)
    need(not a or not b or value > 0, 'Positive compost inventory lost to underflow')
    return value


def total(xs):
    result = 0
    for x in xs:
        result = number(result+x)
    return result


def source(s):
    shared.exact(s, ('kind', 'citation'), 'provenance')
    need(s['kind'] in ('SYNTHETIC', 'ASSUMPTION', 'PUBLISHED', 'MEASURED'), 'Explicit compost provenance required')
    declaration(s['citation'])


def basis(r):
    return dict(r['basis'], intakePlanSha256=r['intakePlanSha256'], compostModelFingerprint=COMPOST_MODEL_FINGERPRINT)


def inputs(a, r, c, i):
    return owned(a, 1048576), owned(r, LIMIT), owned(c, LIMIT), owned(i, LIMIT)


def select(r, dest):
    d = next((x for x in r['destinations'] if x['id'] == dest and x['kind'] == 'COMPOST'), None)
    need(d is not None, 'Unknown or non-compost owned destination')
    return d


def inspect_owned_compost(a, r, c, i, destination_id):
    intake = preview_intake(*inputs(a, r, c, i))
    d = select(intake, destination_id)
    b = basis(intake)
    return dict(status='PLAN_REQUIRED', scope=SCOPE, basis=b, destination=d, planTemplate=dict(schema=SCHEMA, basis=b, destinationId=d['id'], oxidation=[dict(id=x['id'], fraction=None, source=None) for x in d['components']], water=None, air=None))


def camel(name):
    if name == 'oxidized_chon_mass':
        return 'oxidizedCHONMass'
    parts = name.split('_')
    return parts[0] + ''.join(x.capitalize() for x in parts[1:])


def report_value(v):
    if isinstance(v, dict):
        return {camel(k): report_value(x) for k, x in v.items()}
    if isinstance(v, (tuple, list)):
        return [report_value(x) for x in v]
    return v


def ratio(n, m):
    need(n <= m, 'Owned fraction outside inventory')
    z = n/m if m else 0
    need(not n or z > 0, 'Lost positive compost fraction')
    return z


def preview_owned_compost(a, r, c, i, plan):
    files, raw = inputs(a, r, c, i), owned(plan, LIMIT)
    p = shared.exact(read_plan(raw), ('schema', 'basis', 'destinationId', 'oxidation', 'water', 'air'), 'owned compost plan')
    need(p['schema'] == SCHEMA, 'Unsupported owned compost plan')
    intake = preview_intake(*files)
    b, d = basis(intake), select(intake, p['destinationId'])
    shared.exact(p['basis'], b.keys(), 'basis')
    for k, v in b.items():
        x = p['basis'][k]
        need((type(x) in (int, float) if type(v) in (int, float) else type(x) is type(v)) and x == v, 'Stale owned compost basis')
    need(type(p['oxidation']) is list and len(p['oxidation']) == len(d['components']), 'Every owned component requires ordered oxidation declaration')
    shared.exact(p['water'], ('addedTonnesPerDay', 'source'), 'water')
    source(p['water']['source'])
    added = number(p['water']['addedTonnesPerDay'])
    air = shared.exact(p['air'], ('oxygenMassFraction', 'airDensity', 'airFactor', 'deliveryHours', 'source'), 'air')
    source(air['source'])
    settings = AerationSettings(fraction(air['oxygenMassFraction']), number(air['airDensity']), number(air['airFactor'], 1), number(air['deliveryHours'], 0, 24))
    need(settings.oxygen_mass_fraction > 0 and settings.air_density > 0 and settings.delivery_hours > 0, 'Positive air properties required')
    feed = []
    for v, x in zip(d['components'], p['oxidation']):
        shared.exact(x, ('id', 'fraction', 'source'), 'oxidation')
        need(x['id'] == v['id'], 'Compost component order mismatch')
        source(x['source'])
        f = fraction(x['fraction'])
        wet, dry, water = (number(v[k]) for k in ('wetMass', 'dryMass', 'waterMass'))
        close(wet, dry+water, 'owned feed')
        need(dry <= wet and water <= wet, 'Invalid owned wet composition')
        need(product(dry, f) <= v['biodegradableDryMass'], 'Oxidation proxy exceeds owned biodegradable inventory')
        e = v['elementMasses']
        feed.append(AerobicMaterial(v['id'], wet, ratio(water, wet), ratio(e['C'], dry), ratio(e['N'], dry), ratio(e['H'], dry), ratio(e['O'], dry), f))
    materials = [*feed, AerobicMaterial('External pure water', added, 1, 0, 0, 0, 0, 0)]
    mix, reaction = calculate_compost_mix(materials), calculate_compost_aeration(materials, settings)
    remaining = []
    for v, m, q, decl in zip(d['components'], mix.components, reaction.components, feed):
        for x, y, k in ((m.wet_mass, v['wetMass'], 'wet'), (m.water_mass, v['waterMass'], 'water'), (m.dry_mass, v['dryMass'], 'dry'), (m.carbon_mass, v['elementMasses']['C'], 'carbon'), (m.nitrogen_mass, v['elementMasses']['N'], 'nitrogen')):
            same(x, y, 'engine '+k)
        f = decl.oxidation_fraction
        same(q.oxidized_dry_mass_proxy, product(v['dryMass'], f), 'engine proxy')
        need(q.oxidized_dry_mass_proxy <= v['biodegradableDryMass'], 'Engine proxy exceeds owned biodegradable inventory')
        oxidized = dict(zip(CHON, (q.carbon_mass, q.hydrogen_mass, q.oxygen_mass, q.nitrogen_mass)))
        rem = {}
        for e in ELEMENTS:
            used = oxidized[e] if e in CHON else 0
            same(used, product(v['elementMasses'][e], f) if e in CHON else 0, 'oxidized '+e)
            need(used <= v['elementMasses'][e], 'Oxidation exceeds owned element inventory')
            rem[e] = number(v['elementMasses'][e]-used)
        dry = number(v['dryMass']-total(oxidized.values()))
        close(dry, v['uncharacterizedDryMass']+total(rem.values()), 'remaining dry', v['dryMass'])
        remaining.append(dict(id=v['id'], oxidizedChonTonnesPerDay=total(oxidized.values()), remainingDryTonnesPerDay=dry, remainingDryElements=rem, uncharacterizedDryTonnesPerDay=v['uncharacterizedDryMass']))
    daily = d['daily']
    for x, y, k in ((mix.total_wet_mass, daily['wetMass']+added, 'wet'), (mix.total_water_mass, daily['waterMass']+added, 'water'), (mix.total_dry_mass, daily['dryMass'], 'dry'), (mix.total_carbon_mass, daily['elementMasses']['C'], 'carbon'), (mix.total_nitrogen_mass, daily['elementMasses']['N'], 'nitrogen')):
        same(x, y, 'mix '+k)
    same(reaction.oxidized_chon_mass, total(x['oxidizedChonTonnesPerDay'] for x in remaining), 'reaction inventory')
    oxygen, co2, nh3 = map(number, (reaction.oxygen_demand, reaction.carbon_dioxide, reaction.ammonia))
    water_in = daily['waterMass']+added
    water_out = number(water_in+reaction.net_reaction_water)
    dry_out = total(x['remainingDryTonnesPerDay'] for x in remaining)
    dry_elements = {e: total(x['remainingDryElements'][e] for x in remaining) for e in ELEMENTS}
    wh, wo, cc, nn = 2*1.008/18.016, 16/18.016, 12.01/44.01, 14.01/17.034
    element_in = {e: daily['elementMasses'][e]+(water_in*wh if e == 'H' else water_in*wo+oxygen if e == 'O' else 0) for e in ELEMENTS}
    element_out = dict(dry_elements, C=dry_elements['C']+co2*cc, H=dry_elements['H']+water_out*wh+nh3*(1-nn), O=dry_elements['O']+water_out*wo+co2*(1-cc), N=dry_elements['N']+nh3*nn)
    for e in ELEMENTS:
        close(element_in[e], element_out[e], 'element '+e)
    outputs = dict(remainingDryTonnesPerDay=dry_out, freeWaterTonnesPerDay=water_out, carbonDioxideTonnesPerDay=co2, ammoniaEquivalentTonnesPerDay=nh3)
    in_mass, out_mass = number(daily['wetMass']+added+oxygen), total(outputs.values())
    close(in_mass, out_mass, 'reaction mass')
    other = [dict(id=x['id'], kind=x['kind'], daily=x['daily']) for x in intake['destinations'] if x['id'] != d['id']]
    pending, selected = total(x['daily']['wetMass'] for x in other), intake['closure']['selected']['wetMass']
    close(selected+added+oxygen, pending+out_mass, 'selected boundary')
    mix_report = report_value(asdict(mix))
    # The TS mix preserves the extra aerobic material fields.
    for row, mat in zip(mix_report['components'], materials):
        row.update(hydrogenFraction=mat.hydrogen_fraction, oxygenFraction=mat.oxygen_fraction, oxidationFraction=mat.oxidation_fraction)
    return dict(status='PREVIEW', scope=SCOPE, schema='openenviro-owned-compost-report-v1', basis=b, compostPlanSha256=digest(raw), destination=d, declarations=dict(oxidation=p['oxidation'], water=p['water'], air=p['air']), mix=mix_report, reaction=report_value(asdict(reaction)), remainingByComponent=remaining,
                reactionLedger=dict(unit='t/day', inputTonnesPerDay=in_mass, externalWaterTonnesPerDay=added, externalConsumedOxygenTonnesPerDay=oxygen, outputs=outputs, outputTonnesPerDay=out_mass, massResidualTonnesPerDay=in_mass-out_mass, elementInputTonnesPerDay=element_in, elementOutputTonnesPerDay=element_out),
                selectedBoundary=dict(selectedWetTonnesPerDay=selected, otherUnprocessedWetTonnesPerDay=pending, outsideSelectionWetTonnesPerDay=intake['closure']['outsideSelectionWetMass'], externalWaterTonnesPerDay=added, externalConsumedOxygenTonnesPerDay=oxygen, reactionOutputTonnesPerDay=out_mass, residualTonnesPerDay=selected+added+oxygen-pending-out_mass), otherUnprocessed=other, annual=None, application='NOT_APPLIED', authenticity='NOT_ESTABLISHED', limitations=['ONE_OWNED_COMPOST_DESTINATION_ONLY','CHON_UNIFORM_OXIDATION_SCREENING','NITROGEN_AS_AMMONIA_EQUIVALENT','ONLY_CONSUMED_OXYGEN_IN_REACTION_BOUNDARY','NO_EVAPORATION_OR_BIOMASS_MODEL','NO_FINISHED_COMPOST_OR_PRODUCT_CREDIT','NO_ANNUAL_PROCESS_ESTIMATE','SEPARATE_REPORTS_ARE_ALTERNATIVES_NOT_ADDITIVE'])


def preview_owned_biological(a, r, c, i, ad, compost):
    files = inputs(a, r, c, i)
    av, cv = preview_owned_ad(*files, owned(ad, LIMIT)), preview_owned_compost(*files, owned(compost, LIMIT))
    intake = preview_intake(*files)
    need(av['destination']['id'] != cv['destination']['id'], 'Duplicate process destination')
    other = [dict(id=x['id'], kind=x['kind'], daily=x['daily']) for x in intake['destinations'] if x['id'] not in (av['destination']['id'], cv['destination']['id'])]
    al, cl = av['reactorLedger'], cv['reactionLedger']
    water, oxygen = al['externalWaterKgPerDay']/1000+cl['externalWaterTonnesPerDay'], cl['externalConsumedOxygenTonnesPerDay']
    selected = intake['closure']['selected']
    pending = total(x['daily']['wetMass'] for x in other)
    outputs = dict(adReactorTonnesPerDay=al['outputKgPerDay']/1000, compostReactionTonnesPerDay=cl['outputTonnesPerDay'], pendingTonnesPerDay=pending)
    in_mass, out_mass = number(selected['wetMass']+water+oxygen), total(outputs.values())
    close(in_mass, out_mass, 'joint selected boundary')
    wh, wo = 2*1.008/18.016, 16/18.016
    ein = {e: selected['elementMasses'][e]+((selected['waterMass']+water)*wh if e == 'H' else (selected['waterMass']+water)*wo+oxygen if e == 'O' else 0) for e in ELEMENTS}
    eout = {e: al['elementOutputKgPerDay'][e]/1000+cl['elementOutputTonnesPerDay'][e]+total(x['daily']['elementMasses'][e]+(x['daily']['waterMass']*wh if e == 'H' else x['daily']['waterMass']*wo if e == 'O' else 0) for x in other) for e in ELEMENTS}
    for e in ELEMENTS:
        close(ein[e], eout[e], 'joint element '+e)
    return dict(status='PREVIEW', scope='PROJECT_BOUND_OWNED_BIOLOGICAL_DESIGN_DAY', schema='openenviro-owned-biological-report-v1', basis=dict(intake['basis'], intakePlanSha256=intake['intakePlanSha256']),
                ad=dict(destinationId=av['destination']['id'], planSha256=av['adPlanSha256'], modelFingerprint=av['basis']['adModelFingerprint'], ledger=al, methaneNm3PerDay=av['result']['gas']['methaneNm3PerDay']), compost=dict(destinationId=cv['destination']['id'], planSha256=cv['compostPlanSha256'], modelFingerprint=cv['basis']['compostModelFingerprint'], ledger=cl, initialMoistureFraction=cv['mix']['moistureFraction'], initialCarbonNitrogenRatio=cv['mix']['carbonNitrogenRatio']), otherUnprocessed=other,
                selectedBoundary=dict(unit='t/day', selectedWetTonnesPerDay=selected['wetMass'], outsideSelectionWetTonnesPerDay=intake['closure']['outsideSelectionWetMass'], externalWaterTonnesPerDay=water, externalConsumedOxygenTonnesPerDay=oxygen, inputTonnesPerDay=in_mass, outputs=outputs, outputTonnesPerDay=out_mass, massResidualTonnesPerDay=in_mass-out_mass, elementInputTonnesPerDay=ein, elementOutputTonnesPerDay=eout), annual=None, application='NOT_APPLIED', authenticity='NOT_ESTABLISHED', limitations=['ONE_COMMON_INTAKE_ALTERNATIVE','AD_PRE_COMBUSTION_AND_COMPOST_CHON_SCREENING','NO_OUTPUT_REUSE_OR_PRODUCT_CREDIT','NO_ANNUAL_PROCESS_ESTIMATE'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('inspect', 'preview', 'joint'))
    for field in ('archive', 'routing', 'connected', 'intake'):
        parser.add_argument(field, type=Path)
    parser.add_argument('target')
    parser.add_argument('compost', nargs='?', type=Path)
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    try:
        need((args.command == 'joint') == (args.compost is not None), 'Invalid arguments')
        files = [shared.bounded_file(args.archive, 1048576), *(shared.bounded_file(getattr(args, k), LIMIT) for k in ('routing', 'connected', 'intake'))]
        if args.command == 'inspect':
            report = inspect_owned_compost(*files, args.target)
        elif args.command == 'preview':
            report = preview_owned_compost(*files, shared.bounded_file(Path(args.target), LIMIT))
        else:
            report = preview_owned_biological(*files, shared.bounded_file(Path(args.target), LIMIT), shared.bounded_file(args.compost, LIMIT))
        data = (json.dumps(report, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n').encode('utf-8')
        need(len(data) <= 4*1024*1024, 'Report size limit')
        if args.out is None:
            sys.stdout.buffer.write(data)
        else:
            with args.out.open('xb') as f:
                f.write(data)
    except (ValueError, OSError, OverflowError, TypeError, KeyError) as error:
        print('OWNED COMPOST STOP:', error, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
