"""Numeric guard at the study boundary. No changes to the public SDK."""
from pathlib import Path
from hashlib import sha256
import json
import math
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(ROOT / 'packages/python/src'), str(ROOT / 'tools/decision'),
                str(ROOT / 'tools/municipal'), str(HERE.parent)]


def need(test, label):
    if not test:
        raise ValueError(label)


def fields(obj, keys):
    need(type(obj) is dict and set(obj) == set(keys.split()), 'Expected exactly ' + keys)


def num(value, lo=0, hi=1e12, name='quantity'):
    need(type(value) in (float, int) and lo <= value <= hi and
         (not value or abs(value) >= 1e-12), 'Missing, non-finite, out of range or underflow: '+name)
    return value


def integer(value, lo, hi):
    need(type(value) is int and lo <= value <= hi, 'integer bounds')
    return value


def near(a, b, name, atol=1e-7, rtol=2e-9):
    need(math.isfinite(a) and math.isfinite(b) and math.isclose(a,b,rel_tol=rtol,abs_tol=atol),
         f'{name} mismatch {a} vs {b}')


def encode(obj):
    return json.dumps(obj, sort_keys=True, ensure_ascii=False, allow_nan=False,
                      separators=(',', ':')).encode()


def sha(obj):
    return sha256(encode(obj)).hexdigest()


def parse(raw, limit=1_048_576):
    need(isinstance(raw,bytes) and len(raw)<=limit,'size')
    def pairs(rows):
        m={}
        for k,v in rows:
            need(k not in m and k not in ('constructor','__proto__','prototype'),'unsafe key')
            m[k]=v
        return m
    def decimal(s):
        n=float(s)
        need(math.isfinite(n) and (n or not any(c in '123456789' for c in s.lower().split('e')[0])),
             'numeric overflow or underflow')
        return n
    def whole(s):
        n=int(s)
        need(abs(n)<=9007199254740991,'unsafe integer')
        return n
    try:
        result=json.loads(raw.decode('utf-8'),object_pairs_hook=pairs,parse_constant=decimal,
                          parse_int=whole,parse_float=decimal)
        stack=[(result,0)]
        count=0
        while stack:
            x,n=stack.pop()
            count+=1
            need(count<=500000 and n<=36,'document complexity')
            if isinstance(x,(dict,list)):
                stack.extend((v,n+1) for v in (x.values() if isinstance(x,dict) else x))
            if isinstance(x,str):
                need(len(x.encode())<=65536,'text too long')
        return result
    except RecursionError as exc:
        raise ValueError('document depth') from exc


def read(path):
    with Path(path).open('rb') as f:
        return parse(f.read(1048577))


def node(module, value):
    need(module in ('compare.mjs','material.mjs','city.mjs'),'unregistered tool')
    binary=type(value) is bytes
    need(not binary or module=='city.mjs','binary archive tool')
    op=subprocess.run(['node','--import','./tools/connect/deny_net.mjs',str(HERE/module)]+(['archive'] if binary else []),
                      input=value if binary else encode(value),cwd=ROOT,capture_output=True,timeout=90)
    if op.returncode:
        raise ValueError('Node contract refused: '+op.stderr.decode('utf8','replace')[:700])
    return parse(op.stdout,24*1024*1024)


def level_payment_factor(rate, years):
    """PV of one real unit paid at each year-end, stable for small r."""
    integer(years,1,100)
    num(rate,0,1,'rate')
    return years if rate==0 else -math.expm1(-years*math.log1p(rate))/rate


def response(k, mode, divisions=10):
    """Annual first cohort factor. Left grid is for diagnostics only."""
    integer(divisions,1,10000)
    num(k,0,5,'decay in 1/year')
    need(mode in ('left','right','integral'),'age convention')
    if k==0:
        return 0.
    if mode=='integral':
        return -math.expm1(-k)
    step=k/divisions
    return step * -math.expm1(-k) / (-math.expm1(-step) if mode=='left' else math.expm1(step))
