"""Reconcile a real municipal export against independent mass, cash and price calculations."""
import argparse
from base64 import b64encode
from copy import deepcopy
import csv
from fractions import Fraction
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO, StringIO
import json
from math import isclose
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from zipfile import ZIP_STORED, ZipFile

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent/'profile'), str(HERE.parent/'study')]
from bounds import encode, need
from city_desk import CityDesk, adapter, pack, snapshot
from investment_audit import PRESET, verify as verify_investment
from municipal_service import build, bundle, issue, replay, restore


MEMBERS = {'report.html', 'annual.csv', 'analysis.xlsx', 'investment.json', 'project.oecity', 'manifest.json'}
CRITERIA = ('base', 'stress', 'regret')
SENSITIVITY = ('cut', 'exportPrice', *CRITERIA, 'gap', 'cost', 'loss')


def number(actual, expected):
    if expected is None:
        need(actual in ('', None, 'none'), 'Expected a missing value')
    else:
        need(type(actual) in (int, float, str) and isclose(float(actual), expected, abs_tol=1e-8, rel_tol=2e-11),
             f'Expected {expected}, received {actual}')


def balances(r):
    plan = next(p for p in r['study']['plans'] if p['share'] == r['focus'])
    stock = 0
    for row, y in zip(r['ledger'], plan['years'], strict=True):
        a = row['ad']
        for key in ('year', 'accepted', 'diverted', 'compost', 'common', 'sold', 'netElectric', 'closing'):
            number(row[key], y[key])
        number(row['opening'], stock)
        stock = row['closing']
        number(row['accepted'], row['compost'] + a['wet'])
        number(row['opening'] + row['product'], row['sold'] + row['overflow'] + stock)
        number(a['wet'] + a['addedWater'], a['cake'] + a['liquid'] + a['sideMass'] + a['gasMass'])
        city_input = row['generated'] + row['opening'] + row['addition'] + a['addedWater']
        city_output = sum(row[k] for k in ('received', 'otherProducts', 'common', 'sold', 'closing',
                                            'unresolved', 'loss', 'removed'))
        number(city_input, city_output + a['digestate'] + a['sideMass'] + a['gasMass'])
        number(a['methane'], a['emitted'] + a['chpOxidized'] + a['flareOxidized'] + a['other'])
        number(a['grossElectric'], row['blower'] + a['auxElectric'] + row['netElectric'])
        number(a['grossHeat'], a['netHeat'] + a['heatDemand'])


def prices(r):
    """Independent export-only loss per percentage point from the checked annual power series."""
    settings = r['study']['settings']
    price, real, stress = (Fraction(settings[k]) for k in ('power', 'rate', 'stress'))
    curves = {}
    for plan in r['study']['plans']:
        if plan['feasible']:
            slope = sum(max(0, Fraction(str(y['netElectric'])))*price/(1 + real/100)**i
                        for i, y in enumerate(plan['years'], 1))/100
            curves[plan['share']] = Fraction(str(plan['base'])), slope
    cuts = sorted({max(0, min(100, x)) for x in (0, stress-Fraction('0.1'), stress, stress+Fraction('0.1'), 100)})
    for cut, row in zip(cuts, r['sensitivity'], strict=True):
        number(row['cut'], cut)
        number(row['exportPrice'], price*(1-cut/100))
        base = {k:a for k,(a,b) in curves.items()}
        market = {k:a+b*cut for k,(a,b) in curves.items()}
        losses = {k:max(costs[k]-costs[j] for costs in (base,market) for j in curves) for k in curves}
        for key, costs in zip(CRITERIA, (base,market,losses), strict=True):
            winner = min(costs, key=lambda k:(costs[k], k), default=None)
            need(row[key] == winner and type(row[key]) == type(winner), 'Incorrect sensitivity rank')
        ordered = sorted(losses.values())
        number(row['gap'], ordered[1]-ordered[0] if len(ordered)>1 else None)
        number(row['cost'], market.get(r['focus']))
        number(row['loss'], losses.get(r['focus']))


def pv(y, field='pvBase'):
    return None if y['costs'] is None else y['costs'][field]


def delta(x, baseline):
    return x-baseline if x is not None and baseline is not None else None


def annual(r):
    plans = r['study']['plans']
    for p in plans:
        for row, ref in zip(p['years'], plans[0]['years'], strict=True):
            yield dict(share_pct=p['share'], year=row['year'], feasible=int(p['feasible']),
                       accepted_t=row['accepted'], diverted_t=row['diverted'], compost_t=row['compost'],
                       common_t=row['common'], sold_t=row['sold'], emitted_nm3=row['emitted'],
                       net_electric_kwh=row['netElectric'], volume_m3=row['volume'], cake_t=row['cake'],
                       liquid_t=row['liquid'], side_t=row['side'], closing_t=row['closing'],
                       remaining_m3=row['remaining'], reserve_m3=row['designMargin'],
                       pv_base_eur=pv(row), pv_stress_eur=pv(row, 'pvStress'),
                       delta_common_t=row['common']-ref['common'],
                       delta_net_electric_kwh=row['netElectric']-ref['netElectric'],
                       delta_pv_base_eur=delta(pv(row), pv(ref)),
                       delta_pv_stress_eur=delta(pv(row,'pvStress'), pv(ref,'pvStress')),
                       delta_emitted_nm3=row['emitted']-ref['emitted'], delta_sold_t=row['sold']-ref['sold'],
                       fixed_eur=pv(row, 'fixed'), processing_eur=pv(row,'processing'),
                       disposal_eur=pv(row,'disposal'), digestate_eur=pv(row,'digestate'),
                       sales_eur=pv(row,'sales'), electric_eur=pv(row,'electric'),
                       stress_electric_eur=pv(row,'stressElectric'), base_eur=pv(row,'base'),
                       stress_eur=pv(row,'stress'), factor=pv(row,'factor'))


def check_csv(r, data):
    need(data.startswith(b'\xef\xbb\xbf'), 'CSV encoding')
    reader = csv.DictReader(StringIO(data.decode('utf-8-sig'), newline=''), strict=True)
    need(len(set(reader.fieldnames)) == len(reader.fieldnames), 'Duplicate CSV headings')
    for record, expected in zip(reader, annual(r), strict=True):
        need(None not in record and None not in record.values(), 'CSV width')
        for key, value in expected.items():
            number(record[key], value)
        number(record['focus_pct'], r['focus'])
        need(record['signature'] == r['signature'] and record['basis'] == r['study']['basis']
             and record['recovery'] == r['study']['recovery'], 'CSV provenance')


def check_book(r, data):
    ns = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
    with ZipFile(BytesIO(data)) as book:
        def sheet(i):
            xml = ET.fromstring(book.read('xl/worksheets/sheet%d.xml' % i))
            need(xml.find('.//'+ns+'f') is None, 'Expected constant cells')
            values = {}
            for c in xml.iter(ns+'c'):
                key = c.get('r')
                need(key not in values, 'Repeated spreadsheet cell')
                if c.get('t') == 'inlineStr':
                    values[key] = ''.join(t.text or '' for t in c.iter(ns+'t'))
                else:
                    text = c.findtext(ns+'v')
                    values[key] = None if not text else float(text)
            return values

        def row(cells, i, fields):
            for col, expected in fields:
                value = cells.get(col+str(i))
                need(value is None or type(value) is float, 'Expected a numeric spreadsheet cell')
                number(value, expected)

        need(book.testzip() is None and len(book.namelist()) == len(set(book.namelist())), 'Workbook structure')
        tabs = [sheet(i) for i in range(1,9)]
        for i,p in enumerate(r['study']['plans'],4):
            cols = ('share','volume','capex',*CRITERIA,'diverted','common','emitted')
            row(tabs[1], i, zip('ACDEFGHIJ', (p[k] for k in cols), strict=True))
        columns = list('ABCEFGHIJKLMNOPQRSTUVWXYZ') + ['A'+c for c in 'ABCDEFGHIJ']
        for i,expected in enumerate(annual(r),4):
            row(tabs[2], i, zip(columns, expected.values(), strict=True))
        for i,y in enumerate(r['ledger'],4):
            a = y['ad']
            mass = (y['year'], y['generated'], y['opening'], y['addition'], a['addedWater'],
                    y['received'], y['otherProducts'], y['closing'], y['sold'], y['common'],
                    y['unresolved'], y['loss'], y['removed'], a['gasMass'], a['sideMass'],
                    a['cake'], a['liquid'], 0, y['accepted'], y['compost'], y['diverted'])
            energy = (y['year'], a['methane'], a['captured'], a['chpOxidized'], a['flareOxidized'],
                      a['other'], a['emitted'], 0, a['fuel'], a['grossElectric'], a['auxElectric'],
                      y['blower'], y['netElectric'], a['grossHeat'], a['rejectedHeat'],
                      a['heatDemand'], a['netHeat'])
            row(tabs[3], i, zip('ABCDEFGHIJKLMNOPQRSTU', mass, strict=True))
            row(tabs[4], i, zip('ABCDEFGHIJKLMNOPQ', energy, strict=True))
        for i,point in enumerate(r['sensitivity'],4):
            row(tabs[5], i, zip('ABCDEFGH', (point[k] for k in SENSITIVITY), strict=True))
        knobs = {tabs[6]['A'+str(i)]:tabs[6]['C'+str(i)] for i in range(4,27)}
        need(set(knobs) == set(r['study']['settings']), 'Settings coverage')
        for k,v in knobs.items():
            number(v, float(r['study']['settings'][k]))
        need(tabs[7]['B4'] == r['signature'] and tabs[7]['B5'] == r['study']['basis']
             and tabs[7]['B6'] == r['study']['recovery'], 'Workbook provenance')


class Printed(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.rows = {}, []
        self.lang = self.body = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        need(tag not in ('script', 'iframe', 'object', 'link', 'embed', 'base')
             and not any(k.startswith('on') or k == 'src' for k in a)
             and a.get('href', '#').startswith('#'), 'Expected offline report')
        if 'id' in a:
            need(a['id'] not in self.ids, 'Repeated report ID')
            self.ids[a['id']] = a
        if tag == 'html':
            self.lang = a['lang']
        elif tag == 'body':
            self.body = a
        elif tag == 'tr':
            self.rows.append(a)

    def rows_with(self, key):
        return [a for a in self.rows if 'data-'+key in a]


def check_html(r, data):
    parser = Printed()
    parser.feed(data.decode('utf-8'))
    parser.close()
    need(parser.lang == r['lang'] and parser.body['data-signature'] == r['signature']
         and parser.body['data-schema'] == 'oe-municipal/1', 'HTML context')
    number(parser.body['data-focus'], r['focus'])
    need({'executive','comparison','sensitivity','process','annual','method','sources'} <= parser.ids.keys(),
         'Missing report section')
    study = r['study']
    for key in CRITERIA:
        number(parser.ids['winner-'+key]['data-share'], study['winners'][key])
    for a,p in zip(parser.rows_with('feasible'), study['plans'], strict=True):
        need(a['data-feasible'] == str(p['feasible']).lower(), 'Eligibility mismatch')
        for k in ('share', 'capex', *CRITERIA):
            number(a['data-'+k], p[k])
    for a,s in zip(parser.rows_with('cut'), r['sensitivity'], strict=True):
        for k in ('cut', 'stress', 'regret', 'gap', 'cost', 'loss'):
            number(a['data-'+k], s[k])
    for key in ('accepted', 'diverted', 'compost'):
        number(parser.ids['sankey']['data-'+key], sum(y[key] for y in r['ledger']))
    selected = (y for y in annual(r) if y['share_pct'] == r['focus'])
    for a,y in zip(parser.rows_with('year'), selected, strict=True):
        for k,col in dict(year='year', common='common_t', sold='sold_t', net='net_electric_kwh',
                          pv='pv_base_eur', delta='delta_pv_base_eur').items():
            number(a['data-'+k], y[col])
    knobs = {a['data-key']:a['data-value'] for a in parser.rows_with('key')}
    need(knobs == study['settings'], 'HTML settings')


def refused(call, *args):
    try:
        call(*args)
    except ValueError:
        return
    raise AssertionError('Bad evidence or inputs accepted by '+call.__name__)


def audit():
    desk = CityDesk()
    checks = []

    def accept(staged):
        view = desk.commit(dict(op='commit', ticket=staged['ticket'], confirm=True))['view']
        ref = dict(id=view['doc']['id'], revision=view['doc']['revision'])
        context = desk.request(dict(op='split-context', **ref), None)
        return dict(ref, basis=context['basis'])

    ref = accept(desk.request(dict(op='plant-example'), None))
    original = desk.current(ref['id'], ref['revision'])
    raw = pack(original)
    q = dict(**ref, settings=PRESET.copy(), focus=25, lang='tr')
    r = build(desk, q)
    study = r['study']
    need(all(study[k] == v for k,v in ref.items()) and study['recovery'] == sha256(raw).hexdigest(),
         'Approved project mismatch')
    stable = {k:v for k,v in study.items() if k not in ('id', 'revision', 'title', 'recovery')}
    proof = dict(schema='oe-municipal/1', study=stable, focus=25, ledger=r['ledger'], sensitivity=r['sensitivity'],
                 parameterSources={k:v['source'] for k,v in original['current']['doc']['parameters'].items()})
    sig = sha256(encode(proof)).hexdigest()
    need(r['signature'] == sig and r['lang'] == 'tr', 'Report signature')
    checks.append('approved-inputs')
    need(verify_investment(study, PRESET, False) == dict(base=75, stress=0, regret=25), 'Teaching outcomes')
    checks.append('five-plan-costs')
    balances(r)
    checks.append('annual-balances')
    prices(r)
    need([s['regret'] for s in r['sensitivity'][2:4]] == [25,0], 'Expected price switch')
    checks.append('sensitivity')

    files = issue(desk, q)
    need(set(files) == MEMBERS and files['project.oecity'] == raw and files['investment.json'] == encode(study),
         'Package inputs')
    stamps = {k:sha256(data).hexdigest() for k,data in files.items() if k != 'manifest.json'}
    manifest = dict(schema='oe-municipal/1', lang='tr', focus=25, basis=ref['basis'], recovery=study['recovery'],
                    signature=sig, files=stamps, externalAcceptance='NOT_ASSERTED')
    need(json.loads(files['manifest.json']) == manifest, 'Manifest mismatch')
    check_csv(r, files['annual.csv'])
    checks.append('csv-annual')
    check_book(r, files['analysis.xlsx'])
    checks.append('xlsx-numeric')
    check_html(r, files['report.html'])
    for lang in ('en', 'de'):
        localized = issue(desk, dict(q, lang=lang))
        need(localized['report.html'] != files['report.html'], 'Missing localization')
        check_html(dict(r,lang=lang), localized['report.html'])
        check_book(r, localized['analysis.xlsx'])
    checks.append('localized-html')
    archive = bundle(files)
    with ZipFile(BytesIO(archive)) as z:
        need(len(z.namelist()) == len(MEMBERS) and all(i.compress_type == ZIP_STORED
             and z.read(i) == files[i.filename] for i in z.infolist()), 'Package layout')
    need(bundle(issue(desk, q)) == archive and replay(archive) == r, 'Non-reproducible export')
    checks.append('deterministic-package')

    copied = accept(desk.request(dict(op='restore-copy', data=b64encode(raw).decode('ascii')), None))
    need(copied['id'] != ref['id'] and copied['basis'] == ref['basis'], 'Copy identity')
    revived = restore(desk, copied, archive)
    need(revived == dict(copied, settings=PRESET, focus=25, signature=sig)
         and build(desk, dict(q, **copied))['signature'] == sig, 'Recovery on a fresh identity')
    changed = deepcopy(snapshot(original['current']))
    changed['doc']['id'] = 'elsewhere'
    changed['doc']['parameters']['basePopulation']['value'] = 50000
    other = accept(desk.stage(adapter(op='review', **changed)))
    need(other['basis'] != ref['basis'], 'Expected a different study')
    refused(restore, desk, other, archive)
    checks.append('verified-copy')

    closed = dict(q, settings=dict(PRESET,horizon='20'), focus=100)
    rejected = build(desk, closed)
    need(all(v is None for v in verify_investment(rejected['study'], closed['settings'], False).values()),
         'Rejected alternatives were priced')
    balances(rejected)
    prices(rejected)
    rejected_files = issue(desk, closed)
    check_csv(rejected, rejected_files['annual.csv'])
    check_book(rejected, rejected_files['analysis.xlsx'])
    check_html(rejected, rejected_files['report.html'])
    checks.append('rejected-plans')
    for bad in (dict(focus=False), dict(focus=33), dict(focus=25.0), dict(lang='xx'), dict(basis='0'*64),
                dict(revision=ref['revision']+1), dict(plans=[]), dict(settings=dict(PRESET, power='nan'))):
        refused(issue, desk, dict(q, **bad))
    checks.append('invalid-inputs')
    for name in sorted(MEMBERS):
        altered = dict(files)
        altered[name] += b' '
        refused(replay, bundle(altered))
    # A new, consistent manifest must not legitimize a substituted annual result.
    altered = dict(files)
    altered['annual.csv'] = files['annual.csv'].replace(b'4500', b'4200', 1)
    need(altered['annual.csv'] != files['annual.csv'], 'Tamper test setup')
    stamps['annual.csv'] = sha256(altered['annual.csv']).hexdigest()
    altered['manifest.json'] = encode(manifest)
    refused(restore, desk, ref, bundle(altered))
    refused(replay, archive[:-1])
    refused(replay, archive+b' ')
    need(pack(desk.current(ref['id'],ref['revision'])) == raw and not desk.pending, 'Audit changed the city')
    checks.append('altered-evidence')
    return dict(schemaVersion=1, scope='MUNICIPAL_REPLAY', status='PASS', cases=len(checks),
                checks=checks, signature=sig, externalAcceptance='NOT_ASSERTED')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    report = audit()
    with args.out.open('xb') as f:
        f.write(encode(report))
    print('Municipal replay PASS', report['signature'])
