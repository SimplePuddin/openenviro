"""Independent check against the previously verified fixed-size browser example.

Only 2054 is available. A 45 t/day combination cannot supply the required
50 t/day. At 50 all routes must be full. At 55 every route must be built,
variable costs are positive and gasification has the highest marginal cost
(1.25 t receiving per t feed), so its final 5 t/day remain unused.
"""
from copy import deepcopy
from hashlib import sha256
from math import isfinite
from bounds import need, near, parse
from portfolio_evidence import open_parent
from accounting_evidence import DEST
from portfolio_sizes import restore


def verify_sizes(study_raw, planner_raw, sizes_raw):
    parent, binding = open_parent(study_raw)
    fixed = parse(planner_raw, 2*1024*1024)
    q = restore(sizes_raw, parent, binding)
    record = parse(sizes_raw, 2*1024*1024)
    result = record['result']
    keys = 'capacityTDay capitalEUR capitalKgCO2e fixedEURYear variableEURt otherKgCO2eT lifeYears replacementEUR replacementKgCO2e'.split()
    options = {
        'compost': dict(zip(keys, [15,120000,21000,6000,9,4,10,50000,5000]), source='Synthetic size comparison'),
        'gasification': dict(zip(keys, [5,40000,10000,2500,10,5,10,30000,3500]), source='Synthetic size comparison'),
    }
    need(q == dict(technology='portfolio-sizes', planner={**fixed['query'], 'acknowledged':False},
                   options=options, acknowledged=False), 'Explicit size comparison fixture')
    need(result['scope']=='DECLARED_DISCRETE_SIZES' and result['objective']=='grossCost'
         and result['priceYear']==2030 and result['status']=='OPTIMAL_DECLARED_SIZES'
         and result['selectedIndex']==3 and result['baselineChanged'] is False
         and result['projectWritten'] is False and result['scientificAcceptance']=='NOT_ASSERTED',
         'Size comparison selection and scope')

    def check(actual, expected, label):
        if isinstance(expected, dict):
            need(type(actual) is dict and set(actual)==set(expected), label+' inventory')
            for k,v in expected.items():
                check(actual[k], v, label+' '+k)
        else:
            need(type(actual) in (int,float), label+' numeric')
            near(actual, expected, label, 1e-5)

    base = fixed['result']['plan']
    # Process 1,825 more wet tonnes via compost and 1,825 fewer via gasification.
    # All other years, external terms and charges stay fixed except as shown.
    shift = 5*365
    delta_t = shift*(.4*.7/.6 - 1.25)
    cost = -40000/1.04**24 + (-1500 - 5475 + delta_t*(2 + 4*.14))/1.04**25
    climate = -9000 - 5475 + delta_t*(20 + 4*.085)
    delta = dict(grossCost=cost, climate=climate, processed=0)
    check(result['differenceFromBase'], delta, 'Size delta')
    expected = {k:v+delta[k] for k,v in base['metrics'].items()}
    expanded = {**expected, 'grossCost':expected['grossCost']+60000/1.04**24+2500/1.04**25,
                'climate':expected['climate']+10000}
    cases = result['cases']
    need(len(cases)==4, 'Size combination count')
    for i,(names,metrics) in enumerate(zip([[],['compost'],['gasification'],['compost','gasification']],
                                          [base['metrics'], expanded, None, expected], strict=True)):
        row = cases[i]
        capacities = dict.fromkeys(base['commissioned'], 10)
        capacities.update({k:options[k]['capacityTDay'] for k in names})
        need(row['index']==i and row['alternatives']==names and row['capacityTDay']==capacities,
             'Size inventory')
        if metrics is None:
            need(row['status']=='INFEASIBLE' and row['solverStatus']==2 and row['commissioned'] is None
                 and row['metrics'] is None and row['relativeGap'] is None, 'Infeasible size exclusion')
        else:
            need(row['status']=='OPTIMAL_DECLARED_MODEL' and row['solverStatus']==0
                 and row['commissioned']==base['commissioned'] and isfinite(row['relativeGap'])
                 and 0<=row['relativeGap']<=1e-8, 'Size subproblem status')
            check(row['metrics'], metrics, 'Size case metrics')
    plan = result['plan']
    check(plan['metrics'], expected, 'Selected size totals')
    need(plan['commissioned']==base['commissioned'] and len(plan['annual'])==25, 'Size schedule')
    for i, (actual, prior) in enumerate(zip(plan['annual'], base['annual'], strict=True)):
        row = deepcopy(prior)
        if i==24:
            row['flowsT'].update(compost=5475, gasification=1825)
            row['externalT'] -= .25*shift
            row['boundaryOtherT'] += (1-.4*.7/.6)*shift
            for k,mass in prior['outletsT'].items():
                change = mass*(.5 if k.startswith('compost.') else -.5 if k.startswith('gasification.') else 0)
                row['outletsT'][k] += change
                row['receivingT'][DEST[k]] += change
            row.update(capitalEUR=460000, fixedEUR=23500, variableEUR=177025,
                       investmentKgCO2e=91000, otherProcessKgCO2e=85775)
            for k,v in dict(receivingEUR=2*delta_t, loadedTkm=4*delta_t, freightEUR=.14*4*delta_t,
                            receivingKgCO2e=20*delta_t, freightKgCO2e=.085*4*delta_t,
                            discountedEUR=cost, climateKgCO2e=climate).items():
                row[k] += v
        check(actual, row, 'Size ledger '+str(i))
    return dict(status='PASS', scope='ISSUED_SIZE_COMPARISON_VERIFICATION', studyBinding=parent['binding'],
                sizesSha256=sha256(sizes_raw).hexdigest(), combinations=4, feasible=3, selectedIndex=3,
                grossEUR=expected['grossCost'], processedT=18250, climateKgCO2e=expected['climate'],
                deltaEUR=cost, projectWritten=False, baselineChanged=False, scientificAcceptance='NOT_ASSERTED')
