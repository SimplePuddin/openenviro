import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import capsule
from compiler_lab import isolated_env, ROOT, run_lab


class CompilerLabTests(unittest.TestCase):
    def test_public_lock_contract(self):
        r=capsule.lock_contract(ROOT/'apps/web/package-lock.json')
        self.assertGreater(len(r['hashes']),0);self.assertEqual(len(r['lockSha256']),64)

    def test_isolated_environment(self):
        with tempfile.TemporaryDirectory() as tmp, patch.dict('os.environ',{'NODE_AUTH_TOKEN':'fixture-secret','NPM_CONFIG_USERCONFIG':'fixture-private','NPM_CONFIG_CACHE':'fixture-shared'}):
            root=Path(tmp);home=root/'home';cache=root/'cache';env=isolated_env(home,cache)
            self.assertNotIn('NODE_AUTH_TOKEN',env);self.assertNotIn('NPM_CONFIG_CACHE',env);self.assertNotIn('NPM_CONFIG_USERCONFIG',env)
            self.assertEqual(Path(env['npm_config_cache']),cache);self.assertEqual(Path(env['npm_config_userconfig']).read_bytes(),b'')
            self.assertEqual(Path(env['npm_config_globalconfig']).read_bytes(),b'')

    def test_wrong_runtime_fails_with_scoped_receipt(self):
        # Mock only the source/runtime preconditions, not npm installation or success.
        # A mocked failure receipt is not evidence of a real build.
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/'repo';root.mkdir();out=Path(tmp)/'report.json'
            with patch('compiler_lab.git_identity',return_value={'commit':'a'*64,'tree':'b'*64}), patch('compiler_lab.clean_identity',return_value=(b'a',b'b')), patch('compiler_lab.platform.machine',return_value='x86_64'), patch('compiler_lab.subprocess.check_output',side_effect=['v22.16.0\n','10.9.2\n']):
                with self.assertRaisesRegex(ValueError,'Node 24'):run_lab(root,out)
            r=json.loads(out.read_text());self.assertEqual(r['status'],'FAIL');self.assertEqual(r['phase'],'runtime');self.assertNotIn('byteMatch',r)


if __name__=='__main__': unittest.main()
