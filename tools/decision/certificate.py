"""Reproducible local solver certificates at two resolutions, same mass and boundary."""
from pathlib import Path
import json
from time import perf_counter
from network import load,network
from highs_adapter import optimize


def run():
    d=load(Path(__file__).with_name("case.json"))
    t=perf_counter()
    ref=network(d)
    rows=[dict(engine='Python',ms=1000*(perf_counter()-t),feasible=ref['feasible'],pareto=len(ref['frontier']))]
    for size in (4,400):
        d['lotTonnes']=4/size
        d['loads'][0]['lots']=size
        for objective in ['cost','power','ghg']:
            t=perf_counter()
            c=optimize(d,objective)
            elapsed=1000*(perf_counter()-t)
            assert c['status']=='OPTIMAL' and c['maxViolation']<=1e-7 and c['mipGap']<=1e-8
            assert sum(c['plan']['lots'][0])==size
            rows.append(dict(lots=size,ms=elapsed,**c))
    failed=optimize(d,ceiling=0)
    assert failed['status']=='INFEASIBLE' and 'plan' not in failed
    rows.append(failed)
    return rows


if __name__=='__main__':
    print(json.dumps(run(),allow_nan=False))
