"""One JS journal, with independent annual totals from the original Python SDK."""
import json
import math
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'packages/python/src'))
from openenviro.checked_waste import project_checked_landfill_schedule


def run(path, facts=None):
    args = ['node', str(Path(__file__).with_name('cli.mjs')), str(path)]
    if facts is not None:
        args.append(str(facts))
    result = json.loads(subprocess.check_output(args, timeout=40))
    if result['schema'] != 'oe-run/1':
        raise ValueError('Unknown contract')
    params = result['document']['parameters']
    inputs = {re.sub('[A-Z]', lambda x: '_' + x.group().lower(), k): p['value']
              for k, p in params.items() if k != 'designYear'}
    rows = project_checked_landfill_schedule(**inputs).rows
    selected = rows[params['designYear']['value'] - inputs['start_year']]
    for k, number in [('dailyGenerated', selected.daily_generated),
                      ('annualLandfill', selected.annual_landfill),
                      ('lifetimeLandfill', math.fsum(r.annual_landfill for r in rows))]:
        if not math.isclose(number, result['summary'][k], rel_tol=1e-11, abs_tol=0):
            raise ArithmeticError(k)
    return result


if __name__ == '__main__':
    print(json.dumps(run(*sys.argv[1:]), ensure_ascii=True, allow_nan=False))
