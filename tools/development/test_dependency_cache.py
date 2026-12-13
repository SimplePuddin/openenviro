from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch
from dependency_cache import cache_key, private_cache

ROOT = Path(__file__).resolve().parents[2]


class CacheTests(unittest.TestCase):
    def test_keys_partition_package_runtime_and_architecture(self):
        keys = {cache_key(ROOT, p, '24') for p in ('apps/web', 'packages/connect', 'packages/python')}
        self.assertEqual(len(keys), 3)
        self.assertNotIn(cache_key(ROOT,'apps/web','25'), keys)
        with patch('dependency_cache.platform.machine',return_value='different-arch'):
            self.assertNotIn(cache_key(ROOT,'apps/web','24'), keys)

    def test_reuse_only_manager_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = private_cache(tmp, ROOT, 'packages/connect', '24')
            self.assertEqual(path, private_cache(tmp, ROOT, 'packages/connect', '24'))
            self.assertFalse(list(Path(path).iterdir()))
            self.assertNotEqual(path, private_cache(tmp, ROOT, 'apps/web', '24'))

    def test_lock_change_and_missing_integrity(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            folder=root/'apps/web'
            folder.mkdir(parents=True)
            (folder/'package.json').write_text('{}')
            lock=folder/'package-lock.json'
            lock.write_bytes((ROOT/'apps/web/package-lock.json').read_bytes())
            key=cache_key(root,'apps/web','24')
            lock.write_bytes(lock.read_bytes()+b'\n')
            self.assertNotEqual(key,cache_key(root,'apps/web','24'))
            data=json.loads(lock.read_bytes())
            package=next(row for name,row in data['packages'].items() if name)
            del package['integrity']
            lock.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                cache_key(root,'apps/web','24')

    def test_cache_cannot_be_inside_checkout(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            with self.assertRaises(ValueError):
                private_cache(tmp,root,'apps/web','24')
            self.assertFalse((root/'OpenEnviro').exists())
