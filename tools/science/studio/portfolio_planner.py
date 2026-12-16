"""Bounded commissioning and annual routing MILP for a declared residual subsystem.

Fixed candidate design sizes, no mixing, retirement, credits, revenue or live writes.
All positive allocations are replayed through the original process SDKs independently
of the linear coefficient calculation. Initial and renewal cash flows are start-year;
operating flows are end-year. A nonoptimal or unverified solution never issues a plan.
"""
from copy import deepcopy
from decimal import Decimal
from hashlib import sha256
from math import fsum, isfinite
from pathlib import Path
from bounds import fields, need, num, integer, sha, encode, parse, near
from process_review import MAX_PROCESS_RECORD
import portfolio_review as port
import portfolio_accounting as accounting

SCHEMA='oe-science-portfolio-planner/1'
ALGORITHM='oe-portfolio-planner/1'
SOLVER_VERSIONS={'numpy':'2.3.5','scipy':'1.17.0'}
LIMITATIONS=[
    'Fixed declared candidate design capacities and one material per technology. Optimize continuous annual wet tonnes and optional one-time commissioning date; no variable sizing, mixing, retirement, startup or peak loads.',
    'Full declared outlet allocation required. Shared receiving capacities are screening envelopes, not actual permits or verified acceptance.',
    'Only the issued pre-decay residual subsystem. Existing upstream plan is not altered. Raw residual is charged at its actual remaining amount; no avoided upstream credit.',
    'Real EUR price year, investment and explicit periodic replacements at start of year; fixed, variable, receiving and loaded freight at year end. No revenue, salvage or post-horizon costs.',
    'Declared climate factors exclude modeled fossil WtE CO2, included separately. No avoided emissions, full LCA, external validation or guarantees under uncertainty.',
    'A finite fixed-design MILP with a relative gap limit and independent physical replay, not a global optimum over all facility designs.'
]
INVEST_FIELDS='earliestYear latestYear lifeYears replacementEUR replacementKgCO2e'


def validate(q, ack=True):
    fields(q,'technology template priceYear source boundary routes destinations objective limits investment acknowledged')
    need(q['technology']=='portfolio-planner','Portfolio planner technology')
    port.validate(q['template'])
    # Reuse the accounting validation for every explicit factor, price, objective and limit.
    accounting.validate(dict(technology='portfolio-accounting',alternatives=[q['template']],priceYear=q['priceYear'],source=q['source'],boundary=q['boundary'],routes=q['routes'],destinations=q['destinations'],objective=q['objective'],limits=q['limits'],acknowledged=q['acknowledged']),ack)
    for name,f in q['template']['fates'].items():
        need(Decimal(str(f['treatment']))+Decimal(str(f['disposal']))==1,'Planner requires complete outlet fate: '+name)
    fields(q['investment'],' '.join(sorted(q['routes'])))
    for k,r in q['investment'].items():
        fields(r,INVEST_FIELDS);integer(r['earliestYear'],1900,9999);integer(r['latestYear'],r['earliestYear'],9999);integer(r['lifeYears'],1,100)
        num(r['replacementEUR'],0,1e12,k+' replacement EUR');num(r['replacementKgCO2e'],0,1e12,k+' replacement climate')
    return q


def source(parent,b,q):
    return dict(studyBinding=parent['binding'],profileSha256=b['profileSha256'],archiveSha256=b['archiveSha256'],reviewSha256=b['reviewSha256'],project=b['project'],revision=b['revision'],priceYear=b['priceYear'],algorithm=ALGORITHM,solverVersions=SOLVER_VERSIONS,networkSha256=sha(parent['files']['network.json']),accountingCodeSha256=sha256(Path(accounting.__file__).read_bytes()).hexdigest(),codeSha256=sha256(Path(__file__).read_bytes()).hexdigest(),physical=port.source(parent,b,q['template']))


def selected(parent, q):
    matches=[p for p in parent['plans'] if p['id']==q['template']['plan']]
    need(len(matches)==1,'Unknown planner plan');return matches[0]


def row_physics(tech,r):
    if tech=='compost':external=r['addedWaterT'];other=r['apparentDryLossT']+r['apparentWaterRemovalT']
    elif tech=='ad':external=r['addedWaterT'];other=fsum(r[k] for k in ('methaneT','carbonDioxideT','ammoniaSideT','sulfideSideT'))
    elif tech=='wte':external=r['airT']+r['reagentT'];other=r['stackGasT']+r['stackDustT']
    else:external=r['agentT'];other=0.
    masses={name:r[key] for name,key,_,_ in port.STREAMS[tech]}
    near(r['processedT']+external,other+fsum(masses.values()),'Planner independent route closure',1e-5)
    return dict(externalT=external,otherT=other,masses=masses,fossilKg=1000*r.get('fossilCo2T',0.))


def receiving(tech,physics,q):
    cap=dict.fromkeys(port.CAPACITIES,0.)
    for name,_,t,d in port.STREAMS[tech]:
        f=q['template']['fates'][tech+'.'+name];m=physics['masses'][name]
        if t:cap[t]+=m*f['treatment']
        if d:cap[d]+=m*f['disposal']
    return cap


def unit_terms(tech,phys,q,n):
    dest=q['destinations'];r=q['routes'][tech];cap=receiving(tech,phys,q)
    # Remaining raw flow is independently charged; this is its algebraic marginal term.
    cap['rawDisposal']-=1
    tkm=r['inboundKm']+fsum(v*dest[k]['loadedKm'] for k,v in cap.items())
    cost=r['variableEURt']+fsum(v*dest[k]['feeEURt'] for k,v in cap.items())+tkm*n['freightPrice']
    ghg=r['otherKgCO2eT']+phys['fossilKg']+fsum(v*dest[k]['kgCO2eT'] for k,v in cap.items())+tkm*n['freightKgCO2e']
    return cap,cost,ghg


def coefficients(parent,b,q):
    out={}
    for route in q['template']['routes']:
        tech=route['technology'];full={**route,'fraction':1.0}
        rows=port.ENGINES[tech].evaluate(parent,b,full)['result']['annual']
        units=[]
        for r in rows:
            x=r['processedT'];p=row_physics(tech,r)
            if x>0:
                units.append(dict(externalT=p['externalT']/x,otherT=p['otherT']/x,masses={k:v/x for k,v in p['masses'].items()},fossilKg=p['fossilKg']/x))
        need(units,'No feed for '+tech);u=units[0]
        for v in units[1:]:
            for k in ('externalT','otherT','fossilKg'):near(v[k],u[k],'Nonlinear unit coefficient '+tech+' '+k)
            for k in u['masses']:near(v['masses'][k],u['masses'][k],'Nonlinear outlet coefficient '+tech+' '+k)
        out[tech]=u
    return out


def replay_row(parent,b,plan,route,i,amount):
    """Internal single-year calculation, never emitted as a separate source record."""
    tech=route['technology']
    if amount==0:return dict(externalT=0.,otherT=0.,masses={s[0]:0. for s in port.STREAMS[tech]},fossilKg=0.)
    y=parent['years'][i];physical=plan['physical'];audit=plan['audit']
    p={**plan,'physical':{**physical,'annual':[physical['annual'][i]],'residueTonnes':{k:[v[i]] for k,v in physical['residueTonnes'].items()}},'audit':{**audit,'annual':[audit['annual'][i]]}}
    one={**parent,'years':[y],'plans':[p]}
    actual=port.ENGINES[tech].evaluate(one,b,{**route,'fraction':1.0,'capacityTDay':amount/y['days']})['result']['annual'][0]
    near(actual['processedT'],amount,'Planner replay processed mass',1e-5)
    return row_physics(tech,actual)


def schedule_cost(tech,start,n_years,q,rate):
    r=q['routes'][tech];v=q['investment'][tech]
    # No replacement at the horizon boundary.
    replacements=list(range(start+v['lifeYears'],n_years,v['lifeYears']))
    cost=r['capitalEUR']/(1+rate)**start+fsum(v['replacementEUR']/(1+rate)**j for j in replacements)+fsum(r['fixedEURYear']/(1+rate)**(j+1) for j in range(start,n_years))
    climate=r['capitalKgCO2e']+len(replacements)*v['replacementKgCO2e']
    return cost,climate


def milp(*args,**kwargs):
    # Read-only post-sync evidence inspection runs outside the solver venv.
    from scipy.optimize import milp as solve
    return solve(*args,**kwargs)


def evaluate(parent,b,q):
    import numpy as np
    import scipy
    from scipy.optimize import Bounds, LinearConstraint
    need({'numpy':np.__version__,'scipy':scipy.__version__}==SOLVER_VERSIONS,'Use the pinned planner solver environment')
    validate(q);need(q['priceYear']==b['priceYear'],'Planner price year differs from issued study')
    src=source(parent,b,q);plan=selected(parent,q);years=parent['years'];N=len(years);need(1<=N<=50,'Planner horizon 1–50 years')
    y0=years[0]['year'];need([y['year'] for y in years]==list(range(y0,y0+N)),'Contiguous represented years required')
    routes={r['technology']:r for r in q['template']['routes']};techs=list(routes);K=len(techs);n=parent['files']['network.json']['network'];rate=n['realDiscount']
    for v in q['investment'].values():need(y0<=v['earliestYear']<=v['latestYear']<y0+N,'Investment window outside study horizon')
    units=coefficients(parent,b,q);terms={k:unit_terms(k,units[k],q,n) for k in techs}
    # x: continuous annual wet tonnes; z: binary commissioning year, at most one per route.
    size=2*K*N;idx={k:i for i,k in enumerate(techs)}
    def x(k,j):return idx[k]*N+j
    def z(k,j):return K*N+idx[k]*N+j
    cost=np.zeros(size);clim=np.zeros(size);mass=np.zeros(size);lb=np.zeros(size);ub=np.zeros(size);integ=np.zeros(size,dtype=int);integ[K*N:]=1
    inv=plan['physical']['residueTonnes'];raw=[a['wetT'] for a in plan['physical']['annual']];dest=q['destinations'];rd=dest['rawDisposal']
    const_cost=fsum(v*(rd['feeEURt']+rd['loadedKm']*n['freightPrice'])/(1+rate)**(j+1) for j,v in enumerate(raw))
    const_climate=fsum(v*(rd['kgCO2eT']+rd['loadedKm']*n['freightKgCO2e']) for v in raw)
    mat=[];lower=[];upper=[]
    def constraint(entries,hi,lo=-np.inf):
        a=np.zeros(size)
        for i,v in entries:a[i]+=v
        mat.append(a);lower.append(lo);upper.append(hi)
    for k,r in routes.items():
        v=q['investment'][k];cap,cu,gu=terms[k]
        constraint([(z(k,j),1.) for j in range(N)],1.)
        for j,y in enumerate(years):
            ub[x(k,j)]=min(inv[r['material']][j],r['capacityTDay']*y['days']);mass[x(k,j)]=1.
            ub[z(k,j)]=float(v['earliestYear']<=y['year']<=v['latestYear']);cost[x(k,j)]=cu/(1+rate)**(j+1);clim[x(k,j)]=gu
            cost[z(k,j)],clim[z(k,j)]=schedule_cost(k,j,N,q,rate)
            constraint([(x(k,j),1.),*((z(k,h),-r['capacityTDay']*y['days']) for h in range(j+1))],0.)
    for j,y in enumerate(years):
        for m in {r['material'] for r in routes.values()}:
            constraint([(x(k,j),1.) for k,r in routes.items() if r['material']==m],inv[m][j])
        for g in port.CAPACITIES:
            constant=raw[j] if g=='rawDisposal' else 0.
            constraint([(x(k,j),terms[k][0][g]) for k in techs],q['template']['capacities'][g]*y['days']-constant,-constant)
    if 'grossCost' in q['limits']:constraint(list(enumerate(cost)),q['limits']['grossCost']-const_cost)
    if 'climate' in q['limits']:constraint(list(enumerate(clim)),q['limits']['climate']-const_climate)
    if 'processed' in q['limits']:constraint(list(enumerate(mass)),np.inf,q['limits']['processed'])
    objective=cost if q['objective']=='grossCost' else clim
    # Scale only the objective to reduce numerical dynamic range; constraint units stay explicit.
    scale=max(1.,float(np.max(np.abs(objective)))/1e4)
    solved=milp(objective/scale,integrality=integ,bounds=Bounds(lb,ub),constraints=LinearConstraint(np.array(mat),lower,upper),options={'time_limit':30.,'mip_rel_gap':1e-9})
    result=dict(status='INFEASIBLE' if solved.status==2 else 'NONOPTIMAL',solverStatus=int(solved.status),relativeGap=None,plan=None,limitations=LIMITATIONS,priceYear=b['priceYear'],scope='DECLARED_FIXED_DESIGN_ANNUAL_MILP',scientificAcceptance='NOT_ASSERTED',projectWritten=False,baselineChanged=False)
    gap=getattr(solved,'mip_gap',None)
    if solved.status==0 and solved.x is not None and gap is not None and isfinite(gap) and 0<=gap<=1e-8:
        vec=solved.x;need(len(vec)==size and np.isfinite(vec).all(),'Finite solver vector required');near(float(objective@vec),float(solved.fun)*scale,'Solver objective identity',1e-4);starts={}
        for k in techs:
            vals=[float(vec[z(k,j)]) for j in range(N)];need(all(abs(v-round(v))<=1e-6 for v in vals),'Planner integrality check');chosen=[j for j,v in enumerate(vals) if round(v)==1];need(len(chosen)<=1,'Multiple commissioning dates');starts[k]=chosen[0] if chosen else None
            if chosen:need(ub[z(k,chosen[0])]==1,'Commissioning outside window')
        annual=[]
        for j,y in enumerate(years):
            days=y['days'];flows={};caps=dict.fromkeys(port.CAPACITIES,0.);external=other=fossil=0.;used=dict.fromkeys(inv,0.);capital=replacement=capital_ghg=fixed=variable=process_ghg=tkm=0.;outlets={}
            for k,r in routes.items():
                a=float(vec[x(k,j)]);need(a>=-1e-7,'Negative solver flow');a=0. if abs(a)<=1e-7 else a
                # The original route contract has a positive capacity floor. Fail closed for ambiguous tiny flows.
                need(a==0 or a/days>=1e-8,'Flow below physical replay resolution')
                start=starts[k];active=start is not None and j>=start
                need(a<=min(inv[r['material']][j],r['capacityTDay']*days)*(1 if active else 0)+1e-6,'Planner annual capacity replay')
                f=replay_row(parent,b,plan,r,j,a);u=units[k]
                for key in ('externalT','otherT','fossilKg'):near(f[key],a*u[key],'Replayed '+k+' '+key,1e-5)
                for key,value in f['masses'].items():near(value,a*u['masses'][key],'Replayed '+k+' '+key,1e-5);outlets[k+'.'+key]=value
                for key,value in receiving(k,f,q).items():caps[key]+=value
                external+=f['externalT'];other+=f['otherT'];fossil+=f['fossilKg'];used[r['material']]+=a;flows[k]=a
                tkm+=a*q['routes'][k]['inboundKm'];variable+=a*q['routes'][k]['variableEURt'];process_ghg+=a*q['routes'][k]['otherKgCO2eT']
                if active:
                    cost_f=q['routes'][k];life=q['investment'][k];fixed+=cost_f['fixedEURYear']
                    if j==start:capital+=cost_f['capitalEUR'];capital_ghg+=cost_f['capitalKgCO2e']
                    elif (j-start)%life['lifeYears']==0:replacement+=life['replacementEUR'];capital_ghg+=life['replacementKgCO2e']
            for m,v in used.items():need(v<=inv[m][j]+1e-6,'Planner material capacity replay')
            processed=fsum(flows.values());remaining=raw[j]-processed;need(remaining>=-1e-6,'Negative raw residual');caps['rawDisposal']=max(0.,remaining)
            for k,v in caps.items():need(v<=q['template']['capacities'][k]*days+1e-6,'Planner receiving capacity replay: '+k)
            near(raw[j]+external,fsum(caps.values())+other,'Planner entire boundary closure',1e-5)
            tkm+=fsum(v*dest[k]['loadedKm'] for k,v in caps.items());fee=fsum(v*dest[k]['feeEURt'] for k,v in caps.items());receiving_ghg=fsum(v*dest[k]['kgCO2eT'] for k,v in caps.items())
            freight=tkm*n['freightPrice'];freight_ghg=tkm*n['freightKgCO2e'];discount=(1+rate)**(-j);pv=(capital+replacement)*discount+(fixed+variable+fee+freight)*discount/(1+rate);ghg=capital_ghg+process_ghg+fossil+receiving_ghg+freight_ghg
            annual.append(dict(year=y['year'],days=days,baselineResidualT=raw[j],processedT=processed,rawResidualT=remaining,externalT=external,boundaryOtherT=other,flowsT=flows,receivingT=caps,outletsT=outlets,capitalEUR=capital,replacementEUR=replacement,fixedEUR=fixed,variableEUR=variable,receivingEUR=fee,freightEUR=freight,loadedTkm=tkm,investmentKgCO2e=capital_ghg,otherProcessKgCO2e=process_ghg,fossilWtEKgCO2=fossil,receivingKgCO2e=receiving_ghg,freightKgCO2e=freight_ghg,discountedEUR=pv,climateKgCO2e=ghg))
        metrics=dict(grossCost=fsum(a['discountedEUR'] for a in annual),climate=fsum(a['climateKgCO2e'] for a in annual),processed=fsum(a['processedT'] for a in annual))
        near(metrics['grossCost'],float(cost@vec)+const_cost,'Independent cost replay',1e-4);near(metrics['climate'],float(clim@vec)+const_climate,'Independent climate replay',1e-4);near(metrics['processed'],float(mass@vec),'Independent throughput replay',1e-5)
        for k,v in q['limits'].items():need((metrics[k]>=v-1e-6 if k=='processed' else metrics[k]<=v+1e-6),'Planner limit replay: '+k)
        result.update(status='OPTIMAL_DECLARED_MODEL',relativeGap=float(gap),plan=dict(commissioned={k:y0+j if j is not None else None for k,j in starts.items()},annual=annual,metrics=metrics))
    rec=dict(schema=SCHEMA,source=src,query=deepcopy(q),result=result);rec['sha256']=sha(rec);need(len(encode(rec))<=MAX_PROCESS_RECORD,'Planner record size');return rec


def restore(raw,parent,b):
    r=parse(raw,MAX_PROCESS_RECORD);fields(r,'schema source query result sha256');need(r['schema']==SCHEMA and r['sha256']==sha({k:v for k,v in r.items() if k!='sha256'}),'Planner checksum mismatch')
    q=validate(r['query']);need(type(r['source']) is dict and r['source'].get('studyBinding')==parent['binding'],'Planner record belongs to a different study, plan or algorithm')
    need(q['template']['plan'] in {p['id'] for p in parent['plans']} and all(a['material'] in {m['id'] for m in parent['files']['site.json']['materials']} for a in q['template']['routes']),'Planner record belongs to a different study, plan or algorithm')
    need(r['source']==source(parent,b,q),'Planner record belongs to a different study, plan or algorithm')
    return {**q,'acknowledged':False}
