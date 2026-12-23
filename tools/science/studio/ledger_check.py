"""Recompute one issued JSON ledger against a separately supplied live comparison."""
from base64 import b64decode
from hashlib import sha256
import re

from bounds import encode, fields, need, parse
from reservation_brief import calculate_record

LIMIT = 1_048_576


def check_ledger(desk, q):
    fields(q, 'op inputs term record printed confirm')
    need(q['op'] == 'outlet-check' and q['confirm'] is True, 'confirmation')
    fields(q['inputs'], 'id revision basis recovery settings focus outlet freight ranges review offer')
    fields(q['term'], 'start end annual upfront date source')
    printed, data = q['printed'], q['record']
    need(type(printed) is str and (not printed or re.fullmatch('[0-9a-f]{64}', printed)), 'digest')
    need(type(data) is str and 0 < len(data) <= 4*((LIMIT+2)//3), 'size')
    raw = b64decode(data, validate=True)
    need(0 < len(raw) <= LIMIT, 'size')
    stamp = sha256(raw).hexdigest()
    scope = dict(schema='oe-outlet-check/1', sha256=stamp, projectWritten=False,
                 externalAcceptance='NOT_ASSERTED')

    def mismatch(reason, year=None):
        # Do not echo any untrusted data, including the year in a disputed row.
        return dict(scope, status='MISMATCH', reason=reason, year=year)

    doc = parse(raw, LIMIT)
    need(type(doc) is dict and doc.get('schema') == 'oe-outlet-brief/1'
         and doc.get('lang') in ('tr', 'de', 'en'), 'ledger')
    if (encode(doc.get('inputs')) != encode(q['inputs']) or
            encode(doc.get('term')) != encode(q['term'])):
        return mismatch('context')

    # Only the proposed choice and report language come from the file. The host
    # rebuilds eligibility, tied dates, prices and physical flows on the approved city.
    try:
        expected = calculate_record(desk, q['inputs'], q['term'], doc.get('choice'), doc['lang'])
    except ValueError as exc:
        if str(exc) == 'plan':
            return mismatch('choice')
        raise
    difference = first_difference(doc, raw, expected)
    if difference:
        return mismatch(*difference)
    if printed and printed != stamp:
        return mismatch('printed')
    rows = expected['years']
    return dict(scope, status='MATCH', printed=bool(printed), choice=expected['choice'],
                firstYear=expected['firstYear'], endYear=expected['endYear'],
                years=len(rows), covered=sum(y['covered'] for y in rows),
                cost=expected['selected']['cost'], winners=len(expected['winners']))


def first_difference(doc, raw, expected):
    if set(doc) != set(expected):
        return ('format',)
    rows = doc['years']
    if type(rows) is not list or len(rows) != len(expected['years']):
        return ('length',)
    for key in ('choice', 'begin', 'end', 'firstYear', 'endYear'):
        if encode(doc[key]) != encode(expected[key]):
            return ('choice',)
    for row, actual in zip(rows, expected['years'], strict=True):
        if encode(row) != encode(actual):
            return ('year', actual['year'])
    if encode(doc['selected']) != encode(expected['selected']):
        return ('plan',)
    # The original bytes matter. A reserialized float can parse to the very
    # same value, and a duplicate key must never be lost in a browser round trip.
    canonical = encode(expected)
    if raw != canonical:
        return ('format' if encode(doc) == canonical else 'summary',)
    return None
