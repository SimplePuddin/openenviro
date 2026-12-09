#!/usr/bin/env python3
"""Read only bounded UTF-8 JSON on stdin; write a calculated or replayed record."""
import json
import sys
from openenviro.wte_record import WTE_JSON_LIMIT,parse_wte_json,make_wte_record,replay_wte_record
from openenviro.errors import ValidationError

def main():
    try:
        if len(sys.argv)!=2 or sys.argv[1] not in ('calculate','replay'): raise ValueError('Usage: wte_cli.py calculate|replay < input.json')
        data=sys.stdin.buffer.read(WTE_JSON_LIMIT+1)
        if len(data)>WTE_JSON_LIMIT: raise ValueError('JSON byte limit')
        value=parse_wte_json(data.decode('utf-8','strict'))
        result=(make_wte_record if sys.argv[1]=='calculate' else replay_wte_record)(value)
        print(json.dumps(result,ensure_ascii=True,allow_nan=False,separators=(',',':')))
        return 0
    except (ValueError,ValidationError,OverflowError,RecursionError) as e:
        print(json.dumps({'status':'INVALID','message':str(e)[:1000]},ensure_ascii=True),file=sys.stderr)
        return 2
if __name__=='__main__': raise SystemExit(main())
