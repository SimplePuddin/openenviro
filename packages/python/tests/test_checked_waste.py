"""Independent expected cases for the opt-in v2 numerical contract."""
import math
import sys
import unittest
from openenviro.waste import daily_waste
from openenviro.annual_waste import project_landfill_schedule
from openenviro.checked_waste import (
    CHECKED_WASTE_VERSION, WasteNumericRangeError, checked_daily_waste,
    project_checked_landfill_schedule,
)
from openenviro.errors import ValidationError

MIN = math.ulp(0.0)
ALMOST_ONE = math.nextafter(1.0, 0.0)
BASE = dict(base_year=2020, start_year=2020, end_year=2020,
            base_population=500000, annual_population_growth=0,
            base_waste_rate=1.2, recycling_fraction=.2,
            compost_fraction_of_residual=.5, compost_reject_fraction=.25,
            days_in_year=365)


class CheckedWasteTests(unittest.TestCase):
    def project(self, **changes):
        return project_checked_landfill_schedule(**(BASE | changes))

    def test_version_and_ordinary_daily(self):
        self.assertEqual(CHECKED_WASTE_VERSION, 2)
        self.assertEqual(checked_daily_waste(500000, 1.2), 600)
        for p in (0, 1, 123.45, 500000, 1e12):
            for w in (0, .001, 1.2345678901234567, 2):
                self.assertEqual(checked_daily_waste(p, w), daily_waste(p, w))

    def test_direct_overflow(self):
        for p, w in ((1e308, 1e308), (sys.float_info.max, 2)):
            with self.assertRaises(WasteNumericRangeError):
                checked_daily_waste(p, w)

    def test_direct_zero_and_underflow(self):
        self.assertEqual(daily_waste(MIN, 1), 0)
        with self.assertRaises(WasteNumericRangeError):
            checked_daily_waste(MIN, 1)
        self.assertEqual(checked_daily_waste(0, sys.float_info.max), 0)
        self.assertEqual(checked_daily_waste(sys.float_info.max, -0.0), 0)
        self.assertEqual(checked_daily_waste(1000, MIN), MIN)

    def test_direct_domain(self):
        for v in (-1, float('nan'), float('inf'), '1', True, None):
            with self.assertRaises(ValidationError):
                checked_daily_waste(v, 1)
            with self.assertRaises(ValidationError):
                checked_daily_waste(1, v)

    def test_independent_mass_ledger(self):
        result = self.project()
        self.assertEqual(result, project_landfill_schedule(**BASE))
        r = result.rows[0]
        self.assertEqual((r.daily_generated, r.daily_recycled, r.daily_compost_feed,
                          r.daily_compost_reject, r.daily_compost_retained, r.daily_landfill,
                          r.annual_landfill, r.annual_mass_balance_error),
                         (600, 120, 240, 60, 180, 300, 109500, 0))
        self.assertEqual(r.annual_recycled+r.annual_compost_retained+r.annual_landfill, r.annual_generated)

    def test_zero_base_and_minus_one(self):
        for edit in (dict(base_population=0, annual_population_growth=sys.float_info.max),
                     dict(base_waste_rate=0, annual_waste_rate_growth=sys.float_info.max),
                     dict(annual_population_growth=-1), dict(annual_waste_rate_growth=-1)):
            inputs = BASE | edit | dict(end_year=2022)
            result = project_checked_landfill_schedule(**inputs)
            self.assertEqual(result, project_landfill_schedule(**inputs))
            self.assertEqual(result.rows[2].daily_generated, 0)
        self.assertEqual(self.project(annual_population_growth=-1, annual_waste_rate_growth=-1).rows[0].daily_generated, 600)
        for edit in (dict(recycling_fraction=1), dict(compost_fraction_of_residual=0),
                     dict(compost_fraction_of_residual=1, compost_reject_fraction=0),
                     dict(compost_fraction_of_residual=1, compost_reject_fraction=1)):
            self.assertEqual(self.project(**edit), project_landfill_schedule(**(BASE | edit)))

    def test_positive_losses(self):
        cases = (
            (dict(base_population=MIN, base_waste_rate=1000, annual_population_growth=-.5, start_year=2021, end_year=2021), '2021.population'),
            (dict(base_waste_rate=MIN, annual_waste_rate_growth=-.5, start_year=2021, end_year=2021), '2021.waste_rate'),
            (dict(base_waste_rate=MIN), '2020.daily_generated'),
            (dict(base_population=1, base_waste_rate=1, recycling_fraction=MIN), '2020.daily_recycled'),
            (dict(base_population=1, base_waste_rate=1, recycling_fraction=0, compost_fraction_of_residual=MIN), '2020.daily_compost_feed'),
            (dict(base_population=1, base_waste_rate=1, recycling_fraction=0, compost_fraction_of_residual=1, compost_reject_fraction=MIN), '2020.daily_compost_reject'),
            (dict(base_population=1, base_waste_rate=MIN*1000, recycling_fraction=ALMOST_ONE), '2020.daily_residual'),
            (dict(base_population=1, base_waste_rate=MIN*1000, recycling_fraction=0, compost_fraction_of_residual=ALMOST_ONE, compost_reject_fraction=0), '2020.daily_direct_landfill'),
            (dict(base_population=1, base_waste_rate=MIN*1000, recycling_fraction=0, compost_fraction_of_residual=1, compost_reject_fraction=ALMOST_ONE), '2020.daily_compost_retained'),
            (dict(base_population=1e307, base_waste_rate=1000, recycling_fraction=ALMOST_ONE, compost_fraction_of_residual=1, compost_reject_fraction=MIN, days_in_year=1), '2020.effective_landfill_fraction'),
        )
        for edits, field in cases:
            with self.subTest(field=field):
                r = project_landfill_schedule(**(BASE | edits)).rows[0]
                self.assertEqual(getattr(r, field.split('.')[1]), 0)
                with self.assertRaises(WasteNumericRangeError) as error:
                    self.project(**edits)
                self.assertEqual(error.exception.field, field)

    def test_annual_finite_and_input_limits(self):
        for edits in (dict(base_population=sys.float_info.max, base_waste_rate=1000),
                      dict(end_year=2019), dict(recycling_fraction=1.1), dict(days_in_year=0)):
            with self.assertRaises(ValidationError):
                self.project(**edits)
