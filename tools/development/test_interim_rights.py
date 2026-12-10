"""Check consistency of the interim notice; not a legal ownership test."""
from pathlib import Path
import hashlib
import json
import tomllib
import unittest

ROOT = Path(__file__).resolve().parents[2]
BASELINE = "5423ca04409aaed48588cc9cbaa9c978713c297d8aad3bf72725b176992b89a3"
ORIGINAL_MIT_SHA256 = "1894019ce3c267bd305ae0830ae2e5d31489936c6b3325b16b2a7e1195fc1bad"
MARKER = b"--- Original MIT notice for previously MIT-licensed material ---\n\n"


def canonical(path):
    return (ROOT / path).read_bytes().replace(b"\r\n", b"\n")


class InterimRightsTests(unittest.TestCase):
    def test_prior_mit_notice_preserved(self):
        notice = canonical("LICENSE")
        self.assertEqual(notice.count(MARKER), 1)
        policy, mit = notice.split(MARKER)
        self.assertEqual(hashlib.sha256(mit).hexdigest(), ORIGINAL_MIT_SHA256)
        self.assertIn(BASELINE.encode(), policy)
        self.assertIn(b"all rights held", policy)
        self.assertIn(b"at no charge", policy)
        self.assertIn(b"including viewing and forking", policy)

    def test_all_distribution_notices_match(self):
        for path in ("packages/python/LICENSE", "apps/web/public/license.txt"):
            self.assertEqual(canonical(path), canonical("LICENSE"))

    def test_candidate_metadata(self):
        pkg = json.loads(canonical("packages/connect/package.json"))
        lock = json.loads(canonical("packages/connect/package-lock.json"))
        self.assertIs(pkg["private"], True)
        self.assertEqual(pkg["license"], "SEE LICENSE IN LICENSE")
        self.assertEqual(lock["packages"][""]["license"], pkg["license"])
        py = tomllib.loads(canonical("packages/python/pyproject.toml").decode())["project"]
        self.assertEqual(py["license"], "MIT AND LicenseRef-OpenEnviro-Interim")
        self.assertEqual(py["license-files"], ["LICENSE"])
        self.assertIn(b"private:true,license:'SEE LICENSE IN LICENSE'", canonical("tools/sdk/build_core.mjs"))

    def test_current_web_and_readme_are_not_blanket_mit(self):
        self.assertIn(b"license.txt", canonical("apps/web/src/App.tsx"))
        self.assertNotIn(b"Open-source environmental engineering", canonical("apps/web/src/App.tsx"))
        self.assertNotIn(b"open-source environmental engineering", canonical("apps/web/index.html").lower())
        self.assertIn(b"previously MIT-licensed material retains", canonical("README.md"))
        self.assertIn(b"v0.5.0-alpha.2", canonical("CITATION.cff"))
        self.assertIn(b"license: MIT", canonical("CITATION.cff"))
