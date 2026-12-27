"""P2 entry check. Rebuild current inputs and verify a mass and fee ledger in grams.

The transported object stays an ordinary OE-CITY file. The summary has no
authority to modify a project or provide scientific acceptance.
"""
from collections import Counter
from decimal import Decimal
from pathlib import Path
import sys
if __name__ == "__main__":
    sys.path[:0] = [str(Path(__file__).resolve().parent.parent / name) for name in ("profile", "study")]
from bounds import need
from bridge import digest


def units(text, scale):
    value = Decimal(text.replace(',', '.')) * scale
    need(value.is_finite() and value >= 0 and value == int(value), 'precision')
    return int(value)


def replay(raw):
    from city_desk import adapter, unpack
    state = unpack(raw)['current']
    plan = state.get('links') or {}
    need(plan.get('schema') in ('oe-facility-map/1', 'oe-facility-map/2'), 'network')
    view = adapter(op='review', **state)
    doc, ctx, report = view['doc'], view['linkContext'], view['linkReport']
    need(not report['reason'] and plan['year'] == ctx['year'] and
         report['revision'] == doc['revision'], 'stale')
    days = int(plan['days'])
    need(0 < days <= ctx['days'], 'days')
    incoming, outgoing, ports, totals = Counter(), Counter(), Counter(), Counter()
    routes, receivers, nodes = [], [], {n['id']: n for n in plan['nodes']}
    for e in plan['edges']:
        a, b, port = e['from'], e['to'], e['output']
        material = nodes[a]['material'] if port == 'out' else port
        need(material == nodes[b]['material'] and material != 'unspecified', 'material')
        grams = units(e['tonnes'], 10**6)
        need(grams > 0, 'amount')
        outgoing[a] += grams
        incoming[b] += grams
        ports[a, port] += grams
        routes.append(dict(start=a, end=b, port=port, material=material, grams=grams))
    feed = weighted = 0
    for k, n in nodes.items():
        limit = units(n['value'], days * 1000 if n['unit'] == 'kg/d' else 10**6)
        if n['role'] == 'source':
            need(not incoming[k] and outgoing[k] == limit, 'supply')
            feed += limit
            continue
        need(0 < incoming[k] <= limit, 'capacity')
        if n['role'] == 'receiver':
            need(not outgoing[k], 'terminal')
            totals[n['material']] += incoming[k]
            rate = units(n['rate'], 100)
            weighted += rate * incoming[k]
            receivers.append(dict(id=k, material=n['material'], grams=incoming[k],
                                  freeGrams=limit-incoming[k], centsPerTonne=rate))
        else:
            need(incoming[k] == outgoing[k], 'balance')
            for port in n.get('outputs', []):
                need(ports[k, port['id']] == units(port['tonnes'], 10**6), 'output')
    cents = (weighted + 500000) // 1000000
    need(feed == sum(totals.values()) == report['terminal'] == report['total'] and
         feed <= Decimal(str(ctx['generated']))*1000000 and cents == report['cents'], 'balance')
    return dict(schema='oe-p2-intake/1', scope='INPUT_REPLAY_ONLY', fileSha256=digest(raw),
                city=doc['id'], revision=doc['revision'], year=plan['year'], days=days,
                basis=plan['basis'], origin=plan['origin'], source=plan['source'],
                grams=feed, receiverFeeCents=cents, materials=dict(totals),
                receivers=receivers, routes=routes)


if __name__ == '__main__':
    import json
    file = Path(sys.argv[1])
    need(file.stat().st_size <= 1048576, 'size')
    print(json.dumps(replay(file.read_bytes()), ensure_ascii=True, indent=2))
