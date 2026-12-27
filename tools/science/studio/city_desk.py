"""Private in-process copies. No write path into an archive, other tab or live city."""
import base64
import json
from pathlib import Path
import secrets
import subprocess
from bounds import ROOT, encode, fields, need, parse
from bridge import digest
from city_format import HISTORY, header, read_history

HERE = Path(__file__).resolve().parent
LIMIT = 8


def adapter(**query):
    p = subprocess.run(['node', '--import', './tools/connect/deny_net.mjs', str(HERE/'city.mjs')],
                       cwd=ROOT, input=encode(query), capture_output=True, timeout=30)
    need(not p.returncode and 0 < len(p.stdout) <= 4*1024*1024, 'City engine unavailable')
    result = json.loads(p.stdout)
    need('error' not in result, result.get('error'))
    return result


def new_id():
    return 'city-' + secrets.token_hex(10)


def brief(view):
    d = view['doc']
    return dict(id=d['id'], title=d['title'], revision=d['revision'], summary=view['summary'],
                hash=view['archiveHash'], origin=view['origin'])


def snapshot(view):
    return {k:view[k] for k in ('doc', 'facility', 'routing', 'flow', 'tail', 'plant', 'links') if k in view}


def pack(book):
    body = encode(dict(current=snapshot(book['current']), past=book['past'], future=book['future']))
    states = [book['current'], *book['past'], *book['future']]
    raw = header(states) + digest(body).encode('ascii') + b'\n' + body
    need(len(raw) <= 1048576, 'size')
    return raw


def unpack(raw):
    data = read_history(raw)
    states = [data['current'], *data['past'], *data['future']]
    need(adapter(op='history',states=states)['checked']==len(states),'history')
    return data


class CityDesk:
    def __init__(self):
        self.books = {}
        self.pending = {}
        self.link = None

    def index(self):
        return [brief(b['current']) for b in reversed(list(self.books.values()))]

    def current(self, key, revision):
        need(type(key) is str and key in self.books and type(revision) is int and
             self.books[key]['current']['doc']['revision'] == revision, 'conflict')
        return self.books[key]

    def linked(self):
        if self.link:
            self.current(*self.link)

    def state(self, book):
        return dict(view=book['current'], undo=bool(book['past']), redo=bool(book['future']),
                    log=book['log'], recent=self.index())

    def stage(self, view, base=None, parent=None, evidence=None):
        ticket = secrets.token_hex(16)
        data = dict(view=view, base=base, parent=parent, evidence=evidence)
        self.pending[ticket] = data
        if len(self.pending) > 12:
            del self.pending[next(iter(self.pending))]
        return dict(ticket=ticket, view=view, evidence=evidence, parent=parent)

    def commit(self, q, *, reviewed=None):
        fields(q,'op ticket confirm')
        need(q['confirm'] is True and type(q['ticket']) is str and q['ticket'] in self.pending and 'view' in self.pending[q['ticket']], 'preview')
        item = self.pending[q['ticket']]
        if 'capacity' in item:
            need(item['capacity'][1] == reviewed, 'preview')
        v, base = item['view'], item['base']
        key = v['doc']['id']
        if 'year_source' in item:
            self.current(*item['year_source'])
        if base:
            book = self.current(*base)
            need(key==base[0] and v['doc']['revision']==base[1]+1, 'revision')
            book['past'] = (book['past']+[snapshot(book['current'])])[-HISTORY:]
            book['future'] = []
        else:
            need(key not in self.books, 'duplicate')
            need(len(self.books)<LIMIT, 'limit')
            history = item.get('history', {})
            book = dict(past=history.get('past', []),future=history.get('future', []),log=[])
        book['current'] = v
        book['log'] = (book['log']+[dict(**brief(v), parent=item['parent'], evidence=item['evidence'])])[-HISTORY:]
        self.books[key] = book
        del self.pending[q['ticket']]
        return self.state(book)

    def request(self, q, workspace):
        op = q.get('op')
        if op in ('academy','academy-file'):
            from academy import request
            return request(q)
        if op == 'workshop':
            from workshop import download
            return download(q)
        if op == 'outlet-check':
            from ledger_check import check_ledger
            return check_ledger(self, q)
        if op == 'outlet-brief':
            from reservation_brief import analyze
            return analyze(self, q)
        if op == 'outlet-regret':
            from reservation_regret import analyze
            return analyze(self, q)
        if op == 'outlet-timing':
            from reservation_timing import analyze
            return analyze(self, q)
        if op == 'outlet-term':
            from reservation_term import analyze
            return analyze(self, q)
        if op == 'outlet-reservation':
            from reservation import analyze
            return analyze(self, q)
        if op == 'outlet-needs':
            from outlet_needs import analyze
            return analyze(self, q)
        if op == 'outlet-ranges':
            from quote_ranges import analyze
            return analyze(self, q)
        if op == 'outlet-quotes':
            from secondary_outlet import compare_quotes
            return compare_quotes(self, q)
        if op == 'secondary-outlet':
            from secondary_outlet import evaluate
            return evaluate(self, q)
        if op == 'investment':
            from investment_service import evaluate
            return evaluate(self, q)
        if op in ('folio-context','folio-run','folio-export','folio-check'):
            from folio import review as folio_review
            return folio_review(self,q)
        if op in ('regional-context','regional-run','regional-export','regional-restore'):
            from regional import review as regional_review
            return regional_review(self,q)
        if op in ('capital-context','capital-run','capital-export','capital-restore'):
            from capital import review as capital_review
            return capital_review(self,q)
        if op in ('impact-context','impact-run','impact-export','impact-restore'):
            from life_cycle import review as impact_review
            return impact_review(self,q)
        if op in ('site-context', 'site-run', 'site-export', 'site-replay'):
            from landfill_link import analyze
            return analyze(self,q)
        if op in ('network-context', 'network-run', 'network-export', 'network-replay'):
            from network_dispatch import dispatch
            return dispatch(self, q)
        if op in ('feed-split', 'split-context'):
            from split_service import compare
            return compare(self, q)
        if op=='buyer-impact':
            from buyer_impact import impact
            return impact(self,q)
        if op=='list':
            fields(q,'op')
            return dict(recent=self.index())
        if op in ('tail-example','plant-example'):
            fields(q,'op')
            return self.stage(adapter(op=op,id=new_id()))
        if op=='seed':
            fields(q,'op seed')
            return self.start(q['seed'])
        if op=='resume':
            fields(q,'op ticket')
            item=self.pending.get(q['ticket'])
            need(item and 'seed' in item, 'preview')
            return dict(ticket=q['ticket'],**item['seed'])
        if op in ('branch','recover'):
            fields(q,'op id revision fields note' if op=='branch' else 'op id revision')
            need(type(q['id']) is str and type(q['revision']) is int,'conflict')
            book=self.books.get(q['id'])
            need(book,'conflict')
            source=next((s for s in [book['current'],*book['past'],*book['future']]
                         if s['doc']['revision']==q['revision']),None)
            need(source is not None,'conflict')
            if op=='recover':
                return dict(view=adapter(op='review',**snapshot(source)),undo=False,redo=False,log=[],recent=self.index())
            v=adapter(op='edit',**snapshot(source),fields=q['fields'],note=q['note'])
            ref=source['doc']
            return self.stage(adapter(op='fork',id=new_id(),**snapshot(v)),
                              parent={k:ref[k] for k in ('id','title','revision')})
        if op=='restore-copy':
            fields(q,'op data')
            try:
                need(type(q['data']) is str and 0<len(q['data'])<=1398104,'size')
                raw=base64.b64decode(q['data'],validate=True)
                need(len(raw)<=1048576,'size')
                data=unpack(raw)
                original=data['current']['doc']
                parent=dict(id=original['id'],title=original['title'],revision=original['revision'],
                            copySha256=digest(raw),undo=len(data['past']),redo=len(data['future']))
                if original['id'] in self.books:
                    key=new_id()
                    for item in [data['current'], *data['past'], *data['future']]:
                        item['doc']['id']=key
                view=adapter(op='review',**data['current'])
            except (KeyError,ValueError,TypeError,OverflowError,RecursionError) as exc:
                raise ValueError('copy') from exc
            result=self.stage(view,parent=parent)
            self.pending[result['ticket']]['history']=data
            return result
        if op=='import':
            fields(q,'op data')
            data = q['data']
            need(type(data) is str and 0<len(data)<=1398104, 'size')
            raw = base64.b64decode(data,validate=True)
            need(0<len(raw)<=1048576,'size')
            v = adapter(op='import',data=data)
            parent = dict(**brief(v), fileSha256=digest(raw))
            if v['doc']['id'] in self.books:
                v = adapter(op='fork', id=new_id(), **snapshot(v))
            return self.stage(v, parent=parent)
        if op=='commit':
            return self.commit(q)
        if op=='cancel':
            fields(q,'op ticket')
            self.pending.pop(q['ticket'],None)
            return {}
        if op=='start':
            fields(q,'op ticket fields note')
            item = self.pending.get(q['ticket'])
            need(item and 'seed' in item, 'preview')
            seed = item['seed']
            if q['fields']==seed['fields']:
                v = adapter(op='review',doc=seed['doc'])
            else:
                v = adapter(op='edit',doc=seed['doc'],fields=q['fields'],note=q['note'])
            return self.stage(v)
        key, rev = q.get('id'),q.get('revision')
        book = self.current(key,rev)
        v = book['current']
        common = 'op id revision'
        if op in ('p4-start','p4-run','p4-export','p4-import'):
            from p4_study import request as review_p4
            return review_p4(self,book,q)
        if op in ('p2-start','p2-defaults','p2-study','p2-restore'):
            from p2_study import study
            return study(book,q)
        if op in ('capacity-preview','capacity-apply'):
            from capacity_proposal import preview, apply_review
            return (preview if op=='capacity-preview' else apply_review)(self, book, q)
        if op == 'year-preview':
            fields(q, common+' year')
            year = q['year']
            need(type(year) is int and year != v['linkContext']['year'] and
                 any(r[0] == year for r in v['series']), 'year')
            need(v.get('links', {}).get('schema') in ('oe-facility-map/1', 'oe-facility-map/2')
                 and not v['linkReport']['reason'], 'conflict')
            # The original allocation is not an approval for another year.
            inputs = snapshot(v)
            del inputs['links']
            year_view = adapter(op='edit', **inputs, fields=dict(v['fields'], designYear=str(year)),
                                note=f"Scenario {year} / {key} r{rev}")
            fork = adapter(op='fork', id=new_id(), **snapshot(year_view))
            need(fork['linkContext']['year'] == year and 'links' not in fork, 'year')
            result = self.stage(fork, parent=brief(v))
            self.pending[result['ticket']]['year_source'] = (key, rev)
            return result
        if op in ('p2-review', 'p2-copy'):
            from p2_intake import replay
            fields(q, common + (' sha256' if op == 'p2-copy' else ''))
            raw = pack(book)
            result = replay(raw)
            need(result['city'] == key and result['revision'] == rev, 'conflict')
            if op == 'p2-review':
                return result
            need(result['fileSha256'] == q['sha256'], 'conflict')
            return dict(data=base64.b64encode(raw).decode('ascii'), sha256=result['fileSha256'])
        if op=='link-preview':
            fields(q,common+' plan')
            need(type(q['plan']) is dict and q['plan']!=v.get('links'), 'unchanged')
            updated = dict(snapshot(v), links=q['plan'])
            view=adapter(op='link-plan', **updated)
            need(view['linkReport']['revision']==rev+1,'revision')
            pack(dict(current=view, past=(book['past']+[snapshot(v)])[-HISTORY:], future=[]))
            return self.stage(view,(key,rev))
        if op=='connect-plant':
            fields(q,common)
            need(not any(k in v for k in ('routing','flow','tail','plant')), 'conflict')
            template=adapter(op='plant-example',id=new_id())
            merged=dict(snapshot(v),**{k:template[k] for k in ('routing','flow','tail','plant')})
            return self.stage(adapter(op='restore',revision=rev+1,**merged), (key,rev))
        if op=='edit':
            fields(q,common+' fields note')
            return self.stage(adapter(op=op,**snapshot(v),fields=q['fields'],note=q['note']), (key,rev))
        if op in ('flow','tail','plant'):
            fields(q,common+' next')
            need(q['next'] is None or type(q['next']) is dict,'fields')
            view=adapter(op=op,**snapshot(v),next=q['next'])
            return self.stage(view,(key,rev))
        if op=='route':
            fields(q,common+' fields note next')
            need(type(q['fields']) is dict and type(q['next']) is dict and
                 type(q['note']) is str and len(q['note'])<=120, 'fields')
            view=adapter(op=op,**snapshot(v),fields=q['fields'],note=q['note'],next=q['next'])
            return self.stage(view,(key,rev))
        if op=='joint':
            fields(q,common+' fields note raw source')
            need(type(q['fields']) is dict and type(q['raw']) is dict and
                 type(q['note']) is str and len(q['note'])<=120, 'fields')
            view=adapter(op=op,**snapshot(v),fields=q['fields'],note=q['note'],
                         raw=q['raw'],source=q['source'])
            return self.stage(view,(key,rev))
        if op=='teach':
            from example import fixture
            fields(q,common)
            need(v['facility'] is None,'facility exists')
            sample = parse(fixture()[0])['draft']
            view = adapter(op='restore',revision=rev+1,**{**snapshot(v),'facility':sample})
            view['origin']='teach'
            return self.stage(view,(key,rev))
        if op=='variant':
            fields(q,common+' session run plan')
            need(self.link==(key,rev) and type(q['plan']) is str,'conflict')
            parent,b,_ = workspace.decision_parent(q['session'],q['run'])
            need(b['project']==key and b['revision']==rev and b['archiveSha256']==v['archiveHash']
                 and b['profileSha256']==digest(v['profile'].encode()),'conflict')
            plan=next((p for p in parent['plans'] if p['id']==q['plan']),None)
            need(plan is not None,'plan')
            evidence=dict(plan=q['plan'],binding=b['studyBinding'],review=b['reviewSha256'],
                          npc=plan['audit']['metrics']['npc'],status='HISTORICAL_REFERENCE')
            return self.stage(adapter(op='fork',id=new_id(),**snapshot(v)),parent=brief(v),evidence=evidence)
        if op=='plant-report':
            from plant_report import build_plant_report
            fields(q,common+' lang')
            need('plant' in v,'plant')
            raw=build_plant_report(v,pack(book),q['lang'])
            return dict(data=base64.b64encode(raw).decode('ascii'),sha256=digest(raw))
        if op=='tail-report':
            from tail_report import build_report
            fields(q,common+' lang')
            raw=build_report(v,pack(book),q['lang'])
            return dict(data=base64.b64encode(raw).decode('ascii'),sha256=digest(raw))
        fields(q,common)
        if op in ('plant-process','plant-market'):
            from plant_evidence import export_plant
            need('plant' in v,'plant')
            raw=export_plant(v,pack(book),op)
            return dict(data=base64.b64encode(raw).decode('ascii'),sha256=digest(raw))
        if op in ('tail-ledger','tail-years','tail-water'):
            from tail_evidence import export_tail
            need('tail' in v and (op!='tail-water' or v['tail']['water'] is not None),'tail')
            raw=export_tail(v,pack(book),op)
            return dict(data=base64.b64encode(raw).decode('ascii'),sha256=digest(raw))
        if op in ('flow-ledger','flow-years'):
            from flow_evidence import export_flow
            need('flow' in v,'flow')
            raw=export_flow(v,pack(book),op)
            return dict(data=base64.b64encode(raw).decode('ascii'),sha256=digest(raw))
        if op=='route-csv':
            from routing_export import export_csv
            need('routing' in v, 'routing')
            file=pack(book)
            raw=export_csv(v,file)
            return dict(data=base64.b64encode(raw).decode('ascii'),sha256=digest(raw))
        if op=='save-copy':
            fields(q,common)
            raw=pack(book)
            return dict(data=base64.b64encode(raw).decode('ascii'),sha256=digest(raw))
        if op=='read':
            return self.state(book)
        if op=='fork':
            return self.stage(adapter(op=op,id=new_id(),**snapshot(v)),parent=brief(v))
        if op in ('undo','redo'):
            src,dst = ('past','future') if op=='undo' else ('future','past')
            need(book[src], 'history')
            restored = adapter(op='restore',revision=rev+1,**book[src][-1])
            restored['origin']=op
            book[src].pop()
            book[dst]=(book[dst]+[snapshot(v)])[-HISTORY:]
            book['current']=restored
            book['log']=(book['log']+[brief(restored)])[-HISTORY:]
            return self.state(book)
        if op=='send':
            need(v['facility'] and v['facility']['kind']=='synthetic', 'synthetic')
            result=workspace.opened(v['profile'].encode(),base64.b64decode(v['archive'],validate=True))
            self.link=(key,rev)
            return result
        raise ValueError('action')

    def start(self, seed):
        data=adapter(op='seed',id=new_id(),seed=seed)
        ticket=secrets.token_hex(16)
        self.pending[ticket]=dict(seed=data)
        if len(self.pending)>12:
            del self.pending[next(iter(self.pending))]
        return dict(ticket=ticket,fields=data['fields'],doc=data['doc'])
