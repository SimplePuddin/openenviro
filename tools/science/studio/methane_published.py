"""Reproduce the annual series identified by Maryland as LandGEM 3.02."""
from decimal import localcontext
from pathlib import Path
from alpha_ridge_audit import FIXTURE, CUMULATIVE, evaluate, read_locked
from methane_comparison import compare

HERE = Path(__file__).resolve().parent


def annual_reference():
    data = read_locked(HERE / 'alpha_ridge_302.json', FIXTURE)
    stocks = read_locked(HERE / 'alpha_ridge_in_place.json', CUMULATIVE)
    result = compare(data['inputs'])
    # Check the displayed annual numbers, including the opening zero, against
    # the independent recurrence before presenting any matches.
    with localcontext() as ctx:
        ctx.prec = 80
        audit = evaluate(data, stocks, lambda _: result)
    result['schema'] = 'oe-methane-published/1'
    result['citation'] = data['reference']
    result['years'][0].update(published=0, rounding=None)
    for row, test in zip(result['years'][1:], audit['years'], strict=True):
        row.update(published=test['published'], rounding=test['worksheet']['halfPrintStep'],
                   worksheetInside=test['worksheet']['nominalInside'],
                   legacyInside=test['legacy']['nominalInside'],
                   individualMassBounds=test['worksheet']['individualBounds'])
    result['benchmark'] = dict(first=1981, last=2023, count=audit['nonzeroYears'],
        legacyMatches=audit['legacyNominalMatches'], worksheetMatches=audit['worksheetNominalMatches'],
        individualMassRobust=audit['worksheetGuaranteedIfIndividualMassRounded'],
        uncertainRows=audit['ambiguousIfIndividualMassRounded'], significantDigitsAssumed=4,
        massHalfWidthMg=0.5, openingYearExcluded=True, printedMassBasis=True, sourceSha256LF=FIXTURE)
    return result
