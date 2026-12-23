"""Independent LandGEM 3.02 printed-series check, without executing spreadsheet code."""
import argparse
from decimal import Decimal as D, localcontext
from hashlib import sha256
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
FIXTURE = "c7ba2996ccd57f64882a82f52d1d8c4fd9119ad2f19485c37e90e18aa7dbe6a8"
CUMULATIVE = "69fa52048bc133c2645175dca5d01268e0b498e1d7919da896b29b3d24b08e04"


def require(test, msg):
    if not test:
        raise ValueError(msg)


def read_locked(path, expected):
    raw = path.read_bytes().replace(b'\r\n', b'\n')
    require(sha256(raw).hexdigest() == expected, 'Input identity differs')
    return json.loads(raw)


def comparison(published, nominal, exposure_minus, exposure_plus, cumulative_bound):
    # Assume four significant digits. No nonzero value lies at a decimal power boundary.
    step = D(10) ** (published.adjusted() - 3)
    require(published % step == 0 and published / step != 1000, 'Review printed resolution')
    halfstep = step / 2
    low, high = published - halfstep, published + halfstep
    delta = nominal - published
    outside = nominal + exposure_plus < low or nominal - exposure_minus > high
    inside = nominal - exposure_minus > low and nominal + exposure_plus < high
    return dict(value=float(nominal), residual=float(delta), halfPrintStep=float(halfstep),
                nominalInside=abs(delta) < halfstep,
                individualBounds='OUTSIDE' if outside else 'INSIDE' if inside else 'CROSSES',
                lo=float(nominal - exposure_minus), hi=float(nominal + exposure_plus),
                cumulativeHalfSpan=float(cumulative_bound),
                cumulativeInside=abs(delta) + cumulative_bound < halfstep,
                cumulativeOutside=abs(delta) - cumulative_bound > halfstep)


def evaluate(x, in_place, compare=None):
    q = x['inputs']
    masses = q['masses']
    published = x['methane']
    start, end = q['start'], q['end']
    n = len(masses)
    require((start, end, n, len(in_place), len(published)) == (1980, 2023, 44, 44, 44), 'Horizon')
    require((q['k'], q['l0']) == (.05, 170), 'Parameters')
    require(published[0] == 0, 'Opening row')
    require(all(in_place[i] == sum(masses[:i]) for i in range(n)), 'Inventory column')
    if compare:
        production = compare(dict(q, masses=masses[:]))
        require(production['externalAcceptance'] == 'NOT_ASSERTED', 'Acceptance scope')
        require(production['workbookExecution'] == 'NOT_PERFORMED', 'Workbook scope')
        rows = production['years']
        require(len(rows) == n and rows[0]['legacy'] == rows[0]['worksheet'] == 0, 'Start')
        require([r['year'] for r in rows] == list(range(start, end+1)), 'Years')
        require([r['accepted'] for r in rows] == masses, 'Mass inputs')
    k, l0 = D('0.050'), D(170)
    a, tenth = (-k).exp(), (-k / 10).exp()
    factor = k * l0 * (1 - a) / (10 * (1 - tenth))
    weighted = plus = minus = D(0)
    years = []
    for i in range(1, n):
        weighted = weighted * a + D(masses[i - 1])
        # A printed zero is constrained to [0, 0.5] Mg.
        plus = plus * a + D('0.5')
        minus = minus * a + (D('0.5') if masses[i-1] else D(0))
        # Independently, assume every true cumulative mass is within half a Mg.
        # Rewriting mass[j] as inventory[j+1] - inventory[j] telescopes the errors.
        cum = D('0.5') * (2 - a ** (i-1))
        row = {'year': start+i, 'published': published[i]}
        for name, weight in [('worksheet', factor), ('legacy', factor*tenth)]:
            value = weighted * weight
            if compare:
                require(abs(D(str(rows[i][name])) - value) < D('0.000001'), 'Engine mismatch')
            row[name] = comparison(D(published[i]), value, minus*weight, plus*weight, cum*weight)
        years.append(row)
    matched = sum(y['worksheet']['nominalInside'] for y in years)
    ambiguous = [y['year'] for y in years if y['worksheet']['individualBounds']=='CROSSES']
    require(matched == 43 and ambiguous == [2010, 2014, 2022], 'Worksheet result')
    require(sum(y['worksheet']['individualBounds']=='INSIDE' for y in years)==40, 'Mass uncertainty')
    require(all(y['legacy']['individualBounds']=='OUTSIDE' and y['legacy']['cumulativeOutside'] for y in years), 'Legacy result')
    require(all(y['worksheet']['cumulativeInside'] for y in years), 'Conditional cumulative bound')
    return dict(scope='PUBLISHED_MODEL_OUTPUT_COMPARISON', workbookExecuted=False,
                externalAcceptance='NOT_ASSERTED', websiteData='MARYLAND_2021_TABLES_2_1_AND_2_2',
                sha256LF=FIXTURE, inventorySha256LF=CUMULATIVE,
                studioChecked=bool(compare), openingYearMatchesBoth=True, nonzeroYears=len(years),
                worksheetNominalMatches=matched, legacyNominalMatches=0,
                worksheetGuaranteedIfIndividualMassRounded=40,
                ambiguousIfIndividualMassRounded=ambiguous,
                worksheetGuaranteedIfCumulativeMassRounded=43,
                legacyOutsideIfIndividualMassRounded=43,
                maxCumulativeHalfSpan=max(y['worksheet']['cumulativeHalfSpan'] for y in years),
                minPrintMargin=min(y['worksheet']['halfPrintStep']-abs(y['worksheet']['residual']) for y in years),
                years=years)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--studio', type=Path, help='tools/science/studio directory')
    parser.add_argument('--fixtures', type=Path, default=HERE)
    args = parser.parse_args()
    x = read_locked(args.fixtures/'alpha_ridge_302.json', FIXTURE)
    stock = read_locked(args.fixtures/'alpha_ridge_in_place.json', CUMULATIVE)
    compare = None
    if args.studio:
        sys.path.insert(0, str(args.studio.resolve(strict=True)))
        from methane_comparison import compare
    with localcontext() as ctx:
        ctx.prec = 80
        report = evaluate(x, stock, compare)
    with args.out.open('x', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, allow_nan=False, indent=2)
        f.write('\n')
    print(json.dumps({k:v for k,v in report.items() if k != 'years'}))


if __name__ == '__main__':
    main()
