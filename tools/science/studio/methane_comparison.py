"""Opt-in comparison of annual generation, independent of saved city results.

The legacy column calls the existing Python SDK. The other column evaluates
the ten age offsets observed in LandGEM 3.03 METHANE and 3.1 A5-METHANE.
See docs/models/landgem-evidence.md for the pinned XML review. This is not
the v3.1 Emission Inventory model or a recalculation of a 3.02 workbook.
"""
from math import exp, fsum
from pathlib import Path
import sys

STUDY = str(Path(__file__).resolve().parents[1] / 'study')
if STUDY not in sys.path:
    sys.path.insert(0, STUDY)
from bounds import fields, integer, need, num
from openenviro.landfill_gas import LandfillGasWasteYear, project_landfill_gas

SOURCE = 'EPA-600/R-05/047, Example 2 p. 14'
REFERENCE = 'OPEN_REFERENCE_DISCREPANCY'


def _scope():
    return dict(
        reference=REFERENCE, projectWritten=False, externalAcceptance='NOT_ASSERTED',
        workbookExecution='NOT_PERFORMED', quantity='GENERATED_METHANE',
        units=dict(accepted='wet Mg', k='1/yr', l0='m3 CH4/Mg', annual='m3 CH4/yr'),
        methods=dict(legacy='FOD-R10/1', worksheet='FOD-L10/1',
                     delta='worksheet-minus-legacy'),
        worksheetBasis=['LandGEM 3.03 METHANE', 'LandGEM 3.1 NSPS A5-METHANE'],
    )


def _worksheet(masses, elapsed, k, l0):
    """Annual contribution of each earlier intake, 10 equal shares per cohort."""
    def cohort(index, mass):
        age = elapsed - index - 1
        return fsum(k * l0 * mass * exp(-k * (age + j / 10)) for j in range(10)) / 10

    return fsum(cohort(i, mass) for i, mass in enumerate(masses[:elapsed]))


def compare(q):
    """Read a consecutive schedule. Intake is zero after the last supplied year."""
    fields(q, 'start end masses k l0 source')
    start = integer(q['start'], 1, 9998)
    end = integer(q['end'], start + 1, min(start + 140, 9999))
    masses = q['masses']
    need(type(masses) is list and 1 <= len(masses) <= min(80, end - start + 1),
         'Expected one to 80 consecutive annual masses within the projection')
    source = q['source']
    need(type(source) is str and 1 <= len(source) <= 180 and source.isprintable()
         and source == source.strip(), 'Source required')
    k = num(q['k'], 0, 1, 'decay rate')
    l0 = num(q['l0'], 0, 1000, 'methane potential')
    waste = [LandfillGasWasteYear(start + i, num(m, 0, 1e9, 'annual mass'))
             for i, m in enumerate(masses)]
    history = project_landfill_gas(waste, k, l0, end_year=end)
    years = []
    for elapsed, row in enumerate(history['rows']):
        legacy = row['methane_volume']
        left = _worksheet(masses, elapsed, k, l0)
        years.append(dict(year=row['year'], accepted=row['accepted_mass'], legacy=legacy,
                          worksheet=left, delta=left - legacy))
    return dict(schema='oe-methane-comparison/1', inputs=dict(q, masses=list(masses)),
                years=years, lastIntakeYear=waste[-1].year, zeroAfterLastInput=True,
                **_scope())


def _printed(case, row, published, rounding):
    """Signed percentages use the printed number, before any display rounding."""
    result = dict(id=case, published=published, rounding=rounding, delta=row['delta'])
    for name in ('legacy', 'worksheet'):
        value = row[name]
        result[name] = value
        result[name + 'Percent'] = 100 * (value - published) / published
        result[name + 'Match'] = abs(value - published) <= rounding
    return result


def example():
    """The published example splits the 81 intake years into two runs."""
    params = dict(end=2021, k=.05, l0=170, source=SOURCE)
    first = compare(dict(start=1940, masses=[100000] * 61 + [200000] * 19, **params))
    second = compare(dict(start=2020, masses=[200000], **params))
    # Add by production year. Run 2 accepts 2020 waste before its first 2021 contribution.
    later = {y['year']: y for y in second['years']}
    years = []
    for row in first['years']:
        year = row['year']
        other = later.get(year, {})
        legacy = row['legacy'] + other.get('legacy', 0)
        left = row['worksheet'] + other.get('worksheet', 0)
        years.append(dict(year=year, accepted=row['accepted'] + other.get('accepted', 0),
                          legacy=legacy, worksheet=left, delta=left - legacy))
    rows = [_printed('run1', first['years'][-1], 25860000, 5000),
            _printed('run2', second['years'][-1], 1662000, 500),
            _printed('combined', years[-1], 27520000, 5000)]
    return dict(schema='oe-methane-example/1', year=params['end'], k=params['k'],
                l0=params['l0'], source=SOURCE, assumptions='INFERRED_CAA_DEFAULTS_AND_ANNUAL_VOLUME',
                rows=rows, runs=[first, second], years=years, **_scope())
