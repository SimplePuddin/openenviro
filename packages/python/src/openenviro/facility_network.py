"""V1 daily gross-mass routing ledger; no implied chemistry, reactor or site design."""
import math
import re
from .errors import ValidationError
from .thermal_record import replay_thermal_record

FACILITY_NETWORK_VERSION = 'openenviro-facility-network-v1'
_MAX_MASS = 1e12


def _exact(x, keys, label):
    if type(x) is not dict or set(x) != set(keys):
        raise ValidationError(label + ': exact object fields required')


def _id(x):
    if type(x) is not str or re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]{0,63}', x) is None:
        raise ValidationError('Invalid facility/port ID')


def _mass(x):
    if type(x) not in (int, float) or not 0 <= x <= _MAX_MASS or not math.isfinite(x):
        raise ValidationError('Invalid kg/day amount')


def _source(x):
    _exact(x, ('kind', 'citation'), 'source')
    c = x['citation']
    if x['kind'] not in ('SYNTHETIC', 'ASSUMPTION', 'PUBLISHED', 'MEASURED') or type(c) is not str or not c.strip("\u0009\u000a\u000b\u000c\u000d\u0020\u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff") or any(ord(s) < 32 or ord(s) == 127 or 0xd800 <= ord(s) <= 0xdfff for s in c) or len(c.encode('utf-16-le')) // 2 > 2000:
        raise ValidationError('Invalid source declaration')


def _sum(values):
    # Same explicit ordered accumulation as TypeScript, independent of Python sum changes.
    total = 0.0
    for value in values:
        total += value
    return total


def _close(a, b, label):
    if abs(a-b) > 1e-10 * max(1, abs(a), abs(b)):
        raise ValidationError(label + ': mass mismatch')


def _key(node, port):
    return node + '/' + port


def validate_facility_network(data: dict) -> dict:
    """Check all port allocations, source ownership, terminal destinations and acyclicity."""
    _exact(data, ('schemaVersion', 'nodes', 'routes'), 'network')
    if data['schemaVersion'] != FACILITY_NETWORK_VERSION or type(data['nodes']) is not list or not 2 <= len(data['nodes']) <= 128 or type(data['routes']) is not list or not 1 <= len(data['routes']) <= 512:
        raise ValidationError('Unsupported network version or size')
    nodes, ports, external_ids = {}, {}, set()
    for n in data['nodes']:
        _exact(n, ('id', 'kind', 'externalKgPerDay', 'externalStreamId', 'externalSource', 'maxIncomingKgPerDay', 'capacitySource', 'outputs', 'source'), 'node')
        _id(n['id']); _mass(n['externalKgPerDay']); _source(n['source'])
        if n['externalStreamId'] is not None:
            _id(n['externalStreamId'])
            if n['externalStreamId'] in external_ids:
                raise ValidationError('Duplicate external stream ID')
            external_ids.add(n['externalStreamId']); _source(n['externalSource'])
        elif n['externalKgPerDay'] != 0 or n['externalSource'] is not None:
            raise ValidationError('Missing external mass provenance')
        if n['maxIncomingKgPerDay'] is not None:
            _mass(n['maxIncomingKgPerDay']); _source(n['capacitySource'])
        elif n['capacitySource'] is not None:
            raise ValidationError('Capacity source without capacity')
        if n['id'] in nodes or n['kind'] not in ('source', 'facility', 'sink') or type(n['outputs']) is not list or len(n['outputs']) > 32:
            raise ValidationError('Duplicate/invalid node')
        if n['kind'] == 'sink':
            if n['outputs'] or n['externalKgPerDay'] != 0 or n['externalStreamId'] is not None or n['externalSource'] is not None or n['maxIncomingKgPerDay'] is not None:
                raise ValidationError('Invalid node boundary')
        elif not n['outputs'] or n['kind'] == 'source' and n['maxIncomingKgPerDay'] is not None:
            raise ValidationError('Invalid node boundary')
        nodes[n['id']] = n
        for p in n['outputs']:
            _exact(p, ('id', 'kgPerDay'), 'port'); _id(p['id']); _mass(p['kgPerDay'])
            k = _key(n['id'], p['id'])
            if k in ports:
                raise ValidationError('Duplicate output port')
            ports[k] = p['kgPerDay']
    incoming = {n: [] for n in nodes}
    outgoing = {n: [] for n in nodes}
    alloc, seen = {}, set()
    for r in data['routes']:
        _exact(r, ('fromNode', 'fromPort', 'toNode', 'kgPerDay'), 'route')
        _id(r['fromNode']); _id(r['fromPort']); _id(r['toNode']); _mass(r['kgPerDay'])
        p, target = _key(r['fromNode'], r['fromPort']), r['toNode']
        k = p + '/' + target
        if p not in ports or target not in nodes or nodes[target]['kind'] == 'source' or r['fromNode'] == target or k in seen:
            raise ValidationError('Unknown, duplicate or invalid route')
        seen.add(k); incoming[target].append(r); outgoing[r['fromNode']].append(r)
        alloc.setdefault(p, []).append(r)
    for p, kg in ports.items():
        if p not in alloc:
            raise ValidationError('Unrouted output: ' + p)
        _close(kg, _sum(r['kgPerDay'] for r in sorted(alloc[p], key=lambda r: r['toNode'])), p)
    ordered = sorted(nodes)
    degree = {n: len(incoming[n]) for n in ordered}
    for n in ordered:
        if nodes[n]['kind'] != 'source' and degree[n] == 0:
            raise ValidationError('Missing upstream route: ' + n)
    order, remaining = [], set(ordered)
    while remaining:
        nxt = next((n for n in ordered if n in remaining and degree[n] == 0), None)
        if nxt is None:
            raise ValidationError('Cycle or recirculation unsupported in V1')
        order.append(nxt); remaining.remove(nxt)
        for r in outgoing[nxt]:
            degree[r['toNode']] -= 1
    rows = []
    for i in ordered:
        n = nodes[i]
        received = _sum(r['kgPerDay'] for r in sorted(incoming[i], key=lambda r: _key(r['fromNode'], r['fromPort'])))
        output = _sum(p['kgPerDay'] for p in sorted(n['outputs'], key=lambda p: p['id']))
        cap = n['maxIncomingKgPerDay']
        if cap is not None and received > cap + 1e-10 * max(1, received, cap):
            raise ValidationError('Incoming capacity exceeded: ' + i)
        terminal = received if n['kind'] == 'sink' else 0.0
        external = n['externalKgPerDay']
        _close(received + external, output + terminal, i)
        rows.append(dict(id=i, kind=n['kind'], receivedKgPerDay=received, externalKgPerDay=external, outputKgPerDay=output, terminalKgPerDay=terminal, residualKgPerDay=received+external-output-terminal))
    external, terminal = _sum(n['externalKgPerDay'] for n in rows), _sum(n['terminalKgPerDay'] for n in rows)
    _close(external, terminal, 'network')
    return dict(schemaVersion=FACILITY_NETWORK_VERSION, scope='DECLARED_DAILY_GROSS_MASS_SCREENING', order=order, nodes=rows, externalKgPerDay=external, terminalKgPerDay=terminal, residualKgPerDay=external-terminal)


def make_thermal_facility_network(record_text: str, destinations: dict) -> dict:
    """Recompute a detached thermal record; route processed feed, bypass and products explicitly."""
    record = replay_thermal_record(record_text)['record']
    result, inp = record['result'], record['input']
    t, products = result['throughput'], sorted(result['products'])
    _exact(destinations, ('bypass', *products), 'terminal destinations')
    for value in destinations.values():
        _id(value)
        if value in ('feed', 'thermal'):
            raise ValidationError('Reserved thermal node ID')
    def port(i, kg):
        return dict(id=i, kgPerDay=kg)
    def node(i, kind, external, external_id, external_source, cap, cap_source, outputs, source):
        return dict(id=i, kind=kind, externalKgPerDay=external, externalStreamId=external_id, externalSource=external_source, maxIncomingKgPerDay=cap, capacitySource=cap_source, outputs=outputs, source=source)
    def route(n, p, to, kg):
        return dict(fromNode=n, fromPort=p, toNode=to, kgPerDay=kg)
    feed_source = inp['feed']['source']
    addition_source = inp['agent']['source'] if record['operation'] == 'gasification' else None
    terminal_source = dict(kind='ASSUMPTION', citation='Explicit terminal selected by caller; destination suitability is not verified.')
    nodes = [node('feed', 'source', t['requestedWetKgPerDay'], 'thermal-feed', feed_source, None, None, [port('processed', t['processedWetKgPerDay']), port('bypass', t['bypassWetKgPerDay'])], feed_source), node('thermal', 'facility', t['agentKgPerDay'], 'thermal-agent' if addition_source is not None else None, addition_source, t['capacityWetKgPerDay'], inp['operation']['source'], [port(p, result['products'][p]['massKgPerDay']) for p in products], inp['yieldSource'])]
    routes = [route('feed', 'processed', 'thermal', t['processedWetKgPerDay']), route('feed', 'bypass', destinations['bypass'], t['bypassWetKgPerDay']), *(route('thermal', p, destinations[p], result['products'][p]['massKgPerDay']) for p in products)]
    for terminal in sorted(set(destinations.values())):
        nodes.append(node(terminal, 'sink', 0, None, None, None, None, [], terminal_source))
    network = dict(schemaVersion=FACILITY_NETWORK_VERSION, nodes=nodes, routes=routes)
    return dict(operation=record['operation'], modelFingerprint=record['modelFingerprint'], network=network, ledger=validate_facility_network(network), authenticity='NOT_ESTABLISHED')
