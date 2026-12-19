"""Apply the explicit Studio teaching substrate to a single split receiver.

The annual feed is a blended stream. Its biodegradable dry and individual
element inventories constrain eligibility, never determine substrate chemistry.
Only reactor volumes are instantaneous. Gas volumes are dry normal cubic metres.
"""
from math import fsum, isclose, isfinite, ulp
from pathlib import Path
import subprocess

from bounds import ROOT, encode, need, parse
from openenviro.anaerobic_digestion import AD_ELEMENTS, AD_MODEL_ID, AD_MODEL_VERSION, calculate_anaerobic_digestion
from openenviro.errors import ValidationError
from process_review import AD_ENGINE_KEYS, examples


SOURCE = dict(kind='SYNTHETIC', citation='Studio process example, explicit eligible CHONS substrate and split settings')
LIMITS = dict(conversion=100, capture=100, chp=100, water=10, aux=10000)
FEED = {'wet', 'water', 'dry', 'bio', *AD_ELEMENTS}


def _settings(values):
    need(type(values) is dict and all(type(values.get(k)) in (float, int) and
         0 <= values[k] <= limit for k, limit in LIMITS.items()), 'adInput')
    s = examples()['ad']
    share = values['chp']/100
    s.update(conversionFraction=values['conversion']/100, gasCaptureFraction=values['capture']/100,
             chpFractionOfCaptured=share, flareFractionOfCaptured=1-share,
             addedWaterKgPerKgWet=values['water'], auxElectricKwhPerT=values['aux'])
    return s


def _input(row, days, s):
    need(type(row) is dict and set(row) == FEED | {'year'} and type(row['year']) is int
         and 1 <= row['year'] <= 9999 and all(type(row[k]) in (int, float) and
         0 <= row[k] <= 1e9 for k in FEED), 'adInput')
    wet, dry = row['wet'], row['dry']
    need(dry <= wet and row['water'] <= wet and isclose(wet, dry + row['water'], rel_tol=1e-12),
         'adInventory')
    need(max(row['bio'], fsum(row[e] for e in AD_ELEMENTS)) <= dry*(1+1e-12), 'adInventory')
    eligible = dry*s['volatileFractionOfSolids']*s['degradableFractionOfVs']
    # Reserve the full eligible inventory before applying the conversion yield.
    need(eligible <= row['bio']*(1+1e-12) and
         all(eligible*s[e] <= row[e]*(1+1e-12) for e in AD_ELEMENTS), 'adInventory')
    daily = wet/days
    feed = dict(id='split', wetKgPerDay=daily*1000, totalSolidsFraction=dry/wet if wet else 0,
                volatileFractionOfSolids=s['volatileFractionOfSolids'],
                degradableFractionOfVs=s['degradableFractionOfVs'],
                conversionFraction=s['conversionFraction'],
                substrate={e: s[e] for e in AD_ELEMENTS}, source=SOURCE)
    return dict(feeds=[feed], source=SOURCE, addedWaterKgPerDay=daily*1000*s['addedWaterKgPerKgWet'],
                heatLossKwhPerDay=daily*s['heatLossKwhPerT'], auxElectricKwhPerDay=daily*s['auxElectricKwhPerT'],
                **{k: s[k] for k in AD_ENGINE_KEYS})


def _compare(a, b, mass_roundoff=0., key=''):
    """Compare the full daily SDK trees. Mass residuals cancel slurry-scale values."""
    if type(a) is dict:
        need(type(b) is dict and a.keys() == b.keys(), 'adParity')
        if 'feedTotals' in a:
            mass_roundoff = 8*ulp(a['feedTotals']['slurryKgPerDay'])
        for k in a:
            _compare(a[k], b[k], mass_roundoff, k)
    elif type(a) is list:
        need(type(b) is list and len(a) == len(b), 'adParity')
        for x, y in zip(a, b, strict=True):
            _compare(x, y, mass_roundoff)
    elif type(a) in (int, float):
        # A residual near 0 kg/d has no useful relative scale. Bound the
        # absolute value in each engine as well as the difference.
        tol = 1e-7
        if key.endswith('ErrorKgPerDay'):
            tol = max(tol, mass_roundoff)
            need(type(b) in (int, float) and max(abs(a), abs(b)) <= tol, 'adParity')
        need(type(b) in (int, float) and isfinite(a) and isfinite(b) and
             isclose(a, b, abs_tol=tol, rel_tol=1e-10), 'adParity')
    else:
        need(type(a) == type(b) and a == b, 'adParity')


def _engines(inputs):
    try:
        py = [calculate_anaerobic_digestion(i) for i in inputs]
    except ValidationError as exc:
        raise ValueError('adWater' if 'reaction water' in str(exc) else 'adInput') from exc
    try:
        p = subprocess.run(['node', '--import', './tools/connect/deny_net.mjs',
                            str(Path(__file__).with_suffix('.mjs'))], cwd=ROOT,
                           input=encode(inputs), timeout=30, capture_output=True, check=True)
        js = parse(p.stdout, 4*1024*1024)
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        raise ValueError('adParity') from exc
    _compare(py, js)
    return py


def _close(total, *parts):
    error = total - fsum(parts)
    need(abs(error) <= 1e-10*max(1., abs(total), *(abs(x) for x in parts)), 'adParity')
    return error


def _annual(row, days, result):
    t, g, d = result['feedTotals'], result['gas'], result['digestate']
    m, e, v = result['methaneManagement'], result['energy'], result['reactor']
    scale = days/1000
    a = dict(year=row['year'], wet=row['wet'], waterIn=row['water'], dry=row['dry'], bio=row['bio'],
             vs=t['vsKgPerDay']*scale, eligible=t['eligibleVsKgPerDay']*scale,
             addedWater=t['addedWaterKgPerDay']*scale, reactionWater=g['reactionWaterKgPerDay']*scale,
             freeWater=d['freeWaterKgPerDay']*scale, converted=t['convertedVsKgPerDay']*scale,
             digestate=d['wetKgPerDay']*scale, cake=d['cake']['wetKgPerDay']*scale,
             liquid=d['liquid']['wetKgPerDay']*scale, residualSolids=d['structuralSolidsKgPerDay']*scale,
             retainedSolutes=(d['retainedAmmoniaEquivalentKgPerDay']+d['retainedSulfideEquivalentKgPerDay'])*scale,
             ammoniaSide=d['separateAmmoniaEquivalentKgPerDay']*scale,
             sulfideSide=d['separateSulfideEquivalentKgPerDay']*scale,
             methaneMass=g['methaneKgPerDay']*scale, carbonDioxideMass=g['carbonDioxideKgPerDay']*scale,
             methane=g['methaneNm3PerDay']*days, co2=g['carbonDioxideNm3PerDay']*days,
             captured=m['capturedNm3PerDay']*days, fugitive=m['fugitiveNm3PerDay']*days,
             chp=m['chpFeedNm3PerDay']*days, flare=m['flareFeedNm3PerDay']*days,
             chpOxidized=m['chpOxidizedNm3PerDay']*days, flareOxidized=m['flareOxidizedNm3PerDay']*days,
             other=m['otherCapturedNm3PerDay']*days, slip=m['slipNm3PerDay']*days, emitted=m['emittedNm3PerDay']*days,
             fuel=e['chpFuelKwhPerDay']*days, grossElectric=e['grossElectricKwhPerDay']*days,
             auxElectric=e['auxElectricKwhPerDay']*days, netElectric=e['netElectricKwhPerDay']*days,
             grossHeat=e['grossHeatKwhPerDay']*days, rejectedHeat=e['unrecoveredChpKwhPerDay']*days,
             heatDemand=e['totalHeatDemandKwhPerDay']*days, netHeat=e['netHeatKwhPerDay']*days,
             volume=v['workingVolumeM3'], grossVolume=v['grossVolumeM3'], warnings=result['warnings'])
    a['gasMass'] = a['methaneMass'] + a['carbonDioxideMass']
    a['sideMass'] = a['ammoniaSide'] + a['sulfideSide']
    _close(a['dry'], a['converted'], a['residualSolids'])
    _close(a['digestate'], a['residualSolids'], a['freeWater'], a['retainedSolutes'])
    _close(a['digestate'], a['cake'], a['liquid'])
    a['massError'] = _close(a['wet'] + a['addedWater'], a['cake'], a['liquid'], a['gasMass'], a['sideMass'])
    a['waterError'] = _close(a['waterIn'] + a['addedWater'], a['reactionWater'], a['freeWater'])
    _close(a['methane'], a['captured'], a['fugitive'])
    _close(a['captured'], a['chp'], a['flare'])
    _close(a['emitted'], a['fugitive'], a['slip'])
    a['methaneError'] = _close(a['methane'], a['chpOxidized'], a['flareOxidized'], a['other'], a['emitted'])
    _close(a['fuel'], a['grossElectric'], a['grossHeat'], a['rejectedHeat'])
    _close(a['grossElectric'], a['netElectric'], a['auxElectric'])
    _close(a['grossHeat'], a['netHeat'], a['heatDemand'])
    return a


def run_ad(feeds, days, settings):
    """Screen one approved annual receiver allocation. No project or solver writes."""
    need(type(feeds) is list and 0 < len(feeds) <= 400 and type(days) is int and 1 <= days <= 366, 'adInput')
    s = _settings(settings)
    inputs = [_input(row, days, s) for row in feeds]
    need(all(b['year'] == a['year']+1 for a, b in zip(feeds, feeds[1:])), 'adInput')
    results = _engines(inputs)
    assumptions = dict(model=AD_MODEL_ID, version=AD_MODEL_VERSION, source=SOURCE.copy(),
                       days=days, settings=s, volumeBasis=results[0]['volumeBasis'],
                       inventoryRule='BLENDED_RECEIVER_RESERVE_ELIGIBLE_BIO_AND_CHONS_BEFORE_CONVERSION',
                       parity='PYTHON_TYPESCRIPT_DAILY_SDK_OUTPUTS')
    return dict(assumptions=assumptions,
                years=[_annual(row, days, r) for row, r in zip(feeds, results, strict=True)])
