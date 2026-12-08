"""Regression checks for source integrity and scientifically distinct scopes."""
from __future__ import annotations

import copy
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import warnings
import zipfile

import verify_defra_source as source

ROOT = Path(__file__).resolve().parents[2]


def document(tables: str) -> bytes:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<office:document-content '
        'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" '
        'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" '
        'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">'
        '<office:body><office:spreadsheet>' + tables +
        '</office:spreadsheet></office:body></office:document-content>'
    ).encode("utf-8")


def table(rows: str, name: str = "Example") -> str:
    return f'<table:table table:name="{name}">{rows}</table:table>'


def row(cells: str, attrs: str = "") -> str:
    return f"<table:table-row {attrs}>{cells}</table:table-row>"


def cell(text: str = "hello", attrs: str = "") -> str:
    return f'<table:table-cell office:value-type="string" {attrs}><text:p>{text}</text:p></table:table-cell>'


def archive(xml: bytes, *, duplicate: bool = False) -> bytes:
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr("mimetype", "application/vnd.oasis.opendocument.spreadsheet")
        z.writestr("content.xml", xml)
        if duplicate:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", UserWarning)
                z.writestr("content.xml", xml)
    return output.getvalue()


class PinnedSourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = (ROOT / source.WORKBOOK_PATH).read_bytes()
        cls.record = source.extract_pinned(cls.raw)

    def test_published_extract_is_exactly_reproducible(self):
        source.verify_extract_bytes(self.record, (ROOT / source.EXTRACT_PATH).read_bytes())

    def test_windows_crlf_checkout_preserves_the_canonical_record(self):
        canonical = source.canonical_bytes(self.record)
        source.verify_extract_bytes(self.record, canonical.replace(b"\n", b"\r\n"))
        with self.assertRaisesRegex(source.SourceVerificationError, "extract differs"):
            source.verify_extract_bytes(self.record, canonical + b"\n")

    def test_source_bytes_tampered_without_size_change(self):
        changed = bytearray(self.raw)
        changed[-20] ^= 1
        with self.assertRaisesRegex(source.SourceVerificationError, "SHA256"):
            source.extract_pinned(bytes(changed))

    def test_source_bytes_appended(self):
        with self.assertRaisesRegex(source.SourceVerificationError, "byte length"):
            source.extract_pinned(self.raw + b"\n")

    def test_changed_numeric_source_cell_rejected(self):
        changed = copy.deepcopy(self.record["sourceCells"])
        changed["Table_1!H3582"]["storedValue"] = "116099"
        changed["Table_1!H3582"]["display"] = "116,099"
        with self.assertRaisesRegex(source.SourceVerificationError, "numeric value"):
            source.record_from_cells(changed)

    def test_wrong_authority_and_year_rejected(self):
        for locator, value in (
            ("Table_1!E3582", "Another Council"),
            ("Table_2!A1305", "2023-24"),
            ("Table_2!D1305", "E06000043"),
        ):
            with self.subTest(locator=locator):
                changed = copy.deepcopy(self.record["sourceCells"])
                changed[locator]["display"] = value
                with self.assertRaisesRegex(source.SourceVerificationError, "identity"):
                    source.record_from_cells(changed)

    def test_wrong_scope_header_rejected(self):
        changed = copy.deepcopy(self.record["sourceCells"])
        changed["Table_1!H4"]["display"] = "Total local authority collected waste (tonnes)"
        with self.assertRaisesRegex(source.SourceVerificationError, "scope"):
            source.record_from_cells(changed)

    def test_missing_value_is_not_a_zero_observation(self):
        self.assertIsNone(self.record["nonHouseholdCollected"]["tonnes"]["estimatedRejects"])
        self.assertEqual(self.record["sourceCells"]["Table_1!T3582"]["storedValue"], "0")
        changed = copy.deepcopy(self.record["sourceCells"])
        changed["Table_1!T3582"]["display"] = "0"
        with self.assertRaisesRegex(source.SourceVerificationError, "numeric display"):
            source.record_from_cells(changed)

    def test_household_landfill_does_not_borrow_all_waste_landfill(self):
        self.assertIsNone(self.record["household"]["tonnes"]["landfilled"])
        self.assertEqual(self.record["allLocalAuthorityManaged"]["tonnes"]["landfilled"], 488)
        self.assertNotEqual(self.record["household"]["scope"],
                            self.record["allLocalAuthorityManaged"]["scope"])

    def test_published_discrepancies_and_intermediate_overlap_preserved(self):
        masses = self.record["allLocalAuthorityManaged"]["tonnes"]
        terminal = sum(masses[k] for k in ("landfilled", "incinerationWithEnergyRecovery",
                                         "incinerationWithoutEnergyRecovery",
                                         "recycledComposted", "other"))
        self.assertEqual(terminal, 122541)
        self.assertEqual(masses["total"], 122540)
        self.assertEqual(masses["intermediateInput"], 60941)
        self.assertEqual(self.record["checks"]["terminalCategoriesMinusPublishedTotalTonnes"], 1)
        self.assertEqual(self.record["checks"]["allCollectedCategoriesMinusPublishedTotalTonnes"], 1)
        self.assertEqual(self.record["checks"]["balancingAdjustmentTonnes"], 0)
        self.assertFalse(self.record["allLocalAuthorityManaged"]["intermediateIsAdditionalTerminalCategory"])
        self.assertNotEqual(terminal + masses["intermediateInput"], masses["total"])

    def test_altered_extract_or_scope_cannot_pass(self):
        for section, key, value in (
            ("household", "scope", "ALL_LA_COLLECTED_INCLUDING_NON_HOUSEHOLD"),
            ("allLocalAuthorityManaged", "intermediateIsAdditionalTerminalCategory", True),
        ):
            with self.subTest(section=section):
                changed = copy.deepcopy(self.record)
                changed[section][key] = value
                with self.assertRaisesRegex(source.SourceVerificationError, "extract differs"):
                    source.verify_extract_bytes(self.record, source.canonical_bytes(changed))
        changed = copy.deepcopy(self.record)
        changed["allLocalAuthorityManaged"]["tonnes"]["other"] -= 1
        with self.assertRaisesRegex(source.SourceVerificationError, "extract differs"):
            source.verify_extract_bytes(self.record, source.canonical_bytes(changed))

    def test_changed_intermediate_note_rejected(self):
        changed = copy.deepcopy(self.record["sourceCells"])
        changed["Table_2!A1373"]["display"] = "Add this input to all final destinations."
        with self.assertRaisesRegex(source.SourceVerificationError, "note"):
            source.record_from_cells(changed)

    def test_cli_emits_offline_evidence(self):
        with tempfile.TemporaryDirectory() as temp:
            target = Path(temp) / "municipal-source.json"
            result = subprocess.run(
                [sys.executable, "-B", str(ROOT / "tools/municipal/verify_defra_source.py"),
                 "--root", str(ROOT), "--out", str(target)],
                capture_output=True, text=True, check=False, timeout=60,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            report = json.loads(target.read_text(encoding="utf-8"))
            self.assertEqual(report["status"], "VERIFIED_PINNED_SOURCE")
            self.assertEqual(report["workbook"]["sha256"], source.WORKBOOK_SHA256)
            self.assertEqual(report["workbook"]["bytes"], len(self.raw))
            self.assertEqual(report["checks"]["terminalCategoriesMinusPublishedTotalTonnes"], 1)
            self.assertTrue(all(report["unknownsPreserved"].values()))
            self.assertFalse(report["networkAccess"])
            self.assertFalse(report["spreadsheetFormulaExecution"])


class OdsReaderTests(unittest.TestCase):
    def test_repeated_rows_and_columns_keep_true_addresses(self):
        xml = document(table(
            row("", 'table:number-rows-repeated="3"') +
            row(cell("value", 'table:number-columns-repeated="2"'),
                'table:number-rows-repeated="2"')))
        cells = source.read_cells(xml, {"Example!A4", "Example!B4", "Example!B5"})
        self.assertEqual(set(cells), {"Example!A4", "Example!B4", "Example!B5"})
        self.assertTrue(all(value["display"] == "value" for value in cells.values()))

    def test_large_empty_repetition_is_skipped_without_grid_expansion(self):
        xml = document(table(
            row("", 'table:number-rows-repeated="1048575"') +
            row(cell("last"))))
        self.assertEqual(source.read_cells(xml, {"Example!A1048576"})[
            "Example!A1048576"]["display"], "last")

    def test_repetitions_outside_grid_are_rejected(self):
        for attrs in ('table:number-rows-repeated="0"',
                      'table:number-rows-repeated="1048577"'):
            with self.subTest(attrs=attrs):
                xml = document(table(row(cell(), attrs)))
                with self.assertRaises(source.SourceVerificationError):
                    source.read_cells(xml, {"Example!A1"})

    def test_selected_formula_is_rejected_without_execution(self):
        xml = document(table(row(cell("123", 'table:formula="of:=1+122"'))))
        with self.assertRaisesRegex(source.SourceVerificationError, "formula"):
            source.read_cells(xml, {"Example!A1"})

    def test_entities_and_doctype_are_rejected(self):
        xml = b'<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>' + document(table(row(cell())))
        with self.assertRaisesRegex(source.SourceVerificationError, "entity declarations"):
            source.read_cells(xml, {"Example!A1"})

    def test_utf16_source_is_not_accepted_as_utf8(self):
        xml = document(table(row(cell()))).decode("utf-8").encode("utf-16")
        with self.assertRaisesRegex(source.SourceVerificationError, "UTF-8"):
            source.read_cells(xml, {"Example!A1"})

    def test_duplicate_sheet_and_missing_cell_rejected(self):
        xml = document(table(row(cell())) + table(row(cell())))
        with self.assertRaisesRegex(source.SourceVerificationError, "Duplicate source sheet"):
            source.read_cells(xml, {"Example!A1"})
        xml = document(table(row(cell())))
        with self.assertRaisesRegex(source.SourceVerificationError, "Missing selected"):
            source.read_cells(xml, {"Example!B1"})

    def test_ods_text_spaces_are_retained(self):
        xml = document(table(row(cell('one<text:s text:c="2"/>two<text:line-break/>three'))))
        self.assertEqual(source.read_cells(xml, {"Example!A1"})["Example!A1"]["display"],
                         "one  two\nthree")

    def test_duplicate_archive_entry_rejected(self):
        xml = document(table(row(cell())))
        with self.assertRaisesRegex(source.SourceVerificationError, "Duplicate source archive"):
            source.content_from_archive(archive(xml, duplicate=True))

    def test_archive_path_traversal_rejected(self):
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w") as z:
            z.writestr("../outside.xml", "no extraction is performed")
        with self.assertRaisesRegex(source.SourceVerificationError, "Unsafe source archive path"):
            source.content_from_archive(output.getvalue())


if __name__ == "__main__":
    unittest.main()
