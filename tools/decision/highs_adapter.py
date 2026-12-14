"""Optional HiGHS MILP. Independent linear coefficients, then nonlinear-free ledger recheck."""
from math import isclose
from network import assess, require, route, validate


def optimize(d, objective='cost', ceiling=None):
    import numpy as np
    from scipy.optimize import milp, Bounds, LinearConstraint
    validate(d)
    opts,loads=d['options'],d['loads']
    n,m=len(opts),len(loads)
    size=m*n+n
    scale=d['lotTonnes']
    annuity=sum((1+d['realDiscount'])**-t for t in range(1,d['years']+1))
    zero=lambda:np.zeros(size)
    cost,ghg,power=zero(),zero(),zero()
    capex,exit_mass,upper=zero(),zero(),np.ones(size)
    rows,lb,ub=[],[],[]
    def add(row,left,right):
        rows.append(row)
        lb.append(left)
        ub.append(right)
    for i,l in enumerate(loads):
        row=zero()
        for j,f in enumerate(opts):
            k=i*n+j
            row[k]=1
            if not route(l,f):
                upper[k]=0
                continue
            upper[k]=l['lots']
            distance=l['km'][f['id']]
            annual=scale*d['days']
            exit_mass[k]=scale*(1-(f['product']+f['other']))
            cost[k]=annual*annuity*(f['variable']+d['gridPrice']*f['gridKWh']+distance*d['freightPrice'])
            ghg[k]=annual*(f['co2Kg']+f['ch4Kg']*d['ch4Factor']+d['gridKgCO2e']*f['gridKWh']+distance*d['freightKgCO2e'])
            power[k]=annual*(f['gridKWh']-f['exportKWh'])
        add(row,l['lots'],l['lots'])
    sites={}
    for j,f in enumerate(opts):
        y=n*m+j
        sites.setdefault(f['site'],zero())[y]=1
        capex[y]=f['capex']
        cost[y]=f['capex']+annuity*f['fixed']
        flow=zero()
        flow[j:n*m:n]=1
        cap=flow*scale
        cap[y]=-f['capacity']
        add(cap,-np.inf,0)
        flow[y]=-1
        add(flow,0,np.inf)
    for row in sites.values():
        add(row,0,1)
    add(capex,0,d['capexLimit'])
    add(exit_mass,0,d['landfillExitLimitTDay'])
    if ceiling is not None:
        from network import number
        add(ghg,0,number(ceiling,1e25))
    c={'cost':cost,'ghg':ghg,'power':power}[objective]
    result=milp(c,integrality=np.ones(size),bounds=Bounds(zero(),upper),constraints=LinearConstraint(rows,lb,ub),
                options={'time_limit':20,'mip_rel_gap':0})
    report=dict(method='HiGHS',objective=objective,solverStatus=int(result.status),
                mipGap=None,nodes=None,integerResidual=None,maxViolation=None)
    if result.status!=0:
        return dict(report,status={1:'LIMIT',2:'INFEASIBLE',3:'UNBOUNDED'}.get(result.status,'FAILED'))
    require(result.status==0 and result.success,'no optimal certificate or numerical failure')
    x=np.rint(result.x)
    require(np.max(abs(result.x-x))<=1e-6,'nonintegral solution')
    plan=assess(d,x[:n*m].astype(int).reshape((m,n)).tolist())
    require(plan is not None,'failed reconstruction')
    require(all((f['id'] in plan['sites'])==bool(x[n*m+j]) for j,f in enumerate(opts)),'build mismatch')
    require(ceiling is None or plan['annualKgCO2e']<=ceiling,'emission constraint')
    value={'cost':plan['npCost'],'power':-plan['annualNetKWh'],'ghg':plan['annualKgCO2e']}[objective]
    require(isclose(value,result.fun,rel_tol=1e-9,abs_tol=1e-7),'objective mismatch')
    activity=np.asarray(rows)@x
    violation=np.maximum(np.array(lb)-activity,activity-np.array(ub))
    max_error=float(max(0,max(violation),max(-x),max(x-upper)))
    require(max_error<=1e-7 and np.isfinite(result.mip_gap) and result.mip_gap<=1e-8,'certificate')
    report.update(status='OPTIMAL',plan=plan,mipGap=float(result.mip_gap),nodes=int(result.mip_node_count),
                  integerResidual=float(max(abs(result.x-x))),maxViolation=max_error,
                  residualByRow=np.maximum(0,violation).tolist(),objectiveMismatch=float(abs(result.fun-value)))
    return report
