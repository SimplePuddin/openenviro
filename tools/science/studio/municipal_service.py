"""Private, reproducible investment report from an approved city and explicit assumptions."""
from base64 import b64encode
from decimal import Decimal as D, localcontext
from io import BytesIO
from zipfile import BadZipFile, ZIP_STORED, ZipFile, ZipInfo

from bounds import encode, fields, need, parse, sha
from bridge import digest
from city_desk import CityDesk, pack
from investment_service import SHARES, _amount, _cash, _rank, _settings, solve

SCHEMA = 'oe-municipal/1'
MAX_PACKAGE = 24 * 1024**2
NAMES = ('manifest.json', 'project.oecity', 'investment.json', 'annual.csv', 'analysis.xlsx', 'report.html')


def _sensitivity(study, focus):
    """Reprice only positive net exports, with no changes to dispatch or eligibility."""
    n = len(study['years'])
    _, terms, _ = _settings(study['settings'], n)
    stress = terms['stress']
    step = D('0.1')
    cuts = sorted({D(0), max(D(0), stress-step), stress, min(D(100), stress+step), D(100)})
    cases = []
    with localcontext() as ctx:
        ctx.prec = 90
        # Keep the exact investment ranking rule, including unrounded discounted
        # flows, tie breaking, zero exports and installed plants in idle years.
        for cut in cuts:
            market = dict(terms, stress=cut)
            plans = []
            for plan in study['plans']:
                p = dict(share=plan['share'], feasible=plan['feasible'], base=None, stress=None, regret=None)
                if p['feasible']:
                    base = low = D(str(plan['volume']))*terms['capital']
                    for t, year in enumerate(plan['years'], 1):
                        costs = _cash(year, market, plan['volume'] > 0, t)
                        base += costs['pvBase']
                        low += costs['pvStress']
                    p.update(base=base, stress=low)
                plans.append(p)
            winners = _rank(plans)
            selected = plans[SHARES.index(focus)]
            losses = sorted(p['regret'] for p in plans if p['feasible'])
            if cut == stress:
                need(winners == study['winners'] and all(
                    all(a[k] == b[k] for k in ('base', 'stress', 'regret'))
                    for a, b in zip(plans, study['plans'], strict=True)), 'reprice')
            cases.append(dict(cut=float(cut), exportPrice=_amount(terms['power']*(1-cut/100)),
                              **winners, gap=losses[1]-losses[0] if len(losses)>1 else None,
                              cost=selected['stress'], loss=selected['regret']))
    return cases


def build(desk, q):
    fields(q, 'id revision basis settings focus lang')
    focus, lang = q['focus'], q['lang']
    need(type(focus) is int and focus in SHARES and lang in ('tr', 'en', 'de'), 'report')
    params = {k: q[k] for k in ('id', 'revision', 'basis', 'settings')}
    study, ledger = solve(desk, dict(op='investment', **params), focus)
    doc = desk.current(q['id'], q['revision'])['current']['doc']
    result = dict(schema=SCHEMA, focus=focus, ledger=ledger, sensitivity=_sensitivity(study, focus),
                  parameterSources={k: v['source'] for k, v in doc['parameters'].items()})
    stable = {k: v for k, v in study.items() if k not in ('id', 'revision', 'recovery', 'title')}
    return dict(result, study=study, lang=lang, signature=sha(dict(result, study=stable)))


def _files(desk, report):
    from municipal_html import render
    from municipal_tables import csv_bytes, workbook

    study = report['study']
    project = pack(desk.current(study['id'], study['revision']))
    need(digest(project) == study['recovery'], 'conflict')
    files = {'project.oecity': project, 'investment.json': encode(study),
             'annual.csv': csv_bytes(report), 'analysis.xlsx': workbook(report),
             'report.html': render(report)}
    stamps = {k: digest(v) for k, v in files.items()}
    files['manifest.json'] = encode(dict(schema=SCHEMA, lang=report['lang'], focus=report['focus'],
        signature=report['signature'], basis=study['basis'], recovery=study['recovery'], files=stamps,
        externalAcceptance='NOT_ASSERTED'))
    return files


def issue(desk, q):
    return _files(desk, build(desk, q))


def bundle(files):
    need(set(files) == set(NAMES), 'members')
    out = BytesIO()
    with ZipFile(out, 'w', allowZip64=False) as archive:
        for name in NAMES:
            data = files[name]
            need(type(data) is bytes and 0 < len(data) <= MAX_PACKAGE-out.tell(), 'size')
            info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.compress_type = ZIP_STORED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data)
    need(out.tell() <= MAX_PACKAGE, 'size')
    return out.getvalue()


def _read(raw):
    # Exactly six stored members. Never extract paths, load formulas or run supplied HTML.
    need(type(raw) is bytes and 0 < len(raw) <= MAX_PACKAGE and raw.startswith(b'PK\x03\x04'), 'size')
    need(raw[-22:-18] == b'PK\x05\x06' and raw[-2:] == b'\x00\x00'
         and int.from_bytes(raw[-12:-10], 'little') == len(NAMES)
         and int.from_bytes(raw[-10:-6], 'little') < 1024, 'members')
    with ZipFile(BytesIO(raw)) as archive:
        need(tuple(archive.namelist()) == NAMES, 'members')
        need(all(i.compress_type == ZIP_STORED and not i.flag_bits
                 and 0 < i.file_size == i.compress_size for i in archive.infolist())
             and sum(i.file_size for i in archive.infolist()) < len(raw), 'storage')
        files = {name: archive.read(name) for name in NAMES}
    need(bundle(files) == raw, 'encoding')
    return files


def replay(raw):
    """Rebuild from input-only city history and settings in a new, unlinked desk."""
    try:
        files = _read(raw)
        meta = parse(files['manifest.json'], 4096)
        fields(meta, 'schema lang focus signature basis recovery files externalAcceptance')
        need(meta['schema'] == SCHEMA and meta['externalAcceptance'] == 'NOT_ASSERTED'
             and meta['files'] == {n:digest(files[n]) for n in NAMES[1:]}
             and meta['recovery'] == meta['files']['project.oecity'], 'manifest')
        old = parse(files['investment.json'], 4*1024**2)
        need(type(old) is dict and old.get('schema') == 'oe-investment/1', 'study')
        sandbox = CityDesk()
        staged = sandbox.request(dict(op='restore-copy', data=b64encode(files['project.oecity']).decode('ascii')), None)
        view = sandbox.commit(dict(op='commit', ticket=staged['ticket'], confirm=True))['view']
        doc = view['doc']
        result = build(sandbox, dict(id=doc['id'], revision=doc['revision'], basis=meta['basis'],
                                     settings=old['settings'], focus=meta['focus'], lang=meta['lang']))
        need(result['signature'] == meta['signature'] and _files(sandbox, result) == files, 'replay')
        return result
    except (BadZipFile, KeyError, TypeError, ValueError, EOFError, IndexError, UnicodeError,
            OverflowError, RuntimeError, RecursionError, OSError) as exc:
        raise ValueError('package') from exc


def restore(desk, q, raw):
    """Only matching settings and the selected share can enter an existing project."""
    fields(q, 'id revision basis')
    ctx = desk.request(dict(op='split-context', id=q['id'], revision=q['revision']), None)
    need(q['basis'] == ctx['basis'], 'conflict')
    proof = replay(raw)
    need(proof['study']['basis'] == ctx['basis'], 'basis')
    return dict(**q, settings=proof['study']['settings'], focus=proof['focus'], signature=proof['signature'])


def download(desk, data):
    fields(data, 'query kind consent')
    kind = data['kind']
    names = {'html':('report.html', 'text/html; charset=utf-8'),
             'xlsx':('analysis.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
             'csv':('annual.csv', 'text/csv; charset=utf-8'),
             'zip':(None, 'application/zip')}
    need(type(kind) is str and kind in names and data['consent'] is (kind == 'zip'), 'consent')
    member, mime = names[kind]
    files = issue(desk, data['query'])
    raw = bundle(files) if kind == 'zip' else files[member]
    return raw, mime, 'OpenEnviro_Municipal.'+kind
