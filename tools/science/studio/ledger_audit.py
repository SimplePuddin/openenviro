"""Negative controls for the read-only ledger check. No files are imported into a project."""
from base64 import b64encode
from copy import deepcopy
from hashlib import sha256

from bounds import encode, need
from ledger_check import first_difference


def query(doc):
    return dict(op='outlet-check', inputs=doc['inputs'], term=doc['term'], confirm=True,
                record=b64encode(encode(doc)).decode(), printed=sha256(encode(doc)).hexdigest())


def match(desk, doc):
    q = query(doc)
    result = desk.request(deepcopy(q), None)
    expected = dict(schema='oe-outlet-check/1', status='MATCH', sha256=q['printed'], printed=True,
                    choice=doc['choice'], firstYear=doc['firstYear'], endYear=doc['endYear'],
                    years=len(doc['years']), covered=sum(y['covered'] for y in doc['years']),
                    cost=doc['selected']['cost'], winners=len(doc['winners']),
                    projectWritten=False, externalAcceptance='NOT_ASSERTED')
    need(encode(result)==encode(expected), 'Reopened brief differs')
    return len(doc['years'])


def mutations(doc):
    # Every leaf is disputed independently, including exact zeroes, both
    # electricity prices, the ordered list of winners and each individual year.
    count = 0
    def walk(x, path):
        nonlocal count
        if isinstance(x, (list, dict)):
            for k in range(len(x)) if isinstance(x, list) else x:
                walk(x[k], path+[k])
            return
        trial = deepcopy(doc)
        target = trial
        for k in path[:-1]:
            target = target[k]
        target[path[-1]] = None if x is not None else False
        diff = first_difference(trial, encode(trial), doc)
        need(diff, 'Changed value accepted')
        if path[0]=='years':
            need(diff==('year',doc['years'][path[1]]['year']), 'Wrong year')
        count += 1
    walk(doc, [])
    return count


def reject(desk, doc):
    q = query(doc)
    raw = encode(doc)
    failures = []
    def refuse(name, *, blob=raw, reason=None, year=None, omit=None, **change):
        trial = dict(q, record=b64encode(blob).decode())
        trial.update(change)
        if omit:
            del trial[omit]
        try:
            result = desk.request(deepcopy(trial), None)
        except ValueError:
            need(reason is None, 'Missing diagnostic '+name)
        else:
            expected = dict(schema='oe-outlet-check/1', status='MISMATCH', reason=reason, year=year,
                            sha256=sha256(blob).hexdigest(), projectWritten=False, externalAcceptance='NOT_ASSERTED')
            need(reason and encode(result)==encode(expected), 'Changed ledger accepted '+name)
        failures.append(name)
    for k in q:
        if k!='op':
            refuse('absent-'+k,omit=k)
    for n, v in enumerate((1, False, None, 'true', [])):
        refuse('confirmation-'+str(n),confirm=v)
    refuse('unknown-field', consent=True)
    refuse('unexpected-result', years=doc['years'])
    refuse('extra-context', inputs=dict(q['inputs'],selected=doc['selected']))
    refuse('bad-stamp', printed='a'*63)
    refuse('wrong-stamp', printed='0'*64, reason='printed')
    refuse('invalid-base64',record='!')
    for name, blob in [('empty',b''),('over-limit',b' '*1048577),('invalid-utf8',b'\xff'),
            ('duplicate',b'{"capital":0,'+raw[1:]), ('nested-duplicate',raw.replace(b'"base":',b'"base":0,"base":',1)),
            ('object-key',b'{"constructor":1}'),('underflow',b'{"x":1e-999}'),('overflow',b'{"x":1e999}'),
            ('not-finite',b'{"x":NaN}'),('depth',b'['*40+b']'*40),('incomplete',raw[:-4]),('array',b'[]'),
            ('wrong-schema',encode(dict(doc,schema='oe-outlet-regret/1'))),('wrong-language',encode(dict(doc,lang='fr')))]:
        refuse(name,blob=blob)
    for key in ('id','basis','recovery','revision','settings','focus','offer','review','ranges','freight','outlet'):
        changed=deepcopy(doc)
        changed['inputs'][key]=None
        refuse('changed-'+key,blob=encode(changed),reason='context')
    refuse('other-term',term=dict(doc['term'],source='Other'),reason='context')
    refuse('other-offer',inputs=dict(doc['inputs'],offer=dict(doc['inputs']['offer'],annual='6550')),reason='context')
    stale=dict(doc['inputs'],revision=2)
    refuse('stale-revision',inputs=stale,blob=encode(dict(doc,inputs=stale)))
    refuse('wrong-share',blob=encode(dict(doc,choice=dict(doc['choice'],share=True))),reason='choice')
    refuse('other-tariff',blob=encode(dict(doc,choice=dict(doc['choice'],tariff='delivered'))),reason='year',year=2031)
    refuse('not-eligible',blob=encode(dict(doc,choice=dict(doc['choice'],share=100))),reason='choice')
    refuse('wrong-start',blob=encode(dict(doc,choice=dict(doc['choice'],start=2032))),reason='choice')
    # The digest always describes the bytes actually presented. A replacement
    # digest alone must never turn an inconsistent record into a passing one.
    def changed(name, reason, year=None, **edits):
        blob=encode(dict(doc,**edits))
        refuse(name, blob=blob, printed=sha256(blob).hexdigest(), reason=reason, year=year)
    changed('missing-year','length',years=doc['years'][:-1])
    changed('duplicate-year','length',years=doc['years']+[doc['years'][-1]])
    changed('reversed-years','year',2031,years=doc['years'][::-1])
    for i in (0,4,9):
        rows=deepcopy(doc['years'])
        rows[i]['pv']['stress'] += .01
        changed('cent-'+str(i),'year',2031+i,years=rows)
    for market in ('base','stress'):
        plan=deepcopy(doc['selected'])
        plan['cost'][market] += .01
        changed('total-'+market,'plan',selected=plan)
    changed('winner-removed','summary',winners=doc['winners'][1:])
    changed('false-acceptance','summary',externalAcceptance='PASS')
    changed('zero-instead-of-false','summary',projectWritten=0)
    changed('extra-field','format',comment='unissued')
    refuse('line-break',blob=raw+b'\n',reason='format')
    refuse('rounded-alias',blob=raw.replace(b'6500.0,',b'6500.0000000000001,',1),reason='format')
    need(len(set(failures))==len(failures),'Duplicate probe')
    return failures
