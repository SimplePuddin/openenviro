"""Local read-only scientific workspace. Reuse the exact PR42B bridge and solver."""
from __future__ import annotations
import argparse
import base64
from copy import deepcopy
from hashlib import sha256
from http.server import HTTPServer, BaseHTTPRequestHandler
from io import BytesIO
from pathlib import Path
import secrets
import select
import time
import json
import subprocess
import sys
from tempfile import TemporaryDirectory
import webbrowser
import zipfile
import stat

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'profile'))
from bridge import capture, template, run, build_inputs, digest, need, parse, encode, bounded_file, PROFILE_MAX
from bounds import ROOT, sha
from city_desk import CityDesk
from study_host import LIMITATIONS
from decision import MAX_RECORD, read_parent, evaluate as evaluate_decision, restore as restore_decision, source as decision_source

from process_review import (MAX_PROCESS_RECORD, examples as process_examples, evaluate as evaluate_process, restore as restore_process)

from thermal_review import example as thermal_example, evaluate as evaluate_thermal, restore as restore_thermal
from conversion_review import examples as conversion_examples, evaluate as evaluate_conversion, restore as restore_conversion
from portfolio_review import evaluate as evaluate_portfolio, restore as restore_portfolio, CAPACITIES, STREAMS

from portfolio_accounting import evaluate as evaluate_accounting, restore as restore_accounting
import portfolio_sizes as sizes
import portfolio_finance as finance
from portfolio_planner import evaluate as evaluate_planner, restore as restore_planner

MAX_PROCESSES = 32
MAX_PROCESSES_PER_RUN = 12  # bounded: 12 records × 2 MiB per study
MAX_SIZINGS = 8
MAX_SIZINGS_PER_RUN = 3
MAX_PLANNERS = 12
MAX_PLANNERS_PER_RUN = 4
MAX_ACCOUNTINGS = 12
MAX_ACCOUNTINGS_PER_RUN = 4  # separate bounded comparison records, never relax existing limits
MAX_BUNDLE = 32 * 1024 * 1024
MAX_REQUEST = 48 * 1024 * 1024
MAX_RUNS = 8
MAX_TOTAL_RUNS = 32
MAX_DECISIONS = 16
MAX_DECISIONS_PER_RUN = 4
PREVIEW = {'SHA256SUMS', 'profile.oeprofile.json', 'review-input.json', 'profile-binding.json',
           *('study/' + n for n in ('SHA256SUMS', 'annual.csv', 'baseline.openenviro', 'review.html', 'sites.geojson',
              'study-results.json', 'inputs/brief.json', 'inputs/network.json', 'inputs/site.json', 'inputs/shocks.json'))}
BLOCKED = {'SHA256SUMS', 'profile.oeprofile.json', 'review-input.json', 'profile-binding.json', 'blocked.json', 'baseline.openenviro'}
STATIC = {'/flow_balance.mjs': ('flow_balance.mjs', 'text/javascript; charset=utf-8'),
          '/engineering_model.mjs': ('engineering_model.mjs', 'text/javascript; charset=utf-8'),
          '/facility_paths.mjs': ('facility_paths.mjs', 'text/javascript; charset=utf-8'),
          '/facility_map.mjs': ('facility_map.mjs', 'text/javascript; charset=utf-8'),
          '/facility_board.js': ('facility_board.js', 'text/javascript; charset=utf-8'),
          '/facility_board.css': ('facility_board.css', 'text/css; charset=utf-8'),
          '/facility_scene.js': ('facility_scene.js', 'text/javascript; charset=utf-8'),
          '/flow_canvas.js': ('flow_canvas.js', 'text/javascript; charset=utf-8'),
          '/link_session.mjs': ('link_session.mjs', 'text/javascript; charset=utf-8'),
          '/link_plan.mjs': ('link_plan.mjs', 'text/javascript; charset=utf-8'),
          '/link_ui.js': ('link_ui.js', 'text/javascript; charset=utf-8'),
          '/links.css': ('links.css', 'text/css; charset=utf-8'),
          '/folio_ui.js': ('folio_ui.js', 'text/javascript; charset=utf-8'),
          '/regional_ui.js': ('regional_ui.js', 'text/javascript; charset=utf-8'),
          '/capital_ui.js': ('capital_ui.js', 'text/javascript; charset=utf-8'),
          '/impact_ui.js': ('impact_ui.js', 'text/javascript; charset=utf-8'),
          '/site_ui.js': ('site_ui.js', 'text/javascript; charset=utf-8'),
          '/dispatch_ui.js': ('dispatch_ui.js', 'text/javascript; charset=utf-8'),
          '/capacity_ui.js': ('capacity_ui.js', 'text/javascript; charset=utf-8'),
          '/methane_ui.js': ('methane_ui.js', 'text/javascript; charset=utf-8'),
          '/plant_ui.js': ('plant_ui.js', 'text/javascript; charset=utf-8'),
          '/tail_ui.js': ('tail_ui.js', 'text/javascript; charset=utf-8'),
          '/flow_ui.js': ('flow_ui.js', 'text/javascript; charset=utf-8'),
          '/route_ui.js': ('route_ui.js', 'text/javascript; charset=utf-8'),
          '/ledger_ui.js': ('ledger_ui.js', 'text/javascript; charset=utf-8'),
          '/brief_ui.js': ('brief_ui.js', 'text/javascript; charset=utf-8'),
          '/regret_ui.js': ('regret_ui.js', 'text/javascript; charset=utf-8'),
          '/timing_ui.js': ('timing_ui.js', 'text/javascript; charset=utf-8'),
          '/term_ui.js': ('term_ui.js', 'text/javascript; charset=utf-8'),
          '/reservation_ui.js': ('reservation_ui.js', 'text/javascript; charset=utf-8'),
          '/needs_ui.js': ('needs_ui.js', 'text/javascript; charset=utf-8'),
          '/p2_ui.mjs': ('p2_ui.mjs', 'text/javascript; charset=utf-8'),
          '/p4_ui.mjs': ('p4_ui.mjs', 'text/javascript; charset=utf-8'),
          '/p2_view.mjs': ('p2_view.mjs', 'text/javascript; charset=utf-8'),
          '/p2.css': ('p2.css', 'text/css; charset=utf-8'),
          '/p4.css': ('p4.css', 'text/css; charset=utf-8'),
          '/academy.css': ('academy.css', 'text/css; charset=utf-8'),
          '/academy_core.mjs': ('academy_core.mjs', 'text/javascript; charset=utf-8'),
          '/academy_ui.mjs': ('academy_ui.mjs', 'text/javascript; charset=utf-8'),
          '/academy_task.mjs': ('academy_task.mjs', 'text/javascript; charset=utf-8'),
          '/desk.js': ('desk.js', 'text/javascript; charset=utf-8'),
          '/desk.css': ('desk.css', 'text/css; charset=utf-8'),
          '/finance.js': ('finance.js', 'text/javascript; charset=utf-8'), '/': ('index.html', 'text/html; charset=utf-8'), '/studio.css': ('studio.css', 'text/css; charset=utf-8'), '/studio.js': ('studio.js', 'text/javascript; charset=utf-8')}


def decode(raw, limit):
    need(type(raw) is str and len(raw) <= 4 * ((limit + 2) // 3), 'Encoded file limit')
    try:
        b = base64.b64decode(raw, validate=True)
    except (ValueError, TypeError) as e:
        raise ValueError('Invalid file transport') from e
    need(0 < len(b) <= limit, 'File byte limit')
    return b


def transport_json(raw):
    # Large base64 strings are allowed only at these outer file-transport endpoints.
    def pairs(rows):
        out={}
        for k,v in rows:
            need(k not in out and k not in ('__proto__','constructor','prototype'),'Unsafe transport key');out[k]=v
        return out
    return json.loads(raw.decode('utf-8'),object_pairs_hook=pairs,parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Invalid transport constant')))


def bundle_inputs(raw):
    """Reopen only inputs. An imported result is NEVER displayed as a fresh result."""
    need(type(raw) is bytes and 0 < len(raw) <= MAX_BUNDLE, 'Bundle limit')
    try:
        with zipfile.ZipFile(BytesIO(raw)) as z:
            entries = z.infolist()
            names = {i.filename for i in entries}
            need(names in (PREVIEW, BLOCKED) and len(names) == len(entries), 'Study ZIP inventory')
            need(sum(i.file_size for i in entries) <= MAX_BUNDLE and all(not i.is_dir() and not stat.S_ISLNK(i.external_attr >> 16) and not i.flag_bits & 1 for i in entries), 'Unsafe or oversized study ZIP')
            f = {i.filename: z.read(i) for i in entries}
    except (zipfile.BadZipFile, RuntimeError, OSError) as e:
        raise ValueError('Invalid study ZIP') from e
    def sums(prefix):
        return ''.join(digest(v) + '  ' + k[len(prefix):] + '\n' for k, v in sorted(f.items()) if k.startswith(prefix) and k != prefix + 'SHA256SUMS').encode('ascii')
    need(f['SHA256SUMS'] == sums(''), 'Study ZIP checksum mismatch')
    if names == PREVIEW:
        need(f['study/SHA256SUMS'] == sums('study/'), 'Nested study checksum mismatch')
    archive = f['study/baseline.openenviro' if names == PREVIEW else 'baseline.openenviro']
    profile = f['profile.oeprofile.json']
    review = parse(f['review-input.json'])
    binding = parse(f['profile-binding.json'])
    need(binding['profileSha256'] == digest(profile) == review['profileSha256'] and binding['archiveSha256'] == digest(archive) == review['archiveSha256'] and binding['reviewSha256'] == sha(review) and binding['projectWritten'] is False, 'Study input identity mismatch')
    return profile, archive, review


def summary(result, capture_data, review):
    """UI values come only from the deterministic result, never from browser calculations."""
    common = dict(status=result['status'], binding=result['binding'], limitations=result['limitations'],
                  certificates=[{k: x[k] for k in ('status', 'objective', 'message', 'relativeGap')} for x in result['optimization']],
                  plans=[], stress=[], diagnostics=[])
    if result['status'] != 'PREVIEW':
        n = capture_data['numbers']; years = capture_data['years']
        peak = max(x['daily'] for x in years)
        cap = n['directCapacity'] + n['sortCapacity']
        if peak > cap:
            common['diagnostics'].append(dict(code='capacity', required=peak, available=cap, unit='t/day'))
        if peak > n['landfill'] + min(n['sortCapacity'], peak) * n['yield']/100:
            common['diagnostics'].append(dict(code='landfill', required=peak, available=n['landfill'] + min(n['sortCapacity'], peak)*n['yield']/100, unit='t/day'))
        minimum_stored=sum(max(0, y['daily']-min(y['daily'],n['sortCapacity'])*n['yield']/100)*y['days'] for y in years)
        land=review['site']['land'];available=land['availableM3']*land['density']/(1+land['cover'])
        if minimum_stored>available:
            common['diagnostics'].append(dict(code='airspace',required=minimum_stored,available=available,unit='wet t'))
        return common
    for p in result['plans']:
        a=p['audit']
        common['plans'].append(dict(id=p['id'], built=p['built'], metrics=a['metrics'], unitCost=a['levelizedEURperT'],
             recovery=a['recoveryFraction'], annual=[{k:x[k] for k in ('year','inletT','product','stored','discountedCost')} for x in a['annual']]))
    common['realDiscount'] = result['files']['network.json']['network']['realDiscount']
    common['processBasis'] = dict(materials=[{k:m[k] for k in ('id','moisture','bioDry','elements')} for m in result['files']['site.json']['materials']], examples={**process_examples(),'wte':thermal_example(),**conversion_examples()},portfolio=dict(capacities=CAPACITIES,streams=STREAMS))
    common['stress']=[dict(name=c['name'], oracle=c['oracle']['status'], policies=[dict(build=x['build'], status=x['result']['status'], regret=x['regret']) for x in c['policies']]) for c in result['risk']['cases']]
    common['riskStatus']=result['risk']['status']
    return common


class Workspace:
    def __init__(self, folder):
        self.folder = Path(folder).resolve()
        need(self.folder.is_dir() and not self.folder.is_relative_to(ROOT), 'Private workspace must be outside repository')
        self.desk = CityDesk()
        self.raw = None; self.c = None; self.runs = {}; self.revision = 0; self.total_runs = 0; self.decisions = {}; self.total_decisions = 0; self.processes = {}; self.total_processes = 0; self.accountings = {}; self.total_accountings = 0; self.planners = {}; self.sizings = {}; self.finances = {}; self.total_planners = 0; self.total_sizings = 0; self.total_finances = 0

    def opened(self, profile, archive=None, review=None):
        c = capture(profile, archive)
        r = template(c) if review is None else deepcopy(review)
        if review is not None:
            # Verify bindings and review data before changing the current session.
            build_inputs(c, r)
        r['acknowledged'] = False
        self.desk.link = None
        self.raw, self.c, self.runs = profile, c, {}
        self.decisions = {}; self.processes = {}; self.accountings = {}; self.planners = {}; self.sizings = {}; self.finances = {}
        self.revision += 1
        p = c['profile']['base']
        return dict(session=self.revision, title=p['title'], project=p['id'], revision=p['revision'],
                    source=c['profile']['draft']['source'], cityParameters=p['parameters'], profile=c['numbers'],
                    years=c['years'], review=r, limitations=LIMITATIONS)

    def example(self):
        from example import fixture
        p,r,c=fixture()
        return self.opened(p,c['archive'],parse(r))

    def calculate(self, session, review):
        self.desk.linked()
        need(self.c is not None and type(session) is int and session == self.revision, 'Open current profile first; stale session refused')
        need(len(self.runs) < MAX_RUNS and self.total_runs < MAX_TOTAL_RUNS, 'Run limit reached; download and reopen or restart the local Studio')
        # Exact binding + explicit consent and scientific validators remain in bridge.run.
        key=secrets.token_hex(12)
        out,b=run(self.raw,encode(review),self.folder/key,self.c['archive'])
        path=out/('study/study-results.json' if b['studyStatus']=='PREVIEW' else 'blocked.json')
        result=parse(bounded_file(path,16*1024*1024),16*1024*1024)
        data=summary(result,self.c,review)
        data.update(id=key, sequence=len(self.runs)+1, priceYear=b['priceYear'], project=b['project'], revision=b['revision'], reviewSha256=b['reviewSha256'])
        self.runs[key]=out; self.total_runs += 1
        return data

    def decision_parent(self, session, key):
        self.desk.linked()
        need(type(session) is int and session == self.revision and type(key) is str and key in self.runs,'Unknown or stale decision study')
        return read_parent(self.runs[key],self.c,self.raw)

    def decide(self, session, key, request):
        parent,b,files=self.decision_parent(session,key)
        old=self.decisions.get(key,{})
        need(len(old)<MAX_DECISIONS_PER_RUN and self.total_decisions<MAX_DECISIONS,'Decision limit; export and reopen or restart Studio')
        record=evaluate_decision(parent,b,files,request)
        decision_id=secrets.token_hex(12)
        self.decisions.setdefault(key,{})[decision_id]=encode(record)
        self.total_decisions+=1
        return dict(id=decision_id,record=record)

    def decision_restore(self, session, key, raw):
        parent,b,_=self.decision_parent(session,key)
        return restore_decision(raw,decision_source(parent,b))

    def decision_download(self, session, key, decision_id):
        self.desk.linked()
        need(type(session) is int and session==self.revision and type(key) is str and type(decision_id) is str and decision_id in self.decisions.get(key,{}),'Unknown or stale decision record')
        return self.decisions[key][decision_id]

    def process(self, session, key, request):
        parent,b,_=self.decision_parent(session,key)
        need(type(request) is dict,'Process request object')
        tech=request.get('technology');need(type(tech) is str,'Process technology')
        if tech == 'portfolio-finance':
            need(len(self.finances.get(key, {})) < finance.PER_RUN and self.total_finances < finance.MAX_FINANCES,
                 'Finance limit reached. Export and reopen or restart Studio')
            record = finance.evaluate(parent, b, request)
            process_id = secrets.token_hex(12)
            self.finances.setdefault(key, {})[process_id] = encode(record)
            self.total_finances += 1
            return dict(id=process_id, record=record)
        if tech == 'portfolio-sizes':
            need(len(self.sizings.get(key, {})) < MAX_SIZINGS_PER_RUN and self.total_sizings < MAX_SIZINGS,
                 'Size comparison limit reached. Export and reopen or restart Studio')
            record = sizes.evaluate(parent, b, request)
            process_id = secrets.token_hex(12)
            self.sizings.setdefault(key, {})[process_id] = encode(record)
            self.total_sizings += 1
            return dict(id=process_id, record=record)
        if tech=='portfolio-planner':
            need(len(self.planners.get(key,{}))<MAX_PLANNERS_PER_RUN and self.total_planners<MAX_PLANNERS,'Planner limit; export and reopen or restart Studio')
            record=evaluate_planner(parent,b,request);process_id=secrets.token_hex(12)
            self.planners.setdefault(key,{})[process_id]=encode(record);self.total_planners+=1
            return dict(id=process_id,record=record)
        if tech=='portfolio-accounting':
            need(len(self.accountings.get(key,{}))<MAX_ACCOUNTINGS_PER_RUN and self.total_accountings<MAX_ACCOUNTINGS,'Accounting review limit; export and reopen or restart Studio')
            record=evaluate_accounting(parent,b,request);process_id=secrets.token_hex(12)
            self.accountings.setdefault(key,{})[process_id]=encode(record);self.total_accountings+=1
            return dict(id=process_id,record=record)
        need(len(self.processes.get(key,{}))<MAX_PROCESSES_PER_RUN and self.total_processes<MAX_PROCESSES,'Process review limit; export and reopen or restart Studio')
        evaluator={'wte':evaluate_thermal,'pyrolysis':evaluate_conversion,'gasification':evaluate_conversion,'portfolio':evaluate_portfolio}.get(tech,evaluate_process)
        record=evaluator(parent,b,request)
        process_id=secrets.token_hex(12)
        self.processes.setdefault(key,{})[process_id]=encode(record)
        self.total_processes+=1
        return dict(id=process_id,record=record)

    def process_restore(self, session, key, raw):
        parent,b,_=self.decision_parent(session,key)
        data=parse(raw,MAX_PROCESS_RECORD)
        need(type(data) is dict and type(data.get('schema')) is str,'Process record object')
        restore={finance.SCHEMA:finance.restore,sizes.SCHEMA:sizes.restore,'oe-science-wte/1':restore_thermal,'oe-science-conversion/1':restore_conversion,'oe-science-portfolio/1':restore_portfolio,'oe-science-portfolio-accounting/1':restore_accounting,'oe-science-portfolio-planner/1':restore_planner}.get(data['schema'],restore_process)
        return restore(raw,parent,b)

    def process_download(self, session, key, process_id):
        self.desk.linked()
        need(type(session) is int and session==self.revision and type(key) is str and type(process_id) is str and (process_id in self.processes.get(key,{}) or process_id in self.accountings.get(key,{}) or process_id in self.planners.get(key,{}) or process_id in self.finances.get(key,{}) or process_id in self.sizings.get(key,{})),'Unknown or stale process record')
        if process_id in self.finances.get(key, {}):return self.finances[key][process_id]
        if process_id in self.sizings.get(key, {}):return self.sizings[key][process_id]
        if process_id in self.planners.get(key,{}):return self.planners[key][process_id]
        if process_id in self.accountings.get(key,{}):return self.accountings[key][process_id]
        return self.processes[key][process_id]

    def download(self, session, key, kind):
        self.desk.linked()
        need(type(session) is int and session == self.revision and type(key) is str and key in self.runs,'Unknown or stale run')
        folder=self.runs[key]
        if kind=='bundle':
            b=BytesIO()
            with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
                for p in sorted(folder.rglob('*'),key=lambda x:x.relative_to(folder).as_posix()):
                    if p.is_file(): z.write(p,p.relative_to(folder).as_posix())
            raw=b.getvalue();bundle_inputs(raw)
            return raw,'application/zip','OpenEnviro_Study.zip'
        files={'report':('study/review.html','text/html','OpenEnviro_Report.html'),'csv':('study/annual.csv','text/csv','OpenEnviro_Annual.csv'),'geo':('study/sites.geojson','application/geo+json','OpenEnviro_Sites.geojson')}
        need(kind in files,'Unknown export')
        name,mime,download=files[kind]
        need((folder/name).is_file(),'No feasible report for this run')
        return bounded_file(folder/name,MAX_BUNDLE),mime,download


class Handler(BaseHTTPRequestHandler):
    server_version='OpenEnviroLocal/1'
    def log_message(self,*args): pass  # no profile data or session token in logs
    def setup(self):
        super().setup(); self.connection.settimeout(30)
    def handle(self):
        # Keep all workspace calls serialized. A speculative loopback connection
        # with no request must not occupy the active request's 30 second budget.
        if select.select([self.connection], [], [], 1.0)[0]:
            super().handle()
    def reply(self,status,raw,mime='application/json; charset=utf-8',filename=None):
        self.send_response(status);self.send_header('Content-Type',mime);self.send_header('Content-Length',str(len(raw)))
        self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('X-Frame-Options','DENY');self.send_header('Referrer-Policy','no-referrer')
        if self.path.startswith('/openenviro/'):
            # Only the sealed web application has a worker and decoded style payloads.
            self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
        else:self.send_header('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
        if filename:self.send_header('Content-Disposition','attachment; filename="'+filename+'"')
        self.end_headers();self.wfile.write(raw)
    def host_ok(self):return self.headers.get('Host')==self.server.host
    def do_GET(self):
        if not self.host_ok():return self.reply(404,b'{}')
        path=self.path.split('?',1)[0]
        if path in self.server.modules:
            raw,mime=self.server.modules[path]
            return self.reply(200,raw,mime)
        if self.path not in STATIC:return self.reply(404,b'{}')
        name,mime=STATIC[self.path]
        raw=(HERE/name).read_bytes()
        if self.path=='/' and self.server.modules:
            raw=raw.replace(b'<html lang=', b'<html data-engineering="1" lang=', 1)
        self.reply(200,raw,mime)
    def refuse_post(self):
        # Closing a socket with unread request bytes can reset the connection
        # before Windows delivers the 403. Never decode or dispatch denied data.
        self.close_connection=True
        lengths=self.headers.get_all('Content-Length',[])
        if (len(lengths)==1 and 'Transfer-Encoding' not in self.headers
                and 'Expect' not in self.headers):
            value=lengths[0].strip()
            if value.isascii() and value.isdecimal() and len(value)<=8:
                remaining=int(value)
                # Bound both memory and total wait on the single loopback server.
                if 0<remaining<=MAX_REQUEST:
                    deadline=time.monotonic()+0.5
                    previous=self.connection.gettimeout()
                    try:
                        while remaining:
                            budget=deadline-time.monotonic()
                            if budget<=0:break
                            self.connection.settimeout(budget)
                            block=self.rfile.read1(min(remaining,65536))
                            if not block:break
                            remaining-=len(block)
                    except OSError:
                        # A stalled peer still gets a refusal if writable.
                        pass
                    finally:
                        self.connection.settimeout(previous)
        self.reply(403,b'{"error":"Local session refused"}')

    def do_POST(self):
        token=self.headers.get('X-OpenEnviro-Session','')
        if (not self.host_ok() or self.headers.get('Origin')!='http://'+self.server.host
                or not token.isascii() or not secrets.compare_digest(token,self.server.token)):
            return self.refuse_post()
        try:
            need(self.headers.get('Content-Type')=='application/json' and not self.headers.get('Transfer-Encoding'),'JSON request required')
            length=int(self.headers.get('Content-Length','0'));need(0<length<=MAX_REQUEST,'Request size')
            if self.path=='/api/methane-compare':need(length<=262144,'Comparison request size')
            if self.path=='/api/desk':need(length<=1500000,'City request size')
            if self.path in ('/api/report-answer','/api/report-apply'):need(length<=16384,'Report request size')
            data=parse(self.rfile.read(length),MAX_REQUEST) if self.path not in ('/api/desk','/api/municipal-restore','/api/open','/api/reopen','/api/decision-restore','/api/process-restore') else transport_json(self.rfile.read(length))
            w=self.server.workspace
            need(type(data) is dict,'Object required')
            if self.path=='/api/desk':
                r=w.desk.request(data,w)
            elif self.path=='/api/session-modules' and hasattr(self.server, 'extension'):
                r=self.server.extension.change(self.server,data)
            elif self.path=='/api/methane-compare':
                from methane_service import analyze
                r=analyze(data)
            elif self.path=='/api/report-answer':
                from report_review import explain
                r=explain(w.desk, data)
            elif self.path=='/api/report-apply':
                from report_review import review
                r=review(w.desk, data)
            elif self.path=='/api/municipal-download':
                from municipal_service import download
                return self.reply(200,*download(w.desk, data))
            elif self.path=='/api/municipal-restore':
                from municipal_service import MAX_PACKAGE, restore
                need(set(data)=={'project','archive'}, 'package')
                r=restore(w.desk, data['project'], decode(data['archive'], MAX_PACKAGE))
            elif self.path=='/api/open':
                need(set(data)=={'profile','archive'},'Open request');r=w.opened(decode(data['profile'],PROFILE_MAX),decode(data['archive'],1048576) if data['archive'] is not None else None)
            elif self.path=='/api/example':need(not data,'Example request');r=w.example()
            elif self.path=='/api/reopen':need(set(data)=={'bundle'},'Reopen request');r=w.opened(*bundle_inputs(decode(data['bundle'],MAX_BUNDLE)))
            elif self.path=='/api/run':need(set(data)=={'session','review'},'Run request');r=w.calculate(data['session'],data['review'])
            elif self.path=='/api/decision':
                need(set(data)=={'session','id','query'},'Decision request');r=w.decide(data['session'],data['id'],data['query'])
            elif self.path=='/api/decision-restore':
                need(set(data)=={'session','id','record'},'Decision restore request');r=w.decision_restore(data['session'],data['id'],decode(data['record'],MAX_RECORD))
            elif self.path=='/api/decision-download':
                need(set(data)=={'session','id','decision'},'Decision download request');return self.reply(200,w.decision_download(data['session'],data['id'],data['decision']),'application/json','OpenEnviro_Decision.json')
            elif self.path=='/api/process':
                need(set(data)=={'session','id','query'},'Process request');r=w.process(data['session'],data['id'],data['query'])
            elif self.path=='/api/process-restore':
                need(set(data)=={'session','id','record'},'Process restore request');r=w.process_restore(data['session'],data['id'],decode(data['record'],MAX_PROCESS_RECORD))
            elif self.path=='/api/process-download':
                need(set(data)=={'session','id','process'},'Process download request');return self.reply(200,w.process_download(data['session'],data['id'],data['process']),'application/json','OpenEnviro_Process.json')
            elif self.path=='/api/download':
                need(set(data)=={'session','id','kind'},'Download request');raw,mime,name=w.download(data['session'],data['id'],data['kind']);return self.reply(200,raw,mime,name)
            else:return self.reply(404,b'{}')
            self.reply(200,encode(r))
        except (ValueError,KeyError,TypeError,RuntimeError,OSError,OverflowError,RecursionError,subprocess.SubprocessError) as e:
            self.reply(400,encode({'error':str(e)[:600]}))


class StudioServer(HTTPServer):
    # Chromium requests the editor and its JS modules in bursts. Leave space
    # for speculative sockets while the current request is served. Workspace
    # edits must still run serially on the single loopback handler.
    request_queue_size = 32


def server(folder):
    s=StudioServer(('127.0.0.1',0),Handler);s.host='127.0.0.1:'+str(s.server_port);s.token=secrets.token_urlsafe(32);s.workspace=Workspace(folder);s.modules={};return s


def main():
    import numpy,scipy
    need(numpy.__version__=='2.3.5' and scipy.__version__=='1.17.0','Use the pinned NumPy/SciPy solver environment')
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--no-browser',action='store_true');p.add_argument('--modules',type=Path);p.add_argument('--module-sha');a=p.parse_args()
    modules={}
    if a.modules:
        from local_module import load
        modules=load(a.modules,ROOT/'apps/web/dist',a.module_sha)
    with TemporaryDirectory(prefix='oe-science-studio-') as tmp,server(tmp) as s:
        s.modules=modules
        url='http://'+s.host+'/#'+s.token
        print(url,flush=True)
        if not a.no_browser:webbrowser.open(url)
        try:s.serve_forever()
        except KeyboardInterrupt:pass

if __name__=='__main__':main()
