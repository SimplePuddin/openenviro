"""Export a self-contained buyer exercise. Only the three fixed teaching contracts enter this desk."""
from base64 import b64encode
from functools import lru_cache
from hashlib import sha256
from pathlib import Path

from bounds import encode, fields, need
from city_desk import CityDesk

HERE = Path(__file__).resolve().parent
CONTRACTS = ((100, 2200, 20, 2031, 2050), (400, 2200, 15, 2031, 2050),
             (350, 3000, 31, 2033, 2042))
LEG = 'opening sold closing overflow returned occupied remaining designMargin net'.split()
COST = 'lostRevenue extraHaul extraDisposal change'.split()


def half(value):
    need(value is None or type(value) in (int, float), 'Unrecognized field')
    return int(value) if value is not None and int(value) == value else value


def lessons():
    # No reference, ticket, name, path or value from a running desk crosses this boundary.
    desk = CityDesk()

    def apply(query):
        staged = desk.request(query, None)
        return desk.commit(dict(op='commit', ticket=staged['ticket'], confirm=True))['view']

    v = apply(dict(op='plant-example'))
    data = []
    for i, (store, limit, price, start, end) in enumerate(CONTRACTS):
        if i:
            plant = v['plant']
            buyer = dict(plant['buyer'], capacity=str(limit), price=str(price),
                         start=str(start), end=str(end))
            v = apply(dict(op='plant', id=v['doc']['id'], revision=v['doc']['revision'],
                           next=dict(plant, storage=str(store), buyer=buyer)))
        a = desk.request(dict(op='buyer-impact', id=v['doc']['id'], revision=v['doc']['revision']), None)
        need(a['schema'] == 'buyer-impact/1' and a['synthetic'] and a['hasBuyer'] and
             a['priceYear'] == 2031 and a['receiver'] == 'Organics 02' and
             a['buyer'] == 'Grower 03' and (a['storage'], a['capacity'], a['price']) ==
             (store, limit, price), 'Unexpected teaching example')
        rows = []
        for y in a['years']:
            row = dict(year=y['year'], **{k: half(y[k]) for k in COST})
            for side in ('before', 'after'):
                leg = y[side]
                need((leg['feed'], leg['product'], leg['screen']) == (4500, 2362.5, 262.5), 'Plant basis')
                row[side] = {k: half(leg[k]) for k in LEG}
            rows.append(row)
        need([r['year'] for r in rows] == list(range(2031, 2051)), 'Incomplete calendar')
        data.append(dict(store=store, limit=limit, price=price, start=start, end=end, rows=rows))
    return data


def page(language, data):
    need(language in ('en', 'tr', 'de'), 'Language')
    def asset(name):
        return (HERE / name).read_text(encoding='utf-8')
    def stamp(text):
        return b64encode(sha256(text.encode()).digest()).decode()
    raw = encode(data)
    need(len(raw) <= 60000 and b'<' not in raw, 'Exercise size')
    style = asset('workshop.css')
    script = ("'use strict';\nconst series=" + raw.decode() + ";\nconst edition='" + sha256(raw).hexdigest() +
              "';\n" + asset('workshop.js'))
    need('</script' not in script.lower() and '</style' not in style.lower(), 'Unexpected asset')
    policy = (f"default-src 'none'; style-src 'sha256-{stamp(style)}'; script-src 'sha256-{stamp(script)}'; "
              "base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'")
    text = f"""<!doctype html>
<html lang="{language}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OpenEnviro · Organics 02</title><style>{style}</style></head>
<body><div id="sheet"></div><div id="notice" role="status" aria-live="polite"></div>
<noscript>JavaScript required · JavaScript gerekli · JavaScript erforderlich</noscript>
<script>{script}</script></body></html>
"""
    need(len(text.encode()) < 300000, 'Exercise budget')
    return text


@lru_cache(maxsize=1)
def course():
    return lessons()


def download(q):
    fields(q, 'op language')
    need(q['op'] == 'workshop' and q['language'] in ('en', 'tr', 'de'), 'Exercise request')
    return dict(html=page(q['language'], course()))
