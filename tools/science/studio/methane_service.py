"""Read-only comparison. No saved project or historical result is modified."""
from hashlib import sha256

from bounds import fields, need, parse
from methane_comparison import compare, example


def analyze(data):
    mode = data.get('mode')
    if mode == 'example':
        fields(data, 'mode')
        return example()
    if mode == 'published':
        from methane_published import annual_reference
        fields(data, 'mode')
        return annual_reference()
    if mode == 'custom':
        fields(data, 'mode inputs')
        return compare(data['inputs'])
    fields(data, 'mode record')
    need(mode == 'trace' and isinstance(data['record'], str), 'Methane export required')
    raw = data['record'].encode('utf-8')
    doc = parse(raw, 65536)
    need(type(doc) is dict and doc.get('schema') == 'oe-methane/1', 'Unrecognized methane record')
    from methane_trace_audit import audit, inputs
    q = inputs(doc)
    start = q['intake'][0][0]
    end = max(start + 1, q['year'], q['intake'][-1][0])
    # Limit the schedule before invoking the existing two-engine trace replay.
    result = compare(dict(start=start, end=end, masses=[mass for _, mass in q['intake']],
                          k=q['k'], l0=q['l0'], source='oe-methane/1'))
    replay = audit({'download': doc}, replay=True)
    need(replay['status'] == 'PASS', 'Trace replay refused')
    result['trace'] = dict(snapshotYear=q['year'], sha256=sha256(raw).hexdigest(),
                           origin=doc['source'], assumptions=doc['assumptions'],
                           potential=doc['potential'], numericReplay='PASS',
                           authenticity='NOT_ASSERTED')
    return result
