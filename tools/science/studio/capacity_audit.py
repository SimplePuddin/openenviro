"""Real city transactions, historical envelopes and independent mixed-feed checks."""
from base64 import b64encode
from copy import deepcopy
from fractions import Fraction
from math import isclose, ceil
from tempfile import TemporaryDirectory

from workspace import Workspace, digest, encode, need
from city_desk import CityDesk, snapshot, pack
from city_format import read_history


def audit():
    checks, rejected, legacy = [], [], []
    desk = CityDesk()
    call = lambda op, **q: desk.request(dict(op=op, **q), None)
    commit = lambda p: call('commit', ticket=p['ticket'], confirm=True)['view']
    view = commit(call('plant-example'))
    key = dict(id=view['doc']['id'], revision=1)
    book = desk.books[key['id']]
    original = pack(book)
    inquiry = dict(op='capacity-preview', **key, city={}, lang='tr', question='Nüfus 110000 kişi olursa?',
                   source='Teaching case', date='2030-02-28', policy=dict(mode='cover'))
    ask = lambda **extra: call(**{**inquiry, **extra})
    def refuse(label, fn):
        before = pack(book)
        try:
            fn()
        except ValueError:
            need(before==pack(book), 'Failed transaction changed project')
            rejected.append(label)
        else:
            raise AssertionError('Accepted '+label)

    for i, keys in enumerate(['doc facility','doc facility routing','doc facility routing flow',
           'doc facility routing flow tail','doc facility routing flow tail plant'],1):
        source = {k:view[k] for k in keys.split()}
        raw = pack(dict(current=source, past=[], future=[]))
        need(raw.startswith(('OE-CITY/'+str(i)+'\n').encode()), 'Legacy header')
        other = CityDesk()
        ticket = other.request(dict(op='restore-copy', data=b64encode(raw).decode()),None)['ticket']
        other.request(dict(op='commit',ticket=ticket,confirm=True),None)
        need(pack(other.books[key['id']])==raw, 'Legacy roundtrip')
        if i==1:
            refuse('no-route',lambda: other.request(inquiry,None))
        else:
            review=other.request(inquiry,None)
            need(review['report']['target']==2 and review['report']['base']==digest(raw),'Legacy demand')
        legacy.append(i)
    checks.append('five-history-versions')
    manual=dict(mode='manual',gate='C',value='8030',days='365',unit='t/year')
    for name, value in [
            ('blank-source',dict(source=' ')), ('source-control',dict(source='x\ny')),
            ('bad-date',dict(date='2031-02-29')), ('date-type',dict(date=True)),
            ('unit',dict(question='Nüfus 110000 kg olursa?')), ('range-command',dict(question='Nüfus 1-20 kişi olursa?')),
            ('external-command',dict(question='https://invalid.example')), ('both',dict(city={'basePopulation':'120000'})),
            ('partial',dict(question='Nüfus 100000 kişi olursa? SAVE')), ('new-output',dict(result={})),
            ('wrong-language',dict(lang='en')), ('fake-lang',dict(lang=1)),
            ('revision-bool',dict(revision=True)), ('wrong-project',dict(id='city-another')),
            ('future',dict(revision=2)), ('plan-edit',dict(question='',city={'yield':'100'})),
            ('fractional-people',dict(question='',city={'basePopulation':'110000.2'})),
            ('grouping',dict(question='',city={'basePopulation':'110,000'})),
            ('mixed',dict(question='',city={'baseWasteRate':'1.2,4'})),
            ('negative',dict(question='',city={'baseWasteRate':'-1'})),
            ('underflow',dict(question='',city={'baseWasteRate':'1e-999'})),
            ('percent',dict(question='',city={'annualPopulationGrowth':'-101'})),
            ('missing',dict(question='',city={'baseWasteRate':''})),
            ('nan',dict(question='',city={'baseWasteRate':'NaN'})),
            ('injected',dict(policy={'mode':'cover','capacity':'1'})),
            ('wrong-mode',dict(policy={'mode':'force'}))]:
        refuse(name,lambda:ask(**value))
    for name, override in [('days0',dict(days='0')),('days367',dict(days='367')),('days-bool',dict(days=True)),
            ('days-decimal',dict(days='2.5')),('unknown-gate',dict(gate='F')),('manual-source',dict(source='x')),
            ('power-unit',dict(unit='kW')),('missing-unit',dict(unit=None)),('limit-bool',dict(value=False)),
            ('unrepresentable',dict(value='8029')),('tiny',dict(value='0.0000001')),
            ('negative-limit',dict(value='-1')),('too-large',dict(value='366000001')),
            ('out-of-domain',dict(value='1000001',unit='t/open-day'))]:
        refuse(name,lambda:ask(policy={**manual,**override}))
    checks.append('strict-units-and-inputs')
    stable = ask(question='')
    need(stable['ticket'] is None and stable['binding'] is None,'Unchanged city')
    zero = ask(question='',policy={**manual,'value':'0'})
    need(all(y['limits']==['C'] and y['gates']['C']['margin']==-7300 for y in zero['report']['annual']),'Explicit zero')
    hold = ask(policy={'mode':'hold'})
    need(all(y['limits']==['C','common'] for y in hold['report']['annual']),'Retained capacity')
    one = ask(policy=manual)
    need(all(y['limits']==['common'] for y in one['report']['annual']),'Remaining limit')
    for unit,value in [('t/open-day','21,999999'),('t/open-day','22'),('t/open-day','22.000001')]:
        p = ask(policy={**manual,'unit':unit,'value':value})
        need(p['report']['annual'][0]['limits']==(['C','common'] if ',' in value else ['common']), 'Threshold')
    leap = ask(question='',policy={**manual,'value':'20','days':'366','unit':'t/open-day'})
    need(leap['report']['gates'][2]['annual']==7320,'Operating days')
    checks.append('zero-equality-and-manual-days')
    growing = ask(question='',city={'annualPopulationGrowth':'2','baseWasteRate':'1,1'})
    rows = growing['report']['annual']
    need(len(rows)==20 and all(not y['limits'] for y in rows),'Automatic sizing')
    for i,y in enumerate(rows,1):
        for tag,share in [('A',.5),('B',.3),('C',.2),('common',.74)]:
            need(isclose(y['gates'][tag]['demand'],110*365*1.02**i*share,rel_tol=1e-11),'Growth oracle')
    for g,share in zip(growing['report']['gates'],[.5,.3,.2,.74],strict=True):
        need(g['peakYear']==2050 and Fraction(g['rate'])==Fraction(ceil(110*1.02**20*share*1e6),10**6),'Ceiling oracle')
    checks.append('growth-and-upward-rounding')
    for lang,prompt in [('en','What if population is 110000 people?'),('de','Was wäre bei 1,1 kg/Person/Tag?')]:
        p=ask(lang=lang,question=prompt)
        need(p['report']['gates'][2]['annual']==8030, 'Language')
    checks.append('three-languages')
    p=ask()
    call('cancel',ticket=p['ticket'])
    def args(p):
        return dict(op='capacity-apply',**key,ticket=p['ticket'],binding=p['binding'],confirm=True)
    refuse('cancelled',lambda:call(**args(p)))
    p=ask()
    need(digest(encode(p['report']))==p['binding'] and pack(book)==original,'Bound review')
    need([s['rate'] for s in p['report']['gates']]==['60','40','22','81.4'],'Simultaneous shortage')
    for year,y in enumerate(p['report']['annual'],2031):
        need(y['year']==year and y['oldLimits']==[] and y['projected']==['C','common'] and not y['limits'] and
             y['gates']['C']['prior']==-730 and isclose(y['gates']['common']['prior'],-511),'Teaching year')
    refuse('ordinary-commit',lambda:commit(p))
    for name,edit in [('false',dict(confirm=False)),('numeric',dict(confirm=1)),('unbound',dict(binding='')),
                      ('different-plan',dict(binding=one['binding'])),('different-id',dict(id='other')),
                      ('new-value',dict(value='22')),('other-revision',dict(revision=2))]:
        refuse(name,lambda:call(**{**args(p),**edit}))
    before=deepcopy(book['past'])
    book['past'].append(snapshot(view))
    refuse('different-history',lambda:call(**args(p)))
    book['past']=before
    checks.append('consent-and-cancel')
    state=call(**args(p))
    changed=pack(book)
    need(digest(changed)==p['report']['recovery'] and state['undo'] and not state['redo'] and
         state['view']['doc']['revision']==2 and state['view']['fields']['basePopulation']=='110000','One revision')
    refuse('reuse',lambda:call(**args(p)))
    refuse('stale-review',lambda:call(**args(one)))
    refuse('old-export',lambda:call('route-csv',**key))
    checks.append('approval-and-stale-refusal')
    back=call('undo',id=key['id'],revision=2)
    need(back['view']['routing']==view['routing'] and back['view']['fields']==view['fields'] and back['redo'],'Undo')
    restored=CityDesk()
    ticket=restored.request(dict(op='restore-copy',data=b64encode(pack(book)).decode()),None)['ticket']
    restored.request(dict(op='commit',ticket=ticket,confirm=True),None)
    redo=restored.request(dict(op='redo',id=key['id'],revision=3),None)['view']
    need(redo['doc']['revision']==4 and redo['fields']==state['view']['fields'] and
         redo['routeStudy']==state['view']['routeStudy'],'Redo replay')
    checks.append('fresh-session-redo')
    corrupted=read_history(pack(book))
    corrupted['future'][0]['routeStudy']={}
    body=encode(corrupted)
    bad=b'OE-CITY/5\n'+digest(body).encode()+b'\n'+body
    refuse('rehash-result',lambda:call('restore-copy',data=b64encode(bad).decode()))
    refuse('corrupt',lambda:call('restore-copy',data=b64encode(changed[:-1]).decode()))
    checks.append('injected-and-truncated-history')
    route=deepcopy(view['routing'])
    route['sites'][2].update(mode='unknown',onward='')
    unknown=commit(call('route',id=key['id'],revision=3,fields=view['fields'],note='',next=route))
    refuse('unresolved-automatic',lambda:ask(revision=4))
    needs=ask(revision=4,policy={'mode':'hold'})
    need(all(y['unresolved'] for y in needs['report']['annual']), 'Unknown destinations')
    need(not book['future'] and unknown['doc']['revision']==4,'New branch drops redo')
    checks.append('unknown-remains-open')
    with TemporaryDirectory() as tmp:
        w=Workspace(tmp)
        w.desk=desk
        # Exercise genuine downloadable records, then expire only the link.
        folder=w.folder/'previous'/'study'
        folder.mkdir(parents=True)
        (folder/'review.html').write_bytes(b'<h1>Historical</h1>')
        w.runs['previous']=folder.parent
        w.decisions['previous']={'choice':b'{}'}
        w.processes['previous']={'line':b'{}'}
        desk.link=(key['id'],4)
        need(w.download(0,'previous','report')[0]==b'<h1>Historical</h1>' and
             w.decision_download(0,'previous','choice')==w.process_download(0,'previous','line')==b'{}','Bound downloads')
        call('undo',id=key['id'],revision=4)
        refuse('obsolete-report',lambda:w.download(0,'previous','report'))
        refuse('obsolete-decision',lambda:w.decision_download(0,'previous','choice'))
        refuse('obsolete-process',lambda:w.process_download(0,'previous','line'))
    checks.append('linked-results-expire')
    return dict(checks=checks, rejected=rejected, legacy=legacy, growthRows=len(rows), years=len(p['report']['annual']))


if __name__=='__main__':
    print(encode(audit()).decode())
