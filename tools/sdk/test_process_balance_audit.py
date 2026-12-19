"""Exercise both source implementations and make common boundary mistakes fail."""
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "science" / "process_balance_audit.py"
SPEC = importlib.util.spec_from_file_location("process_balance_audit", SCRIPT)
audit = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(audit)


class ProcessBalances(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.outputs = audit.run_engines(audit.fixtures())

    def test_synthetic_hand_balances(self):
        rows = audit.assess(self.outputs)
        self.assertEqual(len(rows), 69)
        self.assertEqual(len({r["field"] for r in rows}), len(rows))
        for engine in ("python", "typescript"):
            errors = audit.residuals(self.outputs[engine])
            self.assertEqual(len(errors), 22)
            self.assertLessEqual(max(map(abs, errors.values())), 1e-10)
            for row in rows:
                self.assertAlmostEqual(row[engine], row["expected"], delta=max(1e-10, abs(row["expected"])*1e-13))

    def test_identical_engine_error_still_rejected(self):
        # Two engines can agree on the wrong per-tonne basis or energy boundary.
        for path, value in (("buswell.methanePotential", 123.277),
                            ("ad.gas.methaneNm3PerDay", 493.108),
                            ("ad.energy.chpFuelKwhPerDay", 986.216),
                            ("landfill.adjustedManagement.volumes.flareFeedMethane", 20000),
                            ("landfill.energy.netElectricityMWh", 87.6)):
            outputs = copy.deepcopy(self.outputs)
            for output in outputs.values():
                *parents, name = path.split(".")
                for key in parents:
                    output = output[key]
                output[name] = value
            with self.subTest(path=path), self.assertRaisesRegex(ValueError, path):
                audit.assess(outputs)

    def test_invalid_and_missing_engine_value(self):
        for bad in (None, True, float("nan"), float("inf"), "61.6385"):
            outputs = copy.deepcopy(self.outputs)
            outputs["typescript"]["buswell"]["methanePotential"] = bad
            with self.subTest(bad=bad), self.assertRaisesRegex(ValueError, "typescript buswell.methanePotential"):
                audit.assess(outputs)
        del outputs["typescript"]["buswell"]["methanePotential"]
        with self.assertRaises(KeyError):
            audit.assess(outputs)

    def test_digestate_cannot_hide_a_water_solids_swap(self):
        output = copy.deepcopy(self.outputs["python"])
        cake = output["ad"]["digestate"]["cake"]
        cake["freeWaterKgPerDay"] += 1
        cake["structuralSolidsKgPerDay"] -= 1
        with self.assertRaisesRegex(ValueError, "ad_split_"):
            audit.residuals(output)

    def test_unassigned_gas_is_not_zero_emission_evidence(self):
        output = copy.deepcopy(self.outputs["typescript"])
        output["ad"]["warnings"].remove("CAPTURED_OTHER_METHANE_FATE_UNASSIGNED")
        with self.assertRaisesRegex(ValueError, "unassigned"):
            audit.residuals(output)

    def test_cli_provenance_and_exclusive_output(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "process balance.json"
            cmd = [sys.executable, "-B", str(SCRIPT), "--out", str(path)]
            subprocess.run(cmd, check=True, capture_output=True, timeout=60)
            raw = path.read_bytes()
            report = json.loads(raw)
            self.assertEqual(report["status"], "PASS")
            self.assertEqual(report["scope"], "SYNTHETIC_SOURCE_BALANCES")
            self.assertEqual(report["externalValidation"], "NOT_PERFORMED")
            self.assertEqual(report["inputs"], audit.fixtures())
            self.assertEqual(report["checks"], audit.assess(self.outputs))
            self.assertNotEqual(subprocess.run(cmd, capture_output=True, timeout=60).returncode, 0)
            self.assertEqual(path.read_bytes(), raw)


if __name__ == "__main__":
    unittest.main()
