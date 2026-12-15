from pathlib import Path
import io
import unittest
import zipfile
from gate_evidence import archive_members,MEMBERS,verify_bundle

class GateEvidence(unittest.TestCase):
    def test_rejects_missing_and_extra_members(self):
        for names in ({'annual.csv'}, MEMBERS|{'../escape'}):
            b=io.BytesIO()
            with zipfile.ZipFile(b,'w') as z:
                for name in names:z.writestr(name,b'x')
            with self.assertRaises(ValueError):archive_members(b.getvalue(),MEMBERS,1024*1024)
    def test_rejects_checksum_inventory(self):
        b=io.BytesIO()
        with zipfile.ZipFile(b,'w') as z:
            for name in MEMBERS:z.writestr(name,b'x')
        with self.assertRaisesRegex(ValueError,'checksum'):verify_bundle(b.getvalue())
