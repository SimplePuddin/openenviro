"""Published reference constants and observed EPA example discrepancy (not certification)."""
import math
import unittest
from openenviro.landfill_gas import LandfillGasWasteYear, project_landfill_gas
from openenviro.climate import BIOGENIC_METHANE_GWP


class AcademicReferenceTests(unittest.TestCase):
    def compare_case(self, start, end, published, rounding, baseline):
        waste = [LandfillGasWasteYear(y, 100000 if y <= 2000 else 200000) for y in range(start, end + 1)]
        result = project_landfill_gas(waste, .05, 170, end_year=2021, legacy_R10=True)
        current = result['rows'][-1]['methane_volume']
        self.assertAlmostEqual(current, baseline, delta=1e-5)
        self.assertGreater(abs(current - published), rounding, 'Re-evaluate external reference status')
        diagnostic = math.fsum(.05 * 170 * (row.annual_landfill / 10) * math.exp(-.05 * (2021 - row.year - 1 + j / 10)) for row in waste for j in range(10))
        self.assertLessEqual(abs(diagnostic - published), rounding)

    def test_epa_run1_observed_discrepancy(self):
        self.compare_case(1940, 2019, 25860000, 5000, 25727244.122950286)

    def test_epa_run2_observed_discrepancy(self):
        self.compare_case(2020, 2020, 1662000, 500, 1654057.5226392762)

    def test_epa_combined_observed_discrepancy(self):
        self.compare_case(1940, 2020, 27520000, 5000, 27381301.64558956)

    def test_corrected_non_fossil_gwp20(self):
        self.assertEqual(BIOGENIC_METHANE_GWP['ar6_corrected_2025']['years20'], 74.7)

    def test_corrected_non_fossil_gwp100(self):
        self.assertEqual(BIOGENIC_METHANE_GWP['ar6_corrected_2025']['years100'], 25.3)


if __name__ == '__main__':
    unittest.main()
