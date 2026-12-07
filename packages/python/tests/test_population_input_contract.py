import unittest
from openenviro.population import project_population
from openenviro.errors import ValidationError

class PopulationInputContract(unittest.TestCase):
    def test_fractional_historical_observation(self):
        with self.assertRaises(ValidationError):project_population(2000,1000.5,2010,1100,2030)
    def test_fractional_base_observation(self):
        with self.assertRaises(ValidationError):project_population(2000,1000,2010,1100.5,2030)
    def test_calendar_range(self):
        for args in [(0,1000,2010,1100,2030),(2000,1000,2010,1100,10000),(2000.5,1000,2010,1100,2030)]:
            with self.subTest(args=args),self.assertRaises(ValidationError):project_population(*args)
    def test_integral_floats_accepted(self):
        self.assertEqual(project_population(2000,1000.0,2010,2000.0,2020).arithmetic,3000)
    def test_outputs_remain_unrounded(self):
        self.assertAlmostEqual(project_population(2000,1000,2003,1001,2004).arithmetic,1001+1/3)
    def test_unsafe_count(self):
        for args in [(2000,2**53,2010,1000,2030),(2000,1000,2010,2**53,2030)]:
            with self.subTest(args=args),self.assertRaises(ValidationError):project_population(*args)
    def test_non_numeric_observation(self):
        for value in [True,'1000',None,float('nan'),float('inf')]:
            with self.subTest(value=value),self.assertRaises(ValidationError):project_population(2000,value,2010,1100,2030)
    def test_decline_boundary(self):
        self.assertEqual(project_population(2010,600000,2020,500000,2070).arithmetic,0)
        with self.assertRaises(ValidationError):project_population(2010,600000,2020,500000,2071)
