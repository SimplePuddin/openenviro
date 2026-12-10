"""Read bounded UTF-8 JSON from stdin, emit JSON; no file writes."""
import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'packages/python/src'))
from openenviro.thermal_record import THERMAL_JSON_LIMIT, make_thermal_record, replay_thermal_record, parse_thermal_json


def main():
    try:
        args=sys.argv[1:]; raw=sys.stdin.buffer.read(THERMAL_JSON_LIMIT+1)
        if len(raw)>THERMAL_JSON_LIMIT:raise ValueError('Input exceeds byte limit')
        text=raw.decode('utf-8')
        if args==['replay']:value=replay_thermal_record(text)
        elif len(args)==2 and args[0]=='make':value=make_thermal_record(args[1],parse_thermal_json(text))
        else:raise ValueError('Usage: thermal_cli.py make pyrolysis|gasification OR replay')
        print(json.dumps(value,ensure_ascii=True,allow_nan=False,separators=(',',':')))
        return 0
    except (ValueError,TypeError,UnicodeError) as error:
        print(str(error),file=sys.stderr);return 2


if __name__=='__main__':raise SystemExit(main())
