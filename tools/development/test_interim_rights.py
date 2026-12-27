"""Check consistency of the project MIT notice; not a legal ownership test."""
from pathlib import Path
import hashlib
import json
import tomllib
import unittest

ROOT = Path(__file__).resolve().parents[2]
ORIGINAL_MIT_SHA256 = "1894019ce3c267bd305ae0830ae2e5d31489936c6b3325b16b2a7e1195fc1bad"


def canonical(path):
    return (ROOT / path).read_bytes().replace(b"\r\n", b"\n")


class ProjectRightsTests(unittest.TestCase):
    def test_prior_mit_notice_preserved(self):
        notice = canonical("LICENSE")
        self.assertEqual(hashlib.sha256(notice).hexdigest(), ORIGINAL_MIT_SHA256)
        self.assertIn(b"Third-party", canonical("docs/development/licensing.md"))

    def test_all_distribution_notices_match(self):
        for path in ("packages/python/LICENSE", "apps/web/public/license.txt"):
            self.assertEqual(canonical(path), canonical("LICENSE"))

    def test_candidate_metadata(self):
        pkg = json.loads(canonical("packages/connect/package.json"))
        lock = json.loads(canonical("packages/connect/package-lock.json"))
        self.assertIs(pkg["private"], True)
        self.assertEqual(pkg["license"], "MIT")
        self.assertEqual(lock["packages"][""]["license"], pkg["license"])
        py = tomllib.loads(canonical("packages/python/pyproject.toml").decode())["project"]
        self.assertEqual(py["license"], "MIT")
        self.assertEqual(py["license-files"], ["LICENSE"])
        self.assertIn(b"private:true,license:'MIT'", canonical("tools/sdk/build_core.mjs"))

    def test_current_web_and_readme_link_to_license(self):
        self.assertIn(b"license.txt", canonical("apps/web/src/App.tsx"))
        self.assertNotIn(b"Open-source environmental engineering", canonical("apps/web/src/App.tsx"))
        self.assertNotIn(b"open-source environmental engineering", canonical("apps/web/index.html").lower())
        self.assertIn(b"[MIT License](LICENSE)", canonical("README.md"))
        self.assertIn(b"v0.5.0-alpha.2", canonical("CITATION.cff"))
        self.assertIn(b"license: MIT", canonical("CITATION.cff"))
