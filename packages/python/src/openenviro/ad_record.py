"""Versioned standalone AD replay, not an extension of the .openenviro archive."""
from __future__ import annotations
import json
import math
from .anaerobic_digestion import calculate_anaerobic_digestion, _object
from .ad_mrf_link import calculate_ad_from_mrf
from .ad_identity import AD_SOURCE_FINGERPRINT
from .errors import ValidationError

AD_RECORD_VERSION='openenviro-ad-record-v1'
AD_JSON_LIMIT=524288


def parse_ad_json(text: str):
    if type(text) is not str:
        raise ValidationError('JSON text required')
    try:
        if len(text.encode('utf-8'))>AD_JSON_LIMIT:raise ValidationError('AD JSON exceeds byte limit')
    except UnicodeError as e:
        raise ValidationError('Invalid UTF-8 text') from e
    def pairs(values):
        out={}
        for key,value in values:
            if key in out:raise ValidationError('Duplicate JSON key')
            out[key]=value
        return out
    def reject(value):raise ValidationError('Nonfinite JSON number '+value)
    try:
        data=json.loads(text,object_pairs_hook=pairs,parse_constant=reject,parse_int=float,parse_float=float)
    except (ValueError,RecursionError) as e:raise ValidationError('Malformed or excessive JSON') from e
    count=0
    def visit(x,depth):
        nonlocal count
        count+=1
        if depth>40 or count>100000:raise ValidationError('AD JSON nesting or node limit')
        if type(x) is float and not math.isfinite(x):raise ValidationError('Nonfinite JSON number')
        if type(x) is dict:
            for v in x.values():visit(v,depth+1)
        if type(x) is list:
            for v in x:visit(v,depth+1)
    visit(data,0)
    return data


def compare_ad_values(actual,expected):
    count=0
    def visit(a,b,path,depth):
        nonlocal count
        count+=1
        if depth>40 or count>100000:raise ValidationError('Replay comparison limit')
        if type(a) in (float,int):
            if type(b) not in (float,int) or not math.isfinite(b) or not math.isfinite(a) or abs(a-b)>1e-7+1e-10*max(abs(a),abs(b)):
                raise ValidationError('Replay numerical mismatch: '+path)
        elif type(a) is dict:
            if type(b) is not dict or set(a)!=set(b):raise ValidationError('Replay fields mismatch: '+path)
            for k in a:visit(a[k],b[k],path+'/'+k,depth+1)
        elif type(a) is list:
            if type(b) is not list or len(a)!=len(b):raise ValidationError('Replay array mismatch: '+path)
            for i,(x,y) in enumerate(zip(a,b)):visit(x,y,path+'/'+str(i),depth+1)
        elif type(a) is not type(b) or a!=b:raise ValidationError('Replay value mismatch: '+path)
    visit(actual,expected,'',0)
    return count


def make_ad_record(operation,input):
    if operation not in ('calculate','mrf-link'):raise ValidationError('Unsupported AD operation')
    result=(calculate_anaerobic_digestion if operation=='calculate' else calculate_ad_from_mrf)(input)
    return parse_ad_json(json.dumps({'schemaVersion':AD_RECORD_VERSION,'modelFingerprint':AD_SOURCE_FINGERPRINT,'operation':operation,'input':input,'result':result},ensure_ascii=False,allow_nan=False,separators=(',',':')))


def replay_ad_record(value):
    _object(value,('schemaVersion','modelFingerprint','operation','input','result'),'AD record')
    if value['schemaVersion']!=AD_RECORD_VERSION or value['modelFingerprint']!=AD_SOURCE_FINGERPRINT:raise ValidationError('Unsupported AD record version or source identity')
    record=make_ad_record(value['operation'],value['input']); count=compare_ad_values(record['result'],value['result'])
    return {'status':'REPLAY_VERIFIED','record':record,'comparedFields':count,'authenticity':'NOT_ESTABLISHED'}
