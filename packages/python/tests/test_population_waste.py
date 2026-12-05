"""M14.02 population and waste numerical, boundary and mass-balance tests."""

import math
import sys
import unittest
from dataclasses import FrozenInstanceError, replace

from openenviro import (
    AnnualWasteInput, ValidationError, allocate_waste, calculate_landfill_schedule,
    calculate_landfill_year, daily_waste, project_landfill_schedule, project_population,
)

REFERENCE = dict(base_year=2025, base_population=1123693,
                 annual_population_growth=0.016471447950239335,
                 start_year=2031, end_year=2060, base_waste_rate=1.1,
                 recycling_fraction=0.3, compost_fraction_of_residual=0.5)
YEAR = AnnualWasteInput(2031, 1_000_000, 1, 0.3, 0.5)


class PopulationTests(unittest.TestCase):
    def test_sakarya_reference_projection(self):
        r = project_population(2008, 851292, 2025, 1123693, 2060)
        self.assertAlmostEqual(r.arithmetic, 1684518.588235294, places=7)
        self.assertAlmostEqual(r.geometric, 1990115.2307210339, places=7)
        self.assertAlmostEqual(r.arithmetic_growth, 16023.588235294117)
        self.assertAlmostEqual(r.geometric_growth, 0.016464700949489375, places=14)

    def test_known_growth(self):
        r = project_population(2000, 100, 2010, 200, 2020)
        self.assertEqual(r.arithmetic, 300)
        self.assertAlmostEqual(r.geometric, 400)
        self.assertEqual(r.arithmetic_growth, 10)
        self.assertAlmostEqual(r.geometric_growth, 2**0.1 - 1)

    def test_target_equals_base_year(self):
        r = project_population(2000, 100, 2010, 200, 2010)
        self.assertEqual((r.arithmetic, r.geometric), (200, 200))

    def test_constant_population(self):
        r = project_population(2000, 100, 2010, 100, 2050)
        self.assertEqual((r.arithmetic, r.geometric, r.arithmetic_growth, r.geometric_growth), (100, 100, 0, 0))

    def test_declining_population(self):
        r = project_population(2000, 200, 2010, 150, 2020)
        self.assertEqual(r.arithmetic, 100)
        self.assertAlmostEqual(r.geometric, 112.5)
        self.assertLess(r.geometric_growth, 0)

    def test_zero_arithmetic_forecast_is_allowed(self):
        r = project_population(2000, 200, 2010, 100, 2020)
        self.assertEqual(r.arithmetic, 0)
        self.assertAlmostEqual(r.geometric, 50)

    def test_invalid_historical_year_range(self):
        for y in (2025, 2026):
            with self.subTest(y=y), self.assertRaises(ValidationError):
                project_population(y, 100, 2025, 200, 2060)

    def test_target_before_base_rejected(self):
        with self.assertRaises(ValidationError):
            project_population(2008, 100, 2025, 200, 2024)

    def test_invalid_calendar_years(self):
        for y in (0, 2025.5, 10000, True, math.inf):
            with self.subTest(y=y), self.assertRaises(ValidationError):
                project_population(y, 100, 2025, 200, 2060)

    def test_invalid_population(self):
        for p in (-1, 0, math.nan, math.inf, True, '100'):
            with self.subTest(p=p), self.assertRaises(ValidationError):
                project_population(2000, p, 2010, 100, 2020)
            with self.subTest(p=p), self.assertRaises(ValidationError):
                project_population(2000, 100, 2010, p, 2020)

    def test_negative_arithmetic_forecast_rejected(self):
        with self.assertRaises(ValidationError):
            project_population(2000, 200, 2010, 100, 2021)

    def test_numeric_overflow_rejected(self):
        with self.assertRaises(ValidationError):
            project_population(2000, 1, 2001, 1e308, 2060)

    def test_results_are_immutable(self):
        r = project_population(2000, 100, 2010, 200, 2020)
        with self.assertRaises(FrozenInstanceError):
            r.arithmetic = 5


class DailyWasteTests(unittest.TestCase):
    def test_reference_daily_waste(self):
        self.assertAlmostEqual(daily_waste(1990578, 1.1), 2189.6358, places=8)

    def test_one_million_people(self):
        self.assertEqual(daily_waste(1_000_000, 1), 1000)

    def test_zero_inputs(self):
        self.assertEqual(daily_waste(0, 1.1), 0)
        self.assertEqual(daily_waste(123, 0), 0)

    def test_fractional_population_and_rate(self):
        self.assertAlmostEqual(daily_waste(12.5, 0.8), 0.01)

    def test_invalid_population_or_rate(self):
        for v in (-1, math.nan, math.inf, True, '1.1', None):
            with self.subTest(v=v), self.assertRaises(ValidationError):
                daily_waste(v, 1)
            with self.subTest(v=v), self.assertRaises(ValidationError):
                daily_waste(1000, v)

    def test_overflow_rejected(self):
        with self.assertRaises(ValidationError):
            daily_waste(1e308, 2)

    def test_known_allocation(self):
        a = allocate_waste(1000, 0.3, 0.5)
        self.assertEqual((a.recycled, a.residual, a.compost, a.landfill, a.mass_balance_error), (300, 700, 350, 350, 0))

    def test_reference_allocation(self):
        a = allocate_waste(daily_waste(1990578, 1.1), 0.3, 0.5)
        self.assertAlmostEqual(a.recycled, 656.89074)
        self.assertAlmostEqual(a.compost, 766.37253)
        self.assertAlmostEqual(a.landfill, 766.37253)

    def test_zero_mass(self):
        a = allocate_waste(0, 0.3, 0.5)
        self.assertEqual((a.recycled, a.residual, a.compost, a.landfill), (0, 0, 0, 0))

    def test_complete_recycling(self):
        a = allocate_waste(1000, 1, 0.5)
        self.assertEqual((a.recycled, a.compost, a.landfill), (1000, 0, 0))

    def test_composting_boundaries(self):
        self.assertEqual(allocate_waste(1000, 0.3, 0).landfill, 700)
        self.assertEqual(allocate_waste(1000, 0.3, 1).landfill, 0)

    def test_invalid_fractions(self):
        for f in (-0.1, 1.1, 30, math.nan, math.inf, True):
            with self.subTest(f=f), self.assertRaises(ValidationError):
                allocate_waste(100, f, 0.5)
            with self.subTest(f=f), self.assertRaises(ValidationError):
                allocate_waste(100, 0.3, f)

    def test_invalid_mass(self):
        for m in (-1, math.nan, math.inf, True, '100'):
            with self.subTest(m=m), self.assertRaises(ValidationError):
                allocate_waste(m, 0.3, 0.5)

    def test_mass_balance_grid(self):
        for m in (0, 0.001, 1000, 2189.6358, 1e12):
            for r in (0, 0.1, 0.3, 0.8, 1):
                for c in (0, 0.1, 0.5, 0.7, 1):
                    a = allocate_waste(m, r, c)
                    self.assertTrue(math.isclose(a.recycled + a.compost + a.landfill, m, rel_tol=1e-14, abs_tol=1e-12))
                    self.assertGreaterEqual(min(a.recycled, a.compost, a.landfill), 0)


class AnnualWasteTests(unittest.TestCase):
    def test_sakarya_lifetime_mass(self):
        s = project_landfill_schedule(**REFERENCE)
        self.assertEqual((s.design_years, s.total_days), (30, 10950))
        self.assertAlmostEqual(s.rows[0].daily_landfill, 477.17700771124566)
        self.assertAlmostEqual(s.rows[-1].daily_landfill, 766.3723861496301)
        self.assertAlmostEqual(s.total_landfill_mass, 6688167.573973494, places=6)
        self.assertAlmostEqual(s.peak_daily_landfill, s.rows[-1].daily_landfill)

    def test_sakarya_cumulative_milestones(self):
        s = project_landfill_schedule(**REFERENCE)
        self.assertAlmostEqual(s.rows[9].cumulative_landfill, 1876630.4031969763, places=6)
        self.assertAlmostEqual(s.rows[19].cumulative_landfill, 4086316.5291621196, places=6)
        self.assertEqual(s.rows[-1].cumulative_landfill, s.total_landfill_mass)

    def test_known_annual_allocation(self):
        r = calculate_landfill_year(YEAR)
        self.assertEqual((r.daily_generated, r.daily_recycled, r.daily_compost_feed, r.daily_landfill, r.annual_landfill), (1000, 300, 350, 350, 127750))
        self.assertAlmostEqual(r.effective_landfill_fraction, 0.35)

    def test_rejects_not_double_counted(self):
        r = calculate_landfill_year(replace(YEAR, compost_reject_fraction=0.1))
        self.assertEqual((r.daily_compost_reject, r.daily_compost_retained, r.daily_direct_landfill, r.daily_landfill, r.annual_mass_balance_error), (35, 315, 350, 385, 0))

    def test_all_compost_rejected(self):
        r = calculate_landfill_year(replace(YEAR, compost_reject_fraction=1))
        self.assertEqual((r.daily_compost_retained, r.daily_landfill), (0, 700))

    def test_all_recycled(self):
        r = calculate_landfill_year(replace(YEAR, recycling_fraction=1))
        self.assertEqual((r.daily_compost_feed, r.daily_landfill), (0, 0))

    def test_full_compost_diversion(self):
        r = calculate_landfill_year(replace(YEAR, compost_fraction_of_residual=1))
        self.assertEqual((r.daily_compost_feed, r.daily_landfill), (700, 0))

    def test_no_diversion(self):
        r = calculate_landfill_year(replace(YEAR, recycling_fraction=0, compost_fraction_of_residual=0))
        self.assertEqual(r.daily_landfill, 1000)

    def test_zero_load_fraction_is_undefined(self):
        for patch in (dict(population=0), dict(waste_rate=0)):
            r = calculate_landfill_year(replace(YEAR, **patch))
            self.assertEqual(r.annual_landfill, 0)
            self.assertIsNone(r.effective_landfill_fraction)

    def test_explicit_day_counts(self):
        self.assertEqual(calculate_landfill_year(replace(YEAR, days_in_year=366)).annual_landfill, 128100)
        self.assertEqual(calculate_landfill_year(replace(YEAR, days_in_year=300)).annual_landfill, 105000)
        self.assertEqual(calculate_landfill_year(replace(YEAR, days_in_year=1)).annual_landfill, 350)

    def test_varying_yearly_diversion(self):
        s = calculate_landfill_schedule([YEAR, replace(YEAR, year=2032, recycling_fraction=0.5)])
        self.assertEqual((s.rows[1].daily_landfill, s.total_landfill_mass, s.average_daily_landfill, s.peak_daily_landfill), (250, 219000, 300, 350))

    def test_average_is_weighted_by_days(self):
        s = calculate_landfill_schedule([replace(YEAR, days_in_year=1), replace(YEAR, year=2032, recycling_fraction=0.5, days_in_year=365)])
        self.assertEqual(s.total_days, 366)
        self.assertAlmostEqual(s.average_daily_landfill, (350 + 250*365)/366)

    def test_mass_conserved_in_variable_schedule(self):
        s = calculate_landfill_schedule([AnnualWasteInput(2031+i, 1e6+i*15000, 1+i*0.01, i/40, 0.8-i/50, i/100) for i in range(30)])
        for row in s.rows:
            self.assertAlmostEqual(row.annual_mass_balance_error, 0, places=6)
        self.assertAlmostEqual(s.mass_balance_error, 0, places=6)
        self.assertAlmostEqual(s.totals.landfill, s.totals.direct_landfill+s.totals.compost_reject, places=6)

    def test_inclusive_base_year(self):
        s = project_landfill_schedule(**(REFERENCE | dict(start_year=2025, end_year=2025)))
        self.assertEqual((s.design_years, s.rows[0].population, s.rows[0].waste_rate), (1, 1123693, 1.1))

    def test_independent_population_and_waste_rate_growth(self):
        s = project_landfill_schedule(**(REFERENCE | dict(base_year=2031, start_year=2031, end_year=2032, base_population=1000, base_waste_rate=1, annual_population_growth=-0.1, annual_waste_rate_growth=0.2)))
        self.assertAlmostEqual(s.rows[1].population, 900)
        self.assertAlmostEqual(s.rows[1].waste_rate, 1.2)
        self.assertAlmostEqual(s.rows[1].daily_generated, 1.08)

    def test_minus_one_growth(self):
        s = project_landfill_schedule(**(REFERENCE | dict(annual_population_growth=-1, start_year=2025, end_year=2026)))
        self.assertEqual(s.rows[0].population, 1123693)
        self.assertEqual(s.rows[1].population, 0)
        self.assertEqual(s.rows[1].daily_landfill, 0)

    def test_zero_base_with_huge_growth(self):
        s = project_landfill_schedule(**(REFERENCE | dict(base_population=0, annual_population_growth=sys.float_info.max)))
        self.assertEqual(s.total_landfill_mass, 0)
        self.assertTrue(all(row.population == 0 for row in s.rows))

    def test_invalid_schedules(self):
        for rows in ([], [YEAR, YEAR], [YEAR, replace(YEAR, year=2033)], [YEAR, replace(YEAR, year=2030)], None, 'not a schedule'):
            with self.subTest(rows=rows), self.assertRaises(ValidationError):
                calculate_landfill_schedule(rows)

    def test_invalid_annual_inputs(self):
        for patch in (dict(population=-1), dict(waste_rate=math.nan), dict(population=math.inf), dict(recycling_fraction=1.1), dict(compost_fraction_of_residual=-0.01), dict(compost_reject_fraction=math.inf), dict(days_in_year=367), dict(days_in_year=0), dict(days_in_year=1.5), dict(year=2031.5)):
            with self.subTest(patch=patch), self.assertRaises(ValidationError):
                calculate_landfill_year(replace(YEAR, **patch))
        with self.assertRaises(ValidationError):
            calculate_landfill_year(None)

    def test_invalid_projection_inputs(self):
        for patch in (dict(start_year=2024), dict(end_year=2030), dict(end_year=10000), dict(annual_population_growth=-1.01), dict(annual_waste_rate_growth=math.nan), dict(base_population=-1), dict(annual_population_growth=sys.float_info.max), dict(days_in_year=0), dict(compost_reject_fraction=1.2)):
            with self.subTest(patch=patch), self.assertRaises(ValidationError):
                project_landfill_schedule(**(REFERENCE | patch))

    def test_annual_overflow(self):
        with self.assertRaises(ValidationError):
            calculate_landfill_year(replace(YEAR, population=sys.float_info.max, waste_rate=1000))

    def test_cumulative_overflow(self):
        huge = replace(YEAR, population=sys.float_info.max/2, waste_rate=1000, days_in_year=1)
        with self.assertRaises(ValidationError):
            calculate_landfill_schedule([replace(huge, year=2031+i) for i in range(3)])

    def test_population_uses_full_precision(self):
        s = project_landfill_schedule(**REFERENCE)
        self.assertAlmostEqual(s.rows[-1].population, 1990577.6263626758, places=6)
        self.assertNotEqual(s.rows[-1].population, round(s.rows[-1].population))

    def test_circular_economy_reference(self):
        s = project_landfill_schedule(**(REFERENCE | dict(recycling_fraction=0.6, compost_fraction_of_residual=0.7)))
        self.assertAlmostEqual(s.total_landfill_mass, 2293086.025362341, places=6)
        self.assertAlmostEqual(s.rows[-1].effective_landfill_fraction, 0.12)


if __name__ == '__main__':
    unittest.main()
