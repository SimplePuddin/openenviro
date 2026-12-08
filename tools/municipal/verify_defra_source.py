#!/usr/bin/env python3
"""Verify the pinned Defra source and its reproducible Milton Keynes extract.

Offline, Python standard library only. The published workbook stays outside
apps/web/public. This does not execute spreadsheet formulas, fetch a URL, or
claim independent validation of the authority's underlying measurements.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

WORKBOOK_PATH = "data/municipal/defra-la-regional-2024-25.ods"
EXTRACT_PATH = "data/municipal/defra-milton-keynes-2024-25.json"
WORKBOOK_BYTES = 2141218
WORKBOOK_SHA256 = "81884b926434a1064f127b93aec466b9bb1017c892e5ddafb2f951dd8a36bf86"
CONTENT_SHA256 = "5b93082b0e67b602d36a8406afd46f78e57af32967d7351bca8cf4632fac2f42"
WORKBOOK_URL = "https://assets.publishing.service.gov.uk/media/69c68a6578ca1aa5a63609c3/LA_and_Regional_Spreadsheet_2024-25.ods"
PUBLICATION_URL = "https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-annual-results-202425"
METHODOLOGY_URL = "https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-in-england-methodological-summary-202425"
NS = {
    "o": "urn:oasis:names:tc:opendocument:xmlns:office:1.0",
    "t": "urn:oasis:names:tc:opendocument:xmlns:table:1.0",
    "x": "urn:oasis:names:tc:opendocument:xmlns:text:1.0",
}
MAX_SOURCE_BYTES = 3 * 1024 * 1024
MAX_XML_BYTES = 32 * 1024 * 1024
MAX_ARCHIVE_BYTES = 40 * 1024 * 1024
MAX_ROWS = 1048576
MAX_COLUMNS = 16384
SOURCE = {
    "id": "gb-milton-keynes-2024-25-defra-ods-v1",
    "publisher": "Department for Environment, Food & Rural Affairs (Defra)",
    "dataset": "Local Authority Collected Waste Statistics — Local Authority data",
    "publicationUrl": PUBLICATION_URL,
    "workbookUrl": WORKBOOK_URL,
    "workbookSha256": WORKBOOK_SHA256,
    "workbookBytes": WORKBOOK_BYTES,
    "contentXmlSha256": CONTENT_SHA256,
    "released": "2026-03-31",
    "accessed": "2026-12-08",
    "rawWorkbookVerified": True,
    "licence": "OGL-3.0",
    "licenceUrl": "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    "attribution": "Contains public sector information from Defra (WasteDataFlow), licensed under the Open Government Licence v3.0.",
    "licenceExclusionsApply": True,
}
IDENTITY = {
    "authority": "Milton Keynes Council", "onsCode": "E06000042",
    "authorityType": "Unitary", "region": "South East", "country": "England",
    "financialYear": "2024-25", "periodStart": "2024-04-01",
    "periodEnd": "2025-03-31",
}
HOUSEHOLD_CELLS = {
    "total": "H3582", "recycled": "I3582", "dryRecycled": "J3582",
    "organicRecycled": "K3582", "notRecycled": "L3582",
    "regularNotRecycled": "M3582", "civicNotRecycled": "N3582",
    "otherNotRecycled": "O3582", "estimatedRejects": "P3582",
}
NON_HOUSEHOLD_CELLS = {
    "total": "Q3582", "recycled": "R3582", "notRecycled": "S3582",
    "estimatedRejects": "T3582",
}
COLLECTED_CELLS = {
    "total": "G3582", "recycled": "U3582", "notRecycled": "V3582",
    "estimatedRejects": "W3582",
}
MANAGED_CELLS = {
    "landfilled": "H1305", "incinerationWithEnergyRecovery": "I1305",
    "incinerationWithoutEnergyRecovery": "J1305",
    "recycledComposted": "K1305", "other": "L1305", "total": "M1305",
    "intermediateInput": "N1305",
}
EXPECTED_NUMBERS = {
    "Table_1": {
        "G3582": 122540, "H3582": 116098, "I3582": 73375, "J3582": 35515,
        "K3582": 37860, "L3582": 42723, "M3582": 28362, "N3582": 6622,
        "O3582": 6320, "P3582": 1419, "Q3582": 6442, "R3582": 4606,
        "S3582": 1836, "T3582": 0, "U3582": 77981, "V3582": 44560,
        "W3582": 1419,
    },
    "Table_2": {
        "H1305": 488, "I1305": 42563, "J1305": 12, "K1305": 77981,
        "L1305": 1497, "M1305": 122540, "N1305": 60941,
    },
}
EXPECTED_TEXT = {
    "Metadata!B1": "Local Authority Collected Waste Statistics - Local Authority data",
    "Metadata!B2": "2024-25", "Metadata!B3": "England",
    "Metadata!B4": "Defra, WasteDataFlow", "Metadata!B9": "31/03/2026",
    "Table_1!A1": "Table 1: Local Authority Collected and Household Waste Statistics 2014-15 to 2024-25, England",
    "Table_1!A3582": "2024-25", "Table_1!B3582": "South East",
    "Table_1!C3582": "E06000042", "Table_1!E3582": "Milton Keynes Council",
    "Table_1!F3582": "Unitary",
    "Table_1!G4": "Total local authority collected waste (tonnes)",
    "Table_1!H4": "Household - total waste (tonnes)",
    "Table_1!I4": "Household - waste sent for recycling-composting-reuse (tonnes)",
    "Table_1!J4": "Household dry recycling-reuse (tonnes)",
    "Table_1!K4": "Household green recycling-reuse (tonnes)",
    "Table_1!L4": "Household - waste not sent for recycling (tonnes)",
    "Table_1!M4": "Household - regular collection (not recycled) (tonnes)",
    "Table_1!N4": "Household - civic amenity sites (not recycled) (tonnes)",
    "Table_1!O4": "Household - other sources (not recycled) (tonnes)",
    "Table_1!P4": 'Household - estimated rejects (tonnes) - See "Notes" sheet for detail on rejects calculation.',
    "Table_1!Q4": "Non-household - total waste (tonnes)",
    "Table_1!R4": "Non-household - waste sent for recycling-composting-reuse (tonnes)",
    "Table_1!S4": "Non-household - waste not sent for recycling (tonnes)",
    "Table_1!T4": "Non-household - estimated rejects (tonnes)",
    "Table_1!U4": "Local authority collected waste - sent for recycling-composting-reuse (tonnes)",
    "Table_1!V4": "Local authority collected waste - not sent for recycling (tonnes)",
    "Table_1!W4": "Local authority collected - estimated rejects (tonnes)",
    "Table_2!A1": "Table 2: Management of Local Authority Collected Waste, England, 2014-15 to 2024-25",
    "Table_2!A1305": "2024-25", "Table_2!B1305": "South East",
    "Table_2!D1305": "E06000042", "Table_2!F1305": "Milton Keynes Council",
    "Table_2!G1305": "Unitary",
    "Table_2!H4": "Landfilled", "Table_2!I4": "Incineration with EfW",
    "Table_2!J4": "Incineration without EfW 4",
    "Table_2!K4": "Recycled- Composted", "Table_2!L4": "Other1",
    "Table_2!M4": "Total2", "Table_2!N4": "Input to intermediate plants3",
    "Notes!B7": "Tables are based on data entered by local authorities onto WasteDataFlow for each quarterly return for 2024-25.",
    "Notes!B25": "Landfill estimates include recycling, composting or reuse rejects.",
    "Notes!B35": '":" or "-" symbols mean that the data is not available.',
    "Table_2!A1371": "1 Other includes waste treated/disposed through other unspecified treatment processes as well as process and moisture loss.",
    "Table_2!A1373": "3 Refers to input to MBT, Residual MRFs, RDF and other plants prior to treatment and disposal.",
}
NOTE_CELLS = [
    "Metadata!B6", "Metadata!B10", "Metadata!B11", "Notes!B17", "Notes!B22",
    "Notes!B23", "Notes!B26", "Notes!B28", "Notes!B29", "Notes!B31",
    "Table_2!A1372", "Table_2!A1374",
]


class SourceVerificationError(ValueError):
    """The pinned data or its interpretation did not match."""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise SourceVerificationError(message)


def tag(prefix: str, name: str) -> str:
    return "{" + NS[prefix] + "}" + name


def canonical_bytes(value: object) -> bytes:
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2,
                       allow_nan=False) + "\n").encode("utf-8")


def address_parts(address: str) -> tuple[int, int]:
    match = re.fullmatch(r"([A-Z]{1,3})([1-9][0-9]{0,6})", address)
    require(match is not None, "Invalid source cell address")
    column = 0
    for char in match[1]:
        column = column * 26 + ord(char) - ord("A") + 1
    row = int(match[2])
    require(column <= MAX_COLUMNS and row <= MAX_ROWS, "Cell exceeds ODS limits")
    return row, column


def repeat_count(element: ET.Element, name: str, maximum: int) -> int:
    value = element.get(tag("t", name), "1")
    require(re.fullmatch(r"[1-9][0-9]{0,6}", value) is not None,
            "Invalid ODS repetition count")
    result = int(value)
    require(result <= maximum, "ODS repetition exceeds bounds")
    return result


def text_content(element: ET.Element) -> str:
    def part(node: ET.Element) -> str:
        if node.tag == tag("x", "s"):
            count = node.get(tag("x", "c"), "1")
            require(re.fullmatch(r"[1-9][0-9]{0,3}", count) is not None,
                    "Invalid ODS text-space count")
            value = " " * int(count)
        elif node.tag == tag("x", "tab"):
            value = "\t"
        elif node.tag == tag("x", "line-break"):
            value = "\n"
        else:
            value = node.text or ""
            for child in node:
                value += part(child) + (child.tail or "")
        require(len(value) <= 65536, "Selected cell text exceeds bounds")
        return value
    return "\n".join(part(p) for p in element.findall("x:p", NS))


def read_cells(xml: bytes, requested: set[str]) -> dict[str, dict]:
    """Read selected cells without expanding repeated empty spreadsheet grids."""
    require(len(xml) <= MAX_XML_BYTES, "Content XML exceeds bounds")
    try:
        decoded = xml.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise SourceVerificationError("Only UTF-8 source XML is accepted") from exc
    require("<!DOCTYPE" not in decoded.upper() and "<!ENTITY" not in decoded.upper(),
            "DTD and entity declarations are not accepted")
    require("\x00" not in decoded, "NUL bytes are not accepted in source XML")
    wanted: dict[str, dict[str, tuple[int, int]]] = {}
    for locator in requested:
        require(locator.count("!") == 1, "Invalid source cell locator")
        sheet, address = locator.split("!")
        wanted.setdefault(sheet, {})[address] = address_parts(address)
    try:
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise SourceVerificationError("Invalid source XML") from exc
    require(root.tag == tag("o", "document-content"), "Unexpected ODS root")
    result: dict[str, dict] = {}
    seen_sheets: set[str] = set()
    for table in root.findall("o:body/o:spreadsheet/t:table", NS):
        sheet = table.get(tag("t", "name"), "")
        require(sheet not in seen_sheets, "Duplicate source sheet")
        seen_sheets.add(sheet)
        if sheet not in wanted:
            continue
        require(sum(1 for _ in table.iter(tag("t", "table"))) == 1,
                "Nested source tables are not accepted")
        row_index = 1
        for row in table.iter(tag("t", "table-row")):
            rows = repeat_count(row, "number-rows-repeated", MAX_ROWS)
            require(row_index + rows - 1 <= MAX_ROWS, "ODS row bounds exceeded")
            row_targets = {a: (r, c) for a, (r, c) in wanted[sheet].items()
                           if row_index <= r < row_index + rows}
            if row_targets:
                column = 1
                for cell in row:
                    if cell.tag not in (tag("t", "table-cell"), tag("t", "covered-table-cell")):
                        continue
                    columns = repeat_count(cell, "number-columns-repeated", MAX_COLUMNS)
                    require(column + columns - 1 <= MAX_COLUMNS, "ODS column bounds exceeded")
                    targets = [a for a, (_, c) in row_targets.items()
                               if column <= c < column + columns]
                    if targets:
                        require(cell.tag != tag("t", "covered-table-cell"),
                                "Selected source cell is covered")
                        require(cell.get(tag("t", "formula")) is None,
                                "Selected source cell contains a formula")
                        value = {
                            "display": text_content(cell),
                            "storedValue": cell.get(tag("o", "value")),
                            "valueType": cell.get(tag("o", "value-type")),
                        }
                        for address in targets:
                            locator = sheet + "!" + address
                            require(locator not in result, "Duplicate source cell")
                            result[locator] = value.copy()
                    column += columns
            row_index += rows
    require(set(result) == requested,
            "Missing selected source cells: " + ", ".join(sorted(requested - result.keys())))
    return result


def content_from_archive(raw: bytes) -> bytes:
    require(len(raw) <= MAX_SOURCE_BYTES, "Source archive exceeds bounds")
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            entries = archive.infolist()
            require(len(entries) <= 64, "Too many source archive entries")
            require(len({entry.filename for entry in entries}) == len(entries),
                    "Duplicate source archive entry")
            require(sum(entry.file_size for entry in entries) <= MAX_ARCHIVE_BYTES,
                    "Expanded source archive exceeds bounds")
            for entry in entries:
                path = PurePosixPath(entry.filename)
                require(not path.is_absolute() and ".." not in path.parts
                        and "\\" not in entry.filename, "Unsafe source archive path")
                require(not entry.flag_bits & 1, "Encrypted source archive entry")
            require(archive.read("mimetype") ==
                    b"application/vnd.oasis.opendocument.spreadsheet", "Unexpected source mimetype")
            require(archive.getinfo("content.xml").file_size <= MAX_XML_BYTES,
                    "Content XML exceeds bounds")
            return archive.read("content.xml")
    except (zipfile.BadZipFile, KeyError, RuntimeError) as exc:
        raise SourceVerificationError("Invalid ODS source archive") from exc


def requested_cells() -> set[str]:
    return set(EXPECTED_TEXT) | set(NOTE_CELLS) | {
        sheet + "!" + address for sheet, cells in EXPECTED_NUMBERS.items()
        for address in cells
    }


def validate_cells(cells: dict[str, dict]) -> None:
    require(set(cells) == requested_cells(), "Source cell inventory differs")
    for locator, expected in EXPECTED_TEXT.items():
        actual = " ".join(cells[locator]["display"].split())
        require(actual == expected, "Source identity, scope or note differs: " + locator)
        require(cells[locator]["valueType"] == "string", "Expected source text: " + locator)
    for sheet, mapping in EXPECTED_NUMBERS.items():
        for address, expected in mapping.items():
            locator = sheet + "!" + address
            cell = cells[locator]
            require(cell["valueType"] == "float" and cell["storedValue"] == str(expected),
                    "Source numeric value differs: " + locator)
            expected_display = "-" if address == "T3582" else format(expected, ",")
            require(cell["display"].strip() == expected_display,
                    "Source numeric display differs: " + locator)
    for locator in NOTE_CELLS:
        require(cells[locator]["valueType"] == "string" and bool(cells[locator]["display"].strip()),
                "Expected source note: " + locator)


def record_from_cells(cells: dict[str, dict]) -> dict:
    validate_cells(cells)
    def masses(sheet: str, mapping: dict[str, str]) -> dict[str, int | None]:
        return {key: None if cells[sheet + "!" + cell]["display"].strip() in ("-", ":")
                else int(cells[sheet + "!" + cell]["storedValue"])
                for key, cell in mapping.items()}
    h = masses("Table_1", HOUSEHOLD_CELLS)
    h["landfilled"] = None
    n = masses("Table_1", NON_HOUSEHOLD_CELLS)
    c = masses("Table_1", COLLECTED_CELLS)
    m = masses("Table_2", MANAGED_CELLS)
    terminal = sum(m[key] for key in (
        "landfilled", "incinerationWithEnergyRecovery",
        "incinerationWithoutEnergyRecovery", "recycledComposted", "other"))
    return {
        "kind": "openenviro-municipal-observed", "schemaVersion": 1,
        "status": "PUBLISHED_STATISTICS_WORKBOOK_VERIFIED", "unit": "metric tonnes",
        "source": SOURCE.copy(), "identity": IDENTITY.copy(),
        "household": {
            "scope": "HOUSEHOLD_EX_NI192", "sheet": "Table_1", "row": 3582,
            "identityCells": {"financialYear": "A3582", "onsCode": "C3582", "authority": "E3582"},
            "tonnes": h, "cells": HOUSEHOLD_CELLS.copy(),
        },
        "nonHouseholdCollected": {
            "scope": "NON_HOUSEHOLD_COLLECTED", "sheet": "Table_1", "row": 3582,
            "tonnes": n, "cells": NON_HOUSEHOLD_CELLS.copy(),
            "missing": {"estimatedRejects": {"display": "-", "storedValue": 0,
                                           "meaning": "Unavailable, not zero"}},
        },
        "allLocalAuthorityCollected": {
            "scope": "ALL_LA_COLLECTED_INCLUDING_NON_HOUSEHOLD",
            "sheet": "Table_1", "row": 3582, "tonnes": c, "cells": COLLECTED_CELLS.copy(),
        },
        "allLocalAuthorityManaged": {
            "scope": "ALL_LA_COLLECTED_INCLUDING_NON_HOUSEHOLD", "sheet": "Table_2", "row": 1305,
            "identityCells": {"financialYear": "A1305", "onsCode": "D1305", "authority": "F1305"},
            "tonnes": m, "cells": MANAGED_CELLS.copy(),
            "intermediateIsAdditionalTerminalCategory": False,
        },
        "checks": {
            "householdRecyclingComponentsSumTonnes": h["dryRecycled"] + h["organicRecycled"],
            "householdRecyclingComponentsMinusPublishedTonnes": h["dryRecycled"] + h["organicRecycled"] - h["recycled"],
            "householdCategoriesSumTonnes": h["recycled"] + h["notRecycled"],
            "householdCategoriesMinusPublishedTotalTonnes": h["recycled"] + h["notRecycled"] - h["total"],
            "householdNotRecycledComponentsSumTonnes": sum(h[k] for k in ("regularNotRecycled", "civicNotRecycled", "otherNotRecycled", "estimatedRejects")),
            "householdNotRecycledComponentsMinusPublishedTonnes": sum(h[k] for k in ("regularNotRecycled", "civicNotRecycled", "otherNotRecycled", "estimatedRejects")) - h["notRecycled"],
            "collectionScopeTotalTonnes": h["total"] + n["total"],
            "collectionScopeTotalMinusPublishedTonnes": h["total"] + n["total"] - c["total"],
            "allCollectedCategoriesSumTonnes": c["recycled"] + c["notRecycled"],
            "allCollectedCategoriesMinusPublishedTotalTonnes": c["recycled"] + c["notRecycled"] - c["total"],
            "terminalCategorySumTonnes": terminal,
            "terminalCategoriesMinusPublishedTotalTonnes": terminal - m["total"],
            "intermediateInputExcludedFromTerminalSum": True, "balancingAdjustmentTonnes": 0,
        },
        "unitEvidence": {
            "table1": "Table_1!G4:W4 explicitly label their masses as tonnes.",
            "table2": "Table_2 headers do not print a unit. Tonnes are corroborated by the identical authority/year total and recycled masses in Table_1 and the national/regional magnitude and treatment definitions in the official publication, sections 5 and 6. Do not describe the unit as a literal Table_2 label.",
            "publicationUrl": PUBLICATION_URL,
            "methodologyUrl": METHODOLOGY_URL,
            "qualification": "Published reported amounts include estimated or apportioned downstream treatment; this is not independent field measurement.",
        },
        "sourceCells": {locator: cells[locator] for locator in sorted(cells)},
    }


def extract_pinned(raw: bytes) -> dict:
    require(len(raw) == WORKBOOK_BYTES, "Pinned workbook byte length differs")
    require(hashlib.sha256(raw).hexdigest() == WORKBOOK_SHA256, "Pinned workbook SHA256 differs")
    xml = content_from_archive(raw)
    require(hashlib.sha256(xml).hexdigest() == CONTENT_SHA256, "Pinned content XML SHA256 differs")
    return record_from_cells(read_cells(xml, requested_cells()))


def verify_extract_bytes(expected: dict, actual: bytes) -> None:
    require(len(actual) <= 128 * 1024, "Canonical extract exceeds bounds")
    # Git may legitimately check out a text file using CRLF on Windows. No
    # source value, whitespace inside a value, or ODS byte is normalized.
    require(actual.replace(b"\r\n", b"\n") == canonical_bytes(expected),
            "Canonical source extract differs")


def verify(root: Path) -> dict:
    raw_path = root / WORKBOOK_PATH
    require(raw_path.stat().st_size == WORKBOOK_BYTES, "Pinned workbook byte length differs")
    raw = raw_path.read_bytes()
    expected = extract_pinned(raw)
    extract_path = root / EXTRACT_PATH
    require(extract_path.stat().st_size <= 128 * 1024, "Canonical extract exceeds bounds")
    actual = extract_path.read_bytes()
    verify_extract_bytes(expected, actual)
    canonical = canonical_bytes(expected)
    return {
        "status": "VERIFIED_PINNED_SOURCE",
        "workbook": {"path": WORKBOOK_PATH, "sha256": WORKBOOK_SHA256,
                     "bytes": WORKBOOK_BYTES, "contentXmlSha256": CONTENT_SHA256},
        "extract": {"path": EXTRACT_PATH, "sha256": hashlib.sha256(canonical).hexdigest(),
                    "bytes": len(canonical), "lineEndings": "LF_CANONICAL_CRLF_CHECKOUT_ACCEPTED"},
        "cellChecks": len(expected["sourceCells"]),
        "identity": expected["identity"],
        "scopes": {"household": expected["household"]["scope"],
                   "managed": expected["allLocalAuthorityManaged"]["scope"]},
        "checks": expected["checks"],
        "unknownsPreserved": {
            "householdLandfilled": expected["household"]["tonnes"]["landfilled"] is None,
            "nonHouseholdEstimatedRejects": expected["nonHouseholdCollected"]["tonnes"]["estimatedRejects"] is None,
        },
        "networkAccess": False, "spreadsheetFormulaExecution": False,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    try:
        report = verify(args.root.resolve())
        if args.out:
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_bytes(canonical_bytes(report))
        print("MUNICIPAL SOURCE PASS: VERIFIED_PINNED_SOURCE; "
              f"{report['cellChecks']} cells; terminal minus published total +1 tonne; no adjustment")
        if args.out:
            print("EVIDENCE:", args.out)
        return 0
    except (OSError, SourceVerificationError) as exc:
        print("MUNICIPAL SOURCE STOP:", exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
