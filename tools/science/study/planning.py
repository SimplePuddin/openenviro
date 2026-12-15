"""Installed capacity MILP. First-stage binary builds and continuous, dated transport."""
import math
from time import perf_counter
import numpy as np
from scipy.optimize import milp, Bounds, LinearConstraint
from scipy.sparse import coo_matrix
from bounds import need,num,integer,near,sha
from assessment import METRICS,MAXIMIZE,ledger


def outcome(status,has_incumbent,message):
    if status==0 and has_incumbent:return 'OPTIMAL'
    if status==1:
        if 'time limit' in message.lower():return 'TIME_LIMIT'
        return 'FEASIBLE' if has_incumbent else 'LIMIT_NO_SOLUTION'
    if status==2:return 'INFEASIBLE'
    if status==3:return 'UNBOUNDED'
    return 'ERROR'


def sense(k):
    return -1 if k in MAXIMIZE else 1


def solve(st,objective='npc',epsilon=None,built=None,outages=None,seconds=10):
    begin=perf_counter()
    need(objective in METRICS,'objective')
    num(seconds,1e-8,120)
    eps={} if epsilon is None else epsilon
    need(type(eps) is dict and set(eps)<=set(METRICS),'unknown threshold')
    for v in eps.values():num(v,-1e14,1e14,'objective threshold')
    outages={} if outages is None else outages
    opts,loads=st.options,st.loads
    ids={f['id'] for f in opts}
    need(built is None or (len(built)==len(set(built)) and set(built)<=ids),'unknown build')
    for (t,name),avail in outages.items():
        integer(t,0,st.h-1)
        need(name in ids,'offline id')
        num(avail,0,1,'available fraction')
    n,m,h=len(opts),len(loads),st.h
    size=n*(1+h*m)
    lower=np.zeros(size)
    upper=np.ones(size)
    types=np.zeros(size,dtype=np.uint8)
    types[:n]=1
    coeff={k:np.zeros(size) for k in METRICS}
    I=[];J=[];V=[];lo=[];hi=[]
    def constrain(row,a,b):
        for col,v in row:
            if v:
                I.append(len(lo));J.append(col);V.append(v)
        lo.append(a);hi.append(b)
    def index(t,i,j):return n+(m*t+i)*n+j
    sites={}
    for j,f in enumerate(opts):
        if built is not None:lower[j]=upper[j]=int(f['id'] in built)
        sites.setdefault(f['site'],[]).append((j,1))
        for k,v in st.fixed(f).items():coeff[k][j]=v
    for row in sites.values():constrain(row,-np.inf,1)
    for t in range(h):
        for i,l in enumerate(loads):
            demand=st.demands[t][i]
            constrain([(index(t,i,j),1) for j in range(n)],demand,demand)
            for j,f in enumerate(opts):
                x=index(t,i,j)
                if (l['id'],f['id']) not in st.routes:
                    upper[x]=0
                    continue
                upper[x]=demand
                for k,v in st.per_day(t,i,j).items():coeff[k][x]=v
        for j,f in enumerate(opts):
            limit=f['capacity']*outages.get((t,f['id']),1)
            constrain([(index(t,i,j),1) for i in range(m)]+[(j,-limit)],-np.inf,0)
        mass=math.fsum(st.demands[t])
        constrain([(index(t,i,j),f['product']) for i in range(m) for j,f in enumerate(opts)],
                  max(st.p['minProduct']*mass,mass-st.n['landfillExitLimitTDay']),np.inf)
    constrain(enumerate(coeff['capex']),-np.inf,st.n['capexLimit'])
    constrain(enumerate(coeff['stored']),-np.inf,st.limit)
    for k,b in eps.items():
        constrain(enumerate(coeff[k]*sense(k)),-np.inf,b*sense(k))
    matrix=coo_matrix((V,(I,J)),shape=(len(lo),size)).tocsc()
    c=coeff[objective]*sense(objective)
    # Scale only the objective. Constraint bounds stay in engineering units.
    scale=max(1,float(np.max(np.abs(c)))/1e4)
    result=milp(c/scale,integrality=types,bounds=Bounds(lower,upper),
                constraints=LinearConstraint(matrix,lo,hi),
                options={'time_limit':float(seconds),'mip_rel_gap':0.,'presolve':True})
    valid=result.x is not None and np.all(np.isfinite(result.x))
    status=outcome(result.status,valid,result.message)
    gap=getattr(result,'mip_gap',None)
    bound=getattr(result,'mip_dual_bound',None)
    def finite(x):return float(x) if x is not None and math.isfinite(x) else None
    report=dict(status=status,objective=objective,epsilon=eps,rawStatus=int(result.status),
        message=result.message,relativeGap=finite(gap),dualBound=None if finite(bound) is None
        else float(bound)*scale*sense(objective),seconds=perf_counter()-begin,
        variables=size,binaries=n,constraints=len(lo),nonzeros=matrix.nnz,plan=None)
    if not valid or status not in ('OPTIMAL','FEASIBLE','TIME_LIMIT'):return report
    x=result.x.copy()
    need(np.max(np.abs(x[:n]-np.rint(x[:n])))<1e-7,'non-integral build')
    x[:n]=np.rint(x[:n])
    need(np.min(x)>=-1e-8,'negative flow')
    x[x<0]=0
    # HiGHS residuals below 1e-12 t/day cannot describe a separate truck route.
    # This applies only to solver output. Re-audit all masses, constraints and cost.
    dust=(x>0)&(x<1e-12)
    report["roundoffTonnesDaySum"]=float(x[dust].sum())
    x[dust]=0
    for j,f in enumerate(opts):
        for t in range(h):
            values=[index(t,i,j) for i in range(m)]
            cap=x[j]*f['capacity']*outages.get((t,f['id']),1)
            if cap==0:
                need(sum(x[values])<=1e-7,'outage violation')
                x[values]=0
            need(sum(x[values])<=cap+1e-7,'capacity violation')
    assigned=[f['id'] for j,f in enumerate(opts) if x[j]]
    if built is not None:need(set(assigned)==set(built),'first stage changed')
    flows=x[n:].reshape(h,m,n).tolist()
    audit=ledger(st,assigned,flows)
    for k,vector in coeff.items():
        near(audit['metrics'][k],float(vector@x),k,1e-4,5e-9)
    for k,b in eps.items():
        need(sense(k)*(audit['metrics'][k]-b)<=1e-6+abs(b)*1e-9,'epsilon violation')
    near(audit['metrics'][objective],result.fun*scale*sense(objective),'objective value',1e-4,1e-8)
    report['plan']=dict(id=sha([st.source,assigned,flows]),built=assigned,flows=flows,audit=audit)
    report['seconds']=perf_counter()-begin
    return report


def compact(r):
    plan=r['plan']
    return {**{k:v for k,v in r.items() if k!='plan'},'plan':None if plan is None else
            dict(id=plan['id'],built=plan['built'],metrics=plan['audit']['metrics'])}


def sweep(st,primary='npc',secondary='climate',steps=6,epsilon=None):
    """A sampled two-objective frontier. Report individual termination certificates."""
    integer(steps,1,25)
    need(primary!=secondary and primary in METRICS and secondary in METRICS,'objective pair')
    hard={} if epsilon is None else epsilon
    need(primary not in hard and secondary not in hard,'use independent side constraints')
    records=[solve(st,k,hard) for k in (primary,secondary)]
    if any(r['status']!='OPTIMAL' for r in records):
        return dict(runs=records,frontier=[],status='INCOMPLETE')
    span=[r['plan']['audit']['metrics'][secondary] for r in records]
    for j in range(1,steps+1):
        threshold=span[0]+(span[1]-span[0])*j/steps
        if j==steps:threshold=span[1]
        records.append(solve(st,primary,{**hard,secondary:threshold}))
    def coords(r):
        return [sense(k)*r['plan']['audit']['metrics'][k] for k in (primary,secondary)]
    candidates=sorted([r for r in records if r['status']=='OPTIMAL'],key=coords)
    front=[]
    for line in candidates:
        a,b=coords(line)
        if front:
            x,y=coords(front[-1])
            if b>=y or math.isclose(b,y,rel_tol=1e-10,abs_tol=1e-7):continue
            if math.isclose(a,x,rel_tol=1e-10,abs_tol=1e-7):front.pop()
        front.append(line)
    return dict(primary=primary,secondary=secondary,runs=records,frontier=front,
        status='SAMPLED' if len(candidates)==len(records) else 'INCOMPLETE')
