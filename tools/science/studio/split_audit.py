"""Reproduce the exclusive feed example on a fresh CityDesk, without a browser or optional solver."""
import argparse
from base64 import b64encode
from copy import deepcopy
from math import isclose
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent/'profile'), str(HERE.parent/'study')]
from bounds import encode, need, sha
from city_desk import CityDesk, adapter, pack, snapshot
from split_service import LIMITS


PRESET = dict(share='50', capacity='10', conversion='60', capture='90', chp='80',
              water='0.1', aux='25', cakeLimit='2000', liquidLimit='3000', reactor='500')


def close(actual, expected):
    need(type(actual) in (float, int) and isclose(actual, expected, abs_tol=1e-8, rel_tol=1e-11),
         f'Feed split expected {expected}, got {actual}')


def verify_years(report):
    need(report['schema']=='oe-feed-split/1' and report['projectWritten'] is False and
         report['scenario']=='SYNTHETIC_SCREENING' and len(report['years']) == 20 and
         report['assumptions']['parity']=='PYTHON_TYPESCRIPT_DAILY_SDK_OUTPUTS', 'Scope')
    stock = 0
    space = 500000
    for i,y in enumerate(report['years']):
        a = y['ad']
        need(y['year']==a['year']==2031+i and not any(k in y for k in ('total','revenue','credit')), 'Scope')
        close(y['generated'], 36500)
        close(y['accepted'], y['compost']+y['diverted'])
        close(y['requested'], y['diverted']+y['spill'])
        close(y['diverted'], a['wet'])
        close(y['product'], y['compost']*0.525)
        close(y['opening'], stock)
        close(y['opening']+y['product'], y['sold']+y['closing']+y['overflow'])
        stock = y['closing']
        close(y['common'], 23240+y['returned'])
        space -= y['common']*1.375
        close(y['remaining'], space)
        close(y['baseline']['remaining'], 500000-((i+1)*23665-100)*1.375)
        close(a['cake'], y['cakeSent']+y['cakeOpen'])
        close(a['liquid'], y['liquidSent']+y['liquidOpen'])
        close(a['wet']+a['addedWater'], a['digestate']+a['gasMass']+a['sideMass'])
        close(a['methane'], a['emitted']+a['chp']*.98+a['flare']*.99)
        close(a['waterIn']+a['addedWater'], a['freeWater']+a['reactionWater'])
        close(y['netElectric'], a['grossElectric']-a['auxElectric']-y['blower'])
        close(y['cityError'], 0)


def audit():
    desk = CityDesk()
    def call(**q):
        return desk.request(q, None)
    def accept(staged):
        return desk.commit(dict(op='commit', ticket=staged['ticket'], confirm=True))['view']
    def key(v):
        return dict(id=v['doc']['id'], revision=v['doc']['revision'])
    view = accept(call(op='plant-example'))
    base = key(view)
    book = desk.current(base['id'], base['revision'])
    raw = pack(book)
    ctx = call(op='split-context', **base)
    ref = dict(base, basis=ctx['basis'])
    def study(settings, identity=ref):
        report = call(op='feed-split', **identity, settings=settings)
        verify_years(report)
        need(pack(book) == raw and not desk.pending, 'Study mutated the original project')
        return report
    def refused(query):
        try:
            call(**query)
        except ValueError:
            return
        raise ValueError('Invalid study was accepted')
    # Hand reference, independent of the engine. Wet feed 2250 t, water 1125 t,
    # 900 t VS, 450 t eligible, 270 t converted. Solve C,H,O,N,S balances
    # for CH4 and CO2, then split remaining water, solids and soluble equivalents.
    original = study(PRESET)
    row = original['years'][0]
    for name, value in dict(diverted=2250, compost=2250, product=1181.25, common=23371.25,
                            remaining=467864.53125, reactorMargin=-500, blower=1208.876351282311,
                            netElectric=268185.6924916548).items():
        close(row[name], value)
    for name, value in dict(eligible=450, converted=270, volume=1000, methane=132258.03456812658,
                            co2=114650.558271174, emitted=15368.383616816309, cake=943.7576523715625,
                            liquid=1210.0306094862497, reactionWater=62.70041954256008,
                            netHeat=306558.97153478523).items():
        close(row['ad'][name], value)
    need(original['firstLimit']==2031 and row['flags']==['reactor'] and original['firstShortfall'] is None
         and original['firstFull']==original['baselineFirstFull']==2046, 'Capacity review')
    need(next(v['year'] for v in original['years'] if v['designMargin']<0)==2045, 'Reserve')
    checks = ['annual-split']
    variants = {
        'zero': (dict(share='0'), lambda y: y['common']==y['baseline']['common'] and not y['ad']['wet']),
        'full': (dict(share='100', capacity='15'), lambda y: y['diverted']==4500 and not y['product']),
        'spill': (dict(share='100', capacity='5'), lambda y: y['spill']==3000 and 'adCapacity' in y['flags']),
        'closed': (dict(capacity='0'), lambda y: y['compost']==4500 and y['spill']==2250),
        'open': (dict(cakeLimit='0', liquidLimit='0'), lambda y: y['cakeOpen']>0 and y['liquidOpen']>0
                 and y['common']==23371.25 and not y['cakeSent'] and not y['liquidSent']),
        'no-capture': (dict(capture='0'), lambda y: y['ad']['emitted']==y['ad']['methane']
                       and not y['ad']['grossElectric'] and y['netElectric']<0),
        'no-conversion': (dict(conversion='0'), lambda y: not y['ad']['methane'] and y['ad']['digestate']==2475),
        'flare-only': (dict(chp='0'), lambda y: y['ad']['flare']>0 and not y['ad']['chp']),
        'exact-volume': (dict(reactor='1000'), lambda y: not y['reactorMargin'] and 'reactor' not in y['flags']),
        'fraction': (dict(share='33.333333',capacity='4.125'), lambda y: y['diverted']==1237.5 and y['spill']>0)
    }
    for label,(change, verify) in variants.items():
        variant = study(dict(PRESET, **change))
        need(all(verify(r) for r in variant['years']), label)
        checks.append(label)
    copy = accept(call(op='restore-copy', data=b64encode(raw).decode('ascii')))
    duplicate = study(PRESET, dict(key(copy), basis=ctx['basis']))
    need(duplicate['id']!=ref['id'] and duplicate['years']==original['years'], 'Copy replay')
    checks.append('reopened')
    query = dict(op='feed-split', **ref, settings=PRESET)
    for k in LIMITS:
        for bad in (None, True, '', '-1', 'NaN', '1e2', '0.0000001', str(LIMITS[k]+1)):
            refused(dict(query, settings=dict(PRESET, **{k:bad})))
    for change in (dict(revision=2), dict(basis='0'*64), dict(years=[]), dict(settings={}),
                   dict(settings=dict(PRESET, grossElectric='0'))):
        refused(dict(query, **change))
    # The declared substrate requires sulfur. Even a zero conversion must
    # not make an incompatible declaration valid for a positive AD feed.
    state = deepcopy(snapshot(view))
    state['doc']['id']='no-sulfur'
    state['flow']['parts'][1]['S']='0'
    invalid = accept(desk.stage(adapter(op='review', **state)))
    other = key(invalid)
    refused(dict(query, **other))
    refused(dict(query, **other, basis=call(op='split-context', **other)['basis'], settings=dict(PRESET, conversion='0')))
    # Keep one growing calendar separate from the 12 fixed-input comparisons.
    # Before closure the same sorter supplies 50% x 40% x 90% of generated mass.
    growing = deepcopy(snapshot(view))
    growing['doc']['id'] = 'growing'
    growing['doc']['parameters']['annualPopulationGrowth']['value'] = .02
    growing['doc']['parameters']['basePopulation']['value'] = 50000
    growing['tail']['end'] = '2048'
    identity = key(accept(desk.stage(adapter(op='review', **growing))))
    growth = call(op='split-context', **identity)
    annual = call(op='feed-split', **identity, basis=growth['basis'], settings=dict(PRESET, capacity='6'))['years']
    for i, operating in enumerate(annual):
        feed = min(4500, 18250*1.02**(i+1)*.18) if i < 18 else 0
        close(operating['accepted'], feed)
        close(operating['diverted'], min(feed/2, 1800))
        close(operating['compost']+operating['diverted'], feed)
        close(operating['cityError'], 0)
        if i >= 18:
            for k in ('methane','digestate','volume','auxElectric','netElectric','heatDemand'):
                close(operating['ad'][k], 0)
    idle = [r['year'] for r in annual if not r['accepted']]
    first_spill = next(r['year'] for r in annual if r['spill'])
    need(first_spill==2035 and idle==[2049,2050], 'Operating calendar')
    need(len(checks)==12 and pack(book)==raw and not desk.pending, 'Audit scope')
    return dict(schemaVersion=1, status='PASS', scope='EXCLUSIVE_FEED_BALANCES', cases=len(checks),
                checks=checks, years=len(original['years']), growthFirstSpill=first_spill, idleYears=idle,
                parity='PYTHON_TYPESCRIPT_AD',
                externalAcceptance='NOT_ASSERTED', baselineFeed=row['accepted'], designAD=row['diverted'],
                designCompost=row['compost'], designProduct=row['product'],
                reportSha256=sha(dict(years=original['years'], settings=original['settings'], basis=ctx['basis'])))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, required=True)
    args = cli.parse_args()
    result = audit()
    with args.out.open('xb') as f:
        f.write(encode(result)+b'\n')
    print('FEED SPLIT PASS', result['cases'], result['reportSha256'])
