"""Real-EUR project cash flows for declared, physically replayed residual plans.

Rank a bounded set of schedules. Never dispatch on revenue, change the upstream
plan, monetize upstream recovery again, or report external investment acceptance.
"""
from copy import deepcopy
from hashlib import sha256
from math import fsum
from pathlib import Path
import re

from bounds import fields, need, num, integer, near, encode, parse, sha
from process_review import MAX_PROCESS_RECORD
import portfolio_accounting as accounting
import portfolio_planner as planner
import portfolio_sizes as sizes
import portfolio_review as port

SCHEMA = 'oe-science-portfolio-finance/1'
MATERIALS = ('compost.product', 'ad.cake', 'pyrolysis.char', 'pyrolysis.organicCondensate', 'gasification.rawGas')
ENERGY = ('electricity', 'heat')
MARKETS = 'buyer quality source price annualLimit qualified internal deliveryEUR bufferShare bufferEUR growth'
CHARGES = 'lastYear maintenanceEUR closureEUR salvageEUR'
MAX_FINANCES = 12
PER_RUN = 5
LIMITS = [
    'Declared residual subsystem only. No change to upstream sales, baseline project, emissions or physical dispatch.',
    'Ranks fixed schedules from the stated planner objective. No market-driven reoptimization or feasibility gain from sales.',
    'Common real EUR price year. Capital and renewal at year start. Service fees, sales, operations, closure and salvage at year end.',
    'Optional upgrades change financial timing and enforce prior capacity on fixed flows. Emissions are not recalculated.',
    'Net AD and WtE outputs only. No chemical energy, avoided emissions or carbon credits sold.',
    'Material buffer clears to the stated original outlets in the same year. No interyear trading. Unsold energy is curtailed.',
    'Before financing and tax. Market assumptions and outlet quality are not verified contracts, permits or guarantees.',
]


def variants(design):
    need(type(design) is dict and design.get('acknowledged') is False,
         'Finance requires settings without prior consent')
    if design.get('technology') == 'portfolio-sizes':
        return sizes.variants({**design, 'acknowledged': True})
    return [([], planner.validate({**design, 'acknowledged': True}))]


def products(fixed):
    techs = fixed['routes']
    return [k for k in MATERIALS if k.split('.')[0] in techs] + (
        list(ENERGY) if set(techs) & {'ad', 'wte'} else [])


def validate(parent, b, q):
    fields(q, 'technology design source kind priceYear currency fxEUR fxSource inflation gateEURt '
              'life markets stress acknowledged')
    need(q['technology'] == 'portfolio-finance' and q['acknowledged'] is True,
         'Explicit finance acknowledgement required')
    cases = variants(q['design'])
    fixed = cases[0][1]
    mismatch = 'Finance record belongs to a different study, plan or algorithm'
    need(fixed['template']['plan'] in {p['id'] for p in parent['plans']} and all(
        r['material'] in {m['id'] for m in parent['files']['site.json']['materials']}
        for r in fixed['template']['routes']), mismatch)
    need(integer(q['priceYear'], 1900, 9999) == fixed['priceYear'] == b['priceYear'], mismatch)
    start, end = parent['years'][0]['year'], parent['years'][-1]['year']
    need(all(start <= v['earliestYear'] <= v['latestYear'] <= end
             for v in fixed['investment'].values()), mismatch)
    for k in ('source', 'fxSource'):
        accounting.note(q[k], k)
    need(q['kind'] in ('SYNTHETIC', 'DECLARED'), 'Finance evidence type')
    need(type(q['currency']) is str and re.fullmatch('[A-Z]{3}', q['currency']), 'Quote currency')
    num(q['fxEUR'], 1e-8, 1e4, 'EUR per quote unit')
    need(q['currency'] != 'EUR' or q['fxEUR'] == 1, 'EUR conversion must equal one')
    num(q['inflation'], -0.2, 0.5, 'inflation')
    num(q['gateEURt'], 0, 1e6, 'gate fee')
    fields(q['stress'], 'price demand yield')
    for k, v in q['stress'].items():
        num(v, 0, 5, k+' multiplier')
    fields(q['life'], ' '.join(sorted(fixed['routes'])))
    for k, v in q['life'].items():
        fields(v, CHARGES + (' expansion' if type(v) is dict and 'expansion' in v else ''))
        if 'expansion' in v:
            ex = v['expansion']
            fields(ex,'year capitalEUR')
            option = q['design'].get('options',{}).get(k)
            capacity = next(r['capacityTDay'] for r in fixed['template']['routes'] if r['technology']==k)
            need(option and option['capacityTDay']>capacity, 'Expansion requires a larger alternative')
            need(fixed['objective']=='grossCost' and set(fixed['limits']) <= {'processed'},
                 'Phased finance requires cost dispatch without a cost or climate limit')
            integer(ex['year'],start+1,end)
            num(ex['capitalEUR'],0,1e12,'Incremental expansion investment')
        integer(v['lastYear'], start, end)
        for name in ('maintenanceEUR', 'closureEUR', 'salvageEUR'):
            num(v[name], 0, 1e12, k+' '+name)
    fields(q['markets'], ' '.join(products(fixed)))
    for k, m in q['markets'].items():
        if m is None:  # explicitly no contract or internal use
            continue
        fields(m, MARKETS)
        for key in ('source', 'buyer', 'quality'):
            accounting.note(m[key], k+' '+key)
        for key in ('qualified', 'internal', 'bufferShare'):
            num(m[key], 0, 1, k+' '+key)
        for key in ('price', 'deliveryEUR', 'bufferEUR'):
            num(m[key], 0, 1e6, k+' '+key)
        num(m['annualLimit'], 0, 1e12, k+' offtake')
        num(m['growth'], -1, 0.5, k+' real growth')
        need(k not in ENERGY or m['bufferShare'] == m['bufferEUR'] == 0, 'No energy storage')
    return cases


def source(parent, b, q):
    d = q['design']
    nested = sizes.source if d['technology'] == 'portfolio-sizes' else planner.source
    return dict(studyBinding=parent['binding'], algorithm='oe-residual-finance/1',
                codeSha256=sha256(Path(__file__).read_bytes()).hexdigest(), design=nested(parent,b,d))


def returns(cash):
    """IRR for conventional cash only. More than one sign change is ambiguous.
    Solve for the positive discount factor by monotone sign bracketing.
    """
    nz = [x for x in cash if x != 0]
    changes = sum((a < 0) != (b < 0) for a,b in zip(nz, nz[1:]))
    if not changes:
        return None, 'NO_ROOT' if nz else 'ALL_ZERO'
    if changes > 1:
        return None, 'NONCONVENTIONAL'
    lo, hi = 1e-6, 1e4
    def same(factor):
        value = 0.
        for amount in reversed(cash):
            value = amount + value*factor
        return (value < 0) == (nz[0] < 0)
    if not same(lo) or same(hi):
        return None, 'OUT_OF_RANGE'
    for _ in range(100):
        mid = (lo + hi) / 2
        if same(mid):
            lo = mid
        else:
            hi = mid
    return 1/((lo+hi)/2)-1, 'UNIQUE'


def payback(cash):
    # End of the last period in deficit followed by sustained recovery.
    if not any(v < 0 for v in cash):
        return None
    negative = [i for i in range(len(cash)) if fsum(cash[:i+1]) < -1e-7]
    return negative[-1]+1 if negative and negative[-1]+1 < len(cash) else None


def metrics(annual, rate, gate):
    cash = [0.] * (len(annual)+1)
    for i, a in enumerate(annual):
        cash[i] -= a['investmentEUR']
        cash[i+1] += a['endCashEUR']
    pv = [v/(1+rate)**i for i,v in enumerate(cash)]
    npv = fsum(pv)
    near(npv, fsum(a['pvEUR'] for a in annual), 'timed present value', 1e-4)
    ton = fsum(a['inletT']/(1+rate)**(i+1) for i,a in enumerate(annual))
    gross = fsum(a['expensePV'] for a in annual)
    sales = fsum(a['salesEUR']/(1+rate)**(i+1) for i,a in enumerate(annual))
    near(npv, fsum([sales, gate*ton, -gross]), 'sales, gate and expense PV', 1e-4)
    irr, status = returns(cash)
    return dict(npvEUR=npv, costPV=gross, salesPV=sales, gatePV=gate*ton,
                irr=irr, irrStatus=status, paybackYears=payback(cash),
                discountedPaybackYears=payback(pv), timedEUR=cash,
                grossEURt=gross/ton if ton else None,
                breakEvenEURt=(gross-sales)/ton if ton else None,
                netEURt=-npv/ton if ton else None)


def market(amount, key, offer, factor, year, fx, original_fee):
    """Eligibility applies to output after internal use. Buffer is a subset of unsold."""
    internal = eligible = sold = rate = delivery = buffer = storage = 0.
    if offer is not None:
        internal = amount*offer['internal']
        eligible = (amount-internal)*min(1., offer['qualified']*factor['yield'])
        sold = min(eligible, offer['annualLimit']*factor['demand'])
        rate = offer['price']*fx*(1+offer['growth'])**year*factor['price']
        delivery = sold*offer['deliveryEUR']
        buffer = (amount-internal-sold)*offer['bufferShare']
        storage = buffer*offer['bufferEUR']
    remaining = amount-internal-sold
    near(amount, internal+sold+remaining, 'Product allocation '+key)
    need(min(internal, sold, remaining) >= 0 and sold <= eligible, 'Product limits')
    return dict(output=amount, internal=internal, eligible=eligible, sold=sold,
                unsold=remaining, buffered=buffer, unitEUR=rate, revenueEUR=sold*rate,
                avoidedEUR=(sold+internal)*original_fee, unsoldEUR=remaining*original_fee,
                deliveryEUR=delivery, bufferEUR=storage)


def fees(fixed, freight):
    result = dict.fromkeys(products(fixed), 0.)
    for k in result:
        if k in ENERGY:
            continue
        tech, name = k.split('.')
        _, _, treatment, disposal = next(s for s in port.STREAMS[tech] if s[0] == name)
        split = fixed['template']['fates'][k]
        for leg, dest in [('treatment',treatment), ('disposal',disposal)]:
            if dest:
                r = fixed['destinations'][dest]
                result[k] += split[leg]*(r['feeEURt'] + r['loadedKm']*freight)
    return result


def outputs(parent, b, fixed, plan):
    # Net energy comes only from physical engine rows, never the chemical ledger.
    values = [{k:a['outletsT'].get(k,0.) for k in products(fixed)} for a in plan['annual']]
    for route in fixed['template']['routes']:
        tech = route['technology']
        if tech not in ('ad','wte'):
            continue
        full = port.ENGINES[tech].evaluate(parent,b,{**route, 'fraction':1.})['result']['annual']
        for amounts, a, r in zip(values, plan['annual'], full, strict=True):
            x = a['flowsT'][tech]
            if x:
                need(0 < x <= r['processedT']+1e-6, 'Energy throughput')
                # Same composition and linear per-tonne settings as the physical plan.
                scale = x/r['processedT']
                amounts['electricity'] += max(0.,r['netElectricKWh'])*scale
                amounts['heat'] += max(0.,r['netHeatKWh' if tech == 'ad' else 'usefulHeatKWh'])*scale
    return values


def scenarios(q):
    return dict(base=dict(price=1., demand=1., **{'yield':1.}),
                stress=q['stress'], noBuyer=dict(price=1., demand=0., **{'yield':1.}))


def phased(plan, q, names):
    """Price an explicitly timed upgrade on an already solved flow sequence.

    For the enlarged option only, pay the base plant first and the declared
    incremental upgrade later. Never apply the full up-front option cost too.
    """
    selected = {k:q['life'][k]['expansion'] for k in names
                if 'expansion' in q['life'][k] and plan['commissioned'][k] is not None}
    if not selected:
        return {}, []
    base = q['design']['planner']
    capacities = {r['technology']:r['capacityTDay'] for r in base['template']['routes']}
    rejected = []
    for k, ex in selected.items():
        if not plan['commissioned'][k] < ex['year'] <= q['life'][k]['lastYear'] or any(
                a['flowsT'][k] > capacities[k]*a['days']+1e-6
                for a in plan['annual'] if a['year'] < ex['year']):
            rejected.append(k)
    return selected,rejected


def ledger(plan, fixed, q, supply, costs, rate, factor, upgrades):
    annual = []
    for i, (a, amounts) in enumerate(zip(plan['annual'], supply, strict=True)):
        flows = {k:market(v,k,q['markets'][k],factor,i,q['fxEUR'],costs[k])
                 for k,v in amounts.items()}
        def total(key):
            return fsum(m[key] for m in flows.values())
        fixed_cost = maintenance = renewal = closure = salvage = 0.
        capital = expansion = variable = 0.
        year = a['year']
        for tech,start in plan['commissioned'].items():
            life = q['life'][tech]
            if start is None or year < start or year > life['lastYear']:
                continue
            contract,origin = fixed,start
            if tech in upgrades:
                milestone = upgrades[tech]
                if year < milestone['year']:
                    contract = q['design']['planner']
                else:
                    origin = milestone['year']
                    if year == origin:
                        expansion += milestone['capitalEUR']
            route = contract['routes'][tech]
            if year == start:
                capital += route['capitalEUR']
            fixed_cost += route['fixedEURYear']
            variable += a['flowsT'][tech]*route['variableEURt']
            maintenance += life['maintenanceEUR']
            inv = contract['investment'][tech]
            if year > origin and (year-origin) % inv['lifeYears'] == 0:
                renewal += inv['replacementEUR']
            if year == life['lastYear']:
                closure += life['closureEUR']
                salvage += life['salvageEUR']
        capex = capital + expansion + renewal
        displaced = total('avoidedEUR')
        onward = a['receivingEUR']+a['freightEUR']-displaced
        need(onward >= -1e-5 and onward+1e-5 >= total('unsoldEUR'), 'Outlet fee reconciliation')
        operations = fsum([fixed_cost, maintenance, variable, max(0.,onward),
                           total('deliveryEUR'), total('bufferEUR')])
        sales = total('revenueEUR')
        gate = q['gateEURt']*a['baselineResidualT']
        end = fsum([gate, sales, salvage, -operations, -closure])
        discount = (1+rate)**(-i)
        pv = (-capex+end/(1+rate))*discount
        expense = (capex+(operations+closure-salvage)/(1+rate))*discount
        # Cross-check against the original gross rows, replacing only changed terms.
        change = (a['capitalEUR']+a['replacementEUR']-capex)*discount + discount/(1+rate)*fsum([
            a['fixedEUR']-fixed_cost, a['variableEUR']-variable, -maintenance, displaced, -total('deliveryEUR'),
            -total('bufferEUR'), -closure, salvage, sales, gate])
        near(pv, -a['discountedEUR']+change, 'Gross-to-net annual bridge',1e-4)
        inflation = 1+q['inflation']
        nominal_investment = capex*inflation**i
        nominal_end = end*inflation**(i+1)
        nominal_factor = (1+rate)*inflation
        near(pv, (nominal_end/nominal_factor-nominal_investment)/nominal_factor**i,
             'Real and nominal PV',1e-4)
        annual.append(dict(year=year, inletT=a['baselineResidualT'], processedT=a['processedT'],
            capitalEUR=capital, expansionEUR=expansion, replacementEUR=renewal, investmentEUR=capex,
            fixedEUR=fixed_cost, variableEUR=variable, maintenanceEUR=maintenance,
            originalFreightEUR=a['freightEUR'], originalReceivingEUR=a['receivingEUR'],
            displacedEUR=displaced, unsoldEUR=total('unsoldEUR'), bufferEUR=total('bufferEUR'),
            deliveryEUR=total('deliveryEUR'), operatingEUR=operations, salesEUR=sales,
            gateEUR=gate, closureEUR=closure, salvageEUR=salvage, endCashEUR=end,
            netEUR=end-capex, nominalInvestmentEUR=nominal_investment,
            nominalEndCashEUR=nominal_end, expensePV=expense, pvEUR=pv, products=flows))
    return dict(metrics=metrics(annual,rate,q['gateEURt']),annual=annual)


def evaluate(parent, b, q):
    cases = validate(parent,b,q)
    network = parent['files']['network.json']['network']
    rate = network['realDiscount']
    rows = []
    for index,(names,fixed) in enumerate(cases):
        solved = planner.evaluate(parent,b,fixed)['result']
        plan = solved['plan']
        row = dict(index=index, alternatives=names, status=solved['status'],
                   capacities={r['technology']:r['capacityTDay'] for r in fixed['template']['routes']},
                   commissioned=None, grossPV=None, scenarios={})
        rows.append(row)
        if plan is None:
            need(row['status'] in ('INFEASIBLE','NONOPTIMAL'), 'Invalid schedule')
            continue
        need(row['status']=='OPTIMAL_DECLARED_MODEL', 'Unverified plan')
        row.update(commissioned=plan['commissioned'], grossPV=plan['metrics']['grossCost'])
        conflicts = [k for k,start in plan['commissioned'].items() if start is not None and
                     (start > q['life'][k]['lastYear'] or any(
                         a['year']>q['life'][k]['lastYear'] and a['flowsT'][k]>0 for a in plan['annual']))]
        if conflicts:
            row.update(status='RETIREMENT_CONFLICT', conflicts=conflicts)
            continue
        upgrades,conflicts = phased(plan,q,names)
        if conflicts:
            row.update(status='EXPANSION_CONFLICT',conflicts=conflicts)
            continue
        row['upgrades'] = upgrades
        supply = outputs(parent,b,fixed,plan)
        costs = fees(fixed,network['freightPrice'])
        for case,factor in scenarios(q).items():
            row['scenarios'][case] = ledger(plan,fixed,q,supply,costs,rate,factor,upgrades)
        row['status'] = 'EVALUATED'
    incomplete = any(r['status']=='NONOPTIMAL' for r in rows)
    eligible = [] if incomplete else [r['index'] for r in rows if r['status']=='EVALUATED']
    order = {'gross':sorted(eligible,key=lambda i:rows[i]['grossPV'])}
    for case in scenarios(q):
        def npv(i):
            return rows[i]['scenarios'][case]['metrics']['npvEUR']
        order[case] = sorted(eligible,key=lambda i:-npv(i))
        for i in eligible:
            m = rows[i]['scenarios'][case]['metrics']
            m['regretEUR'] = npv(order[case][0])-npv(i)
            m['deltaFromBaseEUR'] = npv(i)-npv(0) if 0 in eligible else None
    result = dict(scope='FIXED_SCHEDULE_PROJECT_FINANCE', cases=rows, ranking=order,
                  status='INCOMPLETE' if incomplete else 'RANKED' if eligible else 'NO_ELIGIBLE_CASE',
                  realRate=rate, nominalRate=(1+rate)*(1+q['inflation'])-1,
                  priceYear=b['priceYear'], limitations=LIMITS, projectWritten=False,
                  baselineChanged=False, scientificAcceptance='NOT_ASSERTED')
    record = dict(schema=SCHEMA,source=source(parent,b,q),query=deepcopy(q),result=result)
    record['sha256'] = sha(record)
    need(len(encode(record)) <= MAX_PROCESS_RECORD, 'Finance record limit')
    return record


def restore(raw, parent, b):
    record = parse(raw, MAX_PROCESS_RECORD)
    fields(record,'schema source query result sha256')
    need(record['schema']==SCHEMA and record['sha256']==sha(
        {k:v for k,v in record.items() if k!='sha256'}), 'Finance checksum mismatch')
    src = record['source']
    mismatch = 'Finance record belongs to a different study, plan or algorithm'
    need(type(src) is dict and src.get('studyBinding')==parent['binding'], mismatch)
    q = record['query']
    validate(parent,b,q)
    need(src==source(parent,b,q), mismatch)
    return {**q,'acknowledged':False}
