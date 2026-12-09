"""Bounded detached WtE record. Reuse the accepted AD JSON/replay policy."""
import json
from .errors import ValidationError
from .ad_record import AD_JSON_LIMIT, parse_ad_json, compare_ad_values
from .waste_to_energy import calculate_waste_to_energy
from .wte_identity import WTE_SOURCE_FINGERPRINT
WTE_RECORD_VERSION='openenviro-wte-record-v1'
WTE_JSON_LIMIT=AD_JSON_LIMIT
parse_wte_json=parse_ad_json

def make_wte_record(value):
    result=calculate_waste_to_energy(value)
    return parse_wte_json(json.dumps(dict(schemaVersion=WTE_RECORD_VERSION,modelFingerprint=WTE_SOURCE_FINGERPRINT,input=value,result=result),ensure_ascii=True,allow_nan=False,separators=(',',':')))

def replay_wte_record(value):
    if type(value) is not dict or set(value)!= {'schemaVersion','modelFingerprint','input','result'} or value['schemaVersion']!=WTE_RECORD_VERSION or value['modelFingerprint']!=WTE_SOURCE_FINGERPRINT:
        raise ValidationError('Unsupported WtE record or source identity')
    record=make_wte_record(value['input']); count=compare_ad_values(record['result'],value['result'])
    return dict(status='REPLAY_VERIFIED',authenticity='NOT_ESTABLISHED',record=record,comparedFields=count)
