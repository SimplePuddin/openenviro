"""Versioned, input-only city histories shared by restoration and CSV verification."""
from hashlib import sha256

from bounds import encode, fields, need, parse

HISTORY = 20
HEADER, ROUTED, SORTED, DOWNSTREAM, COMPOST = (f'OE-CITY/{n}\n'.encode('ascii') for n in range(1, 6))


LINKED = b'OE-CITY/6\n'
DUAL = b'OE-CITY/7\n'


def header(states):
    if any(type(item.get('links')) is dict and item['links'].get('schema') == 'oe-facility-map/2'
           for item in states):
        return b'OE-CITY/9\n'
    if any(type(item.get('links')) is dict and item['links'].get('schema') == 'oe-facility-map/1'
           for item in states):
        return b'OE-CITY/8\n'
    if any(type(item.get('links')) is dict and item['links'].get('schema') == 'oe-shared-receiver/2'
           for item in states):
        return DUAL
    if any('links' in item for item in states):
        return LINKED
    # Undo and redo may still require a layer removed from the current revision.
    for layer, marker in (('plant', COMPOST), ('tail', DOWNSTREAM), ('flow', SORTED), ('routing', ROUTED)):
        if any(layer in item for item in states):
            return marker
    return HEADER


def read_history(raw):
    magic, checksum, body = raw.split(b'\n', 2)
    need(len(raw) <= 1048576 and checksum == sha256(body).hexdigest().encode('ascii'), 'checksum')
    data = parse(body)
    fields(data, 'current past future')
    need(encode(data) == body, 'encoding')
    for side in ('past', 'future'):
        need(type(data[side]) is list and len(data[side]) <= HISTORY, 'history')
    states = [data['current'], *data['past'], *data['future']]
    need(len(states) <= HISTORY+1 and all(type(s) is dict for s in states), 'history')
    need(magic+b'\n' == header(states), 'version')
    revisions = set()
    for item in states:
        shape = ('doc facility routing flow tail plant' if 'plant' in item else
                 'doc facility routing flow tail' if 'tail' in item else
                 'doc facility routing flow' if 'flow' in item else
                 'doc facility routing' if 'routing' in item else 'doc facility')
        fields(item, shape + (' links' if 'links' in item else ''))
        doc = item['doc']
        need(type(doc) is dict and type(doc.get('revision')) is int and
             doc['revision'] not in revisions and doc.get('id') == data['current']['doc'].get('id'),
             'history')
        revisions.add(doc['revision'])
    need(max(revisions) == data['current']['doc']['revision'], 'history')
    return data
