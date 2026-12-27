"""Offline Academy. Only PR43R teaching contracts may cross the city boundary."""
from pathlib import Path
from base64 import b64encode
from functools import lru_cache
from hashlib import sha256
from html import escape
from bounds import fields, need, encode
import workshop

HERE=Path(__file__).resolve().parent
PARTS=('academy_core.mjs','academy_task.mjs','academy_ui.mjs')
def source(name):
    return (HERE/name).read_text(encoding='utf-8')
@lru_cache(maxsize=1)
def academy_data():
    series=workshop.course()
    old=sha256(encode(series)).hexdigest()
    edition=sha256(('oe-academy/1:'+old+':'+source(PARTS[0])).encode()).hexdigest()
    return dict(series=series,prior=old,edition=edition)
def standalone(language,data):
    style=source('academy.css')
    payload=encode(data).decode()
    code=[]
    for name in PARTS:
        for line in source(name).splitlines():
            if not line.startswith('import '):code.append(line.removeprefix('export '))
    script="'use strict';\n"+'\n'.join(code)+"\nconst app=acApp("+payload+");app.render(document.getElementById('ac-root'),document.documentElement.lang);"
    need('</style' not in style.lower() and '</script' not in script.lower() and '<' not in payload,'Academy assets')
    stamp=lambda x:b64encode(sha256(x.encode()).digest()).decode()
    policy=("default-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; "
            f"style-src 'sha256-{stamp(style)}'; script-src 'sha256-{stamp(script)}'")
    file=f'''<!doctype html>
<html lang="{escape(language)}"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="{policy}">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>OpenEnviro · Academy</title><style>{style}</style></head>
<body class="ac-file"><main id="ac-root"></main><noscript>JavaScript gerekli · JavaScript required · JavaScript erforderlich</noscript><script>{script}</script></body></html>'''
    need(len(file.encode())<260000,'Academy size')
    return file
def request(q):
    fields(q,'op language')
    need(q['language'] in ('tr','en','de') and q['op'] in ('academy','academy-file'),'Academy request')
    data=academy_data()
    return data if q['op']=='academy' else dict(html=standalone(q['language'],data))
