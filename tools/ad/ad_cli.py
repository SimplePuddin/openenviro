#!/usr/bin/env python3
"""Standalone OpenEnviro AD CLI. Reads only bounded UTF-8 JSON on stdin."""
import argparse
import json
import sys
from openenviro.ad_record import AD_JSON_LIMIT, parse_ad_json, make_ad_record, replay_ad_record
from openenviro.errors import ValidationError


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command',choices=['calculate','mrf-link','replay'])
    args=parser.parse_args()
    try:
        data=sys.stdin.buffer.read(AD_JSON_LIMIT+1)
        if len(data)>AD_JSON_LIMIT:raise ValidationError('AD JSON exceeds byte limit')
        value=parse_ad_json(data.decode('utf-8',errors='strict'))
        output=replay_ad_record(value) if args.command=='replay' else make_ad_record(args.command,value)
        print(json.dumps(output,ensure_ascii=True,allow_nan=False,separators=(',',':')))
        return 0
    except (ValueError,ValidationError,OverflowError,RecursionError) as error:
        print(json.dumps({'status':'INVALID','message':str(error)[:1000]},ensure_ascii=True),file=sys.stderr)
        return 2

if __name__=='__main__':raise SystemExit(main())
