"""M14.01 unit and installed-package smoke tests (stdlib unittest)."""

import importlib.metadata
import importlib.resources
import math
import subprocess
import sys
import unittest

import openenviro
from openenviro import OpenEnviroError, ValidationError
from openenviro._validation import (
    MAX_SAFE_INTEGER, finite_number, fraction, nonnegative, positive,
    represented_days, safe_integer, year,
)


class PackageTests(unittest.TestCase):
    def test_version_matches_distribution(self):
        self.assertTrue(openenviro.__version__)
        self.assertEqual(importlib.metadata.version("openenviro"), openenviro.__version__)

    def test_public_exception_hierarchy(self):
        self.assertTrue(issubclass(ValidationError, OpenEnviroError))
        self.assertTrue(issubclass(ValidationError, ValueError))

    def test_public_exports(self):
        self.assertTrue({"__version__", "OpenEnviroError", "ValidationError"}.issubset(openenviro.__all__))

    def test_typed_package_marker(self):
        self.assertTrue(importlib.resources.files(openenviro).joinpath("py.typed").is_file())

    def test_no_runtime_dependencies(self):
        self.assertFalse(importlib.metadata.requires("openenviro"))

    def test_cli_version(self):
        result = subprocess.run([sys.executable, "-m", "openenviro", "--version"],
                                capture_output=True, text=True, check=True)
        self.assertEqual(result.stdout.strip(), f"OpenEnviro SDK {openenviro.__version__}")

    def test_cli_help(self):
        result = subprocess.run([sys.executable, "-m", "openenviro", "--help"],
                                capture_output=True, text=True, check=True)
        self.assertIn("--version", result.stdout)
        self.assertIn("OpenEnviro Python SDK", result.stdout)

    def test_cli_unknown_argument(self):
        result = subprocess.run([sys.executable, "-m", "openenviro", "--unknown"],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 2)


class ValidationTests(unittest.TestCase):
    def test_finite_numbers(self):
        self.assertEqual(finite_number(4, "Mass"), 4.0)
        self.assertEqual(finite_number(-2.5, "Growth"), -2.5)

    def test_negative_zero_normalized(self):
        self.assertEqual(math.copysign(1, finite_number(-0.0, "Value")), 1.0)

    def test_nonfinite_values_rejected(self):
        for value in (math.nan, math.inf, -math.inf):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                finite_number(value, "Input")

    def test_nonnumeric_values_rejected(self):
        for value in (True, False, "1.0", None, [], {}, 1+2j):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                finite_number(value, "Input")

    def test_huge_integer_rejected_on_conversion_overflow(self):
        with self.assertRaises(ValidationError):
            finite_number(10**400, "Mass")

    def test_error_mentions_field(self):
        with self.assertRaisesRegex(ValidationError, "Waste rate"):
            nonnegative(-1, "Waste rate")

    def test_nonnegative_boundaries(self):
        self.assertEqual(nonnegative(0, "Mass"), 0)
        self.assertEqual(nonnegative(0.01, "Mass"), 0.01)
        with self.assertRaises(ValidationError):
            nonnegative(-0.01, "Mass")

    def test_positive_boundaries(self):
        self.assertEqual(positive(0.01, "Density"), 0.01)
        for value in (0, -1):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                positive(value, "Density")

    def test_fraction_boundaries(self):
        for value in (0, 0.35, 1):
            with self.subTest(value=value):
                self.assertEqual(fraction(value, "Fraction"), value)
        for value in (-0.001, 1.001, 35):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                fraction(value, "Fraction")

    def test_safe_integer_bounds(self):
        for value in (-MAX_SAFE_INTEGER, 0, 4.0, MAX_SAFE_INTEGER):
            with self.subTest(value=value):
                self.assertEqual(safe_integer(value, "Count"), value)
                self.assertIsInstance(safe_integer(value, "Count"), int)
        for value in (MAX_SAFE_INTEGER + 1, -MAX_SAFE_INTEGER - 1, 1.5, True):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                safe_integer(value, "Count")

    def test_custom_integer_bounds(self):
        self.assertEqual(safe_integer(3, "Count", minimum=1, maximum=3), 3)
        for value in (0, 4):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                safe_integer(value, "Count", minimum=1, maximum=3)

    def test_invalid_bound_configuration(self):
        for minimum, maximum in ((3, 2), (False, 2), (0, MAX_SAFE_INTEGER + 1), (0, 1.5)):
            with self.subTest(minimum=minimum, maximum=maximum), self.assertRaises(ValueError):
                safe_integer(1, "Count", minimum=minimum, maximum=maximum)

    def test_calendar_year_boundaries(self):
        for value in (1, 2025, 9999):
            self.assertEqual(year(value), value)
        for value in (0, 10000, 2025.5):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                year(value)

    def test_represented_days_boundaries(self):
        for value in (1, 300, 365, 366):
            self.assertEqual(represented_days(value), value)
        for value in (0, 367, 365.5):
            with self.subTest(value=value), self.assertRaises(ValidationError):
                represented_days(value)


if __name__ == "__main__":
    unittest.main()
