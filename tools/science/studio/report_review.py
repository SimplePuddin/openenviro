"""Recheck the displayed single-field proposal against both signed studies. Never edit the desk."""
from decimal import Decimal
import hmac
import secrets

from bounds import fields, need, encode
from municipal_service import build
from report_assistant import _checked, answer
from report_intent import parse_question


# The public report signature intentionally excludes project identity and
# language. Bind the complete request and both reports to this host lifetime.
# No question, proposal, history or key is written to disk.
_SESSION = secrets.token_bytes(32)


def _binding(query, original, proposed):
    return hmac.digest(_SESSION, encode([query, original, proposed]), 'sha256').hex()


def explain(desk, query):
    result = answer(desk, query)
    if 'preview' in result:
        result['binding'] = _binding(query, result['signature'], result['preview']['signature'])
    return result


def review(desk, data):
    fields(data, 'query signature proposed binding confirm')
    need(data['confirm'] is True, 'consent')
    q = data['query']
    token = data['binding']
    need(type(q) is dict and type(token) is str and token.isascii() and
         hmac.compare_digest(token, _binding(q, data['signature'], data['proposed'])), 'conflict')
    intent = parse_question(q.get('question'), q.get('lang'))
    need(intent.get('kind') in ('preview', 'capacityTrial'), 'proposal')
    query, original = _checked(desk, q)
    need(original['signature'] == data['signature'], 'conflict')
    # The question is parsed again. No client-supplied replacement values or
    # rankings enter the solver. The host returns a study, never an edit ticket.
    if intent['kind'] == 'preview':
        need(original['study']['winners']['regret'] is not None, 'conflict')
        key, value = 'stress', intent['stress']
    else:
        key, value = intent['field'], intent['value']
    need(Decimal(value) != Decimal(query['settings'][key]), 'proposal')
    settings = {**query['settings'], key:value}
    proposal = build(desk, dict(query, settings=settings))
    need(proposal['signature'] == data['proposed'] and proposal['study']['recovery'] == q['recovery'],
         'conflict')
    return proposal['study']
