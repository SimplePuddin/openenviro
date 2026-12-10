"""Bounded detached JSON replay, not a .openenviro project or authenticity proof."""
import json
from .errors import ValidationError
from .thermal_conversion import calculate_pyrolysis, calculate_gasification
from .thermal_identity import THERMAL_SOURCE_FINGERPRINT
from .ad_record import AD_JSON_LIMIT, parse_ad_json, compare_ad_values
THERMAL_RECORD_VERSION='openenviro-thermal-record-v1'
THERMAL_JSON_LIMIT=AD_JSON_LIMIT
parse_thermal_json=parse_ad_json


def make_thermal_record(operation, input):
    if operation not in ('pyrolysis','gasification'):raise ValidationError('Unsupported thermal operation')
    result=(calculate_pyrolysis if operation=='pyrolysis' else calculate_gasification)(input)
    return parse_thermal_json(json.dumps(dict(schemaVersion=THERMAL_RECORD_VERSION,modelFingerprint=THERMAL_SOURCE_FINGERPRINT,operation=operation,input=input,result=result),ensure_ascii=True,allow_nan=False,separators=(',',':')))


def replay_thermal_record(text):
    x=parse_thermal_json(text)
    if type(x) is not dict or set(x)!= {'schemaVersion','modelFingerprint','operation','input','result'} or x['schemaVersion']!=THERMAL_RECORD_VERSION or x['modelFingerprint']!=THERMAL_SOURCE_FINGERPRINT:raise ValidationError('Unsupported thermal record or source identity')
    record=make_thermal_record(x['operation'],x['input'])
    return dict(status='REPLAY_VERIFIED',authenticity='NOT_ESTABLISHED',record=record,comparedFields=compare_ad_values(record['result'],x['result']))
