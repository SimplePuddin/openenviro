"""Independent Python archive/CLI rejection and replay tests; no external data."""
import copy
import hashlib
import json
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import project_archive as archive

BOUNDARIES = json.loads((Path(__file__).parent / 'project_boundary_cases.json').read_text(encoding='utf-8'))


def document():
    values = [2030, 250000, .01, 2031, 2050, 2050, .95, 0, .35, .55, .12, 365]
    return {'kind': 'openenviro-project', 'schemaVersion': 1, 'id': 'python-test', 'title': 'Synthetic project',
            'location': {'city': 'Synthetic city', 'country': 'Teaching example'}, 'revision': 1, 'model': dict(archive.MODEL),
            'parameters': {key: {'value': value, 'source': 'synthetic', 'sourceId': 'synthetic'} for key, value in zip(archive.PARAMETERS, values)},
            'sources': [{'id': 'synthetic', 'kind': 'synthetic', 'title': 'Independent classroom fixture', 'publisher': '', 'url': '', 'licence': 'MIT', 'period': '', 'geography': '', 'note': 'Not measured data'}]}


def modified_archive(change, rehash=True):
    parts = archive.decode_zip(archive.pack_project(document()))
    change(parts)
    if rehash:
        manifest = archive.read_json(parts['manifest.json'])
        for entry in manifest['entries']:
            data = parts[entry['name']]
            entry.update(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
        parts['manifest.json'] = archive.json_bytes(manifest)
    return archive.encode_zip(parts)


class ArchiveTests(unittest.TestCase):
    def test_shared_source_url_positive_and_negative_corpus(self):
        for case in BOUNDARIES['urls']:
            with self.subTest(url=case['url']):
                doc = document(); doc['sources'][0]['url'] = case['url']
                if case['accepted']:
                    self.assertEqual(archive.parse_document(doc)['sources'][0]['url'], case['url'])
                else:
                    with self.assertRaises(archive.ArchiveError):
                        archive.parse_document(doc)
        for url in ('https://'+'a'*64+'.example/', 'https://'+'.'.join(['a'*63]*5)+'/'):
            doc = document(); doc['sources'][0]['url'] = url
            with self.assertRaises(archive.ArchiveError):
                archive.parse_document(doc)

    def test_ecmascript_missingness_and_utf16_match_typescript(self):
        for case in BOUNDARIES['titles']:
            for field in ('title', 'city', 'country'):
                with self.subTest(value=case['value'], field=field):
                    doc = document()
                    (doc if field == 'title' else doc['location'])[field] = case['value']
                    self.assertEqual(archive.replay_document(doc)['status'], case['status'])
            doc = document(); doc['sources'][0]['title'] = case['value']
            if case['status'] == 'MISSING_INPUT':
                with self.assertRaises(archive.ArchiveError):
                    archive.parse_document(doc)
            else:
                archive.parse_document(doc)
        doc = document(); doc['title'] = '😀'*60
        archive.parse_document(doc)
        doc['title'] = '😀'*61
        with self.assertRaises(archive.ArchiveError):
            archive.parse_document(doc)

    def test_exact_roundtrip_and_repeatable_writer(self):
        doc = document()
        data = archive.pack_project(doc)
        self.assertEqual(data, archive.pack_project(doc))
        result = archive.inspect_archive(data)
        self.assertEqual(result['document'], doc)
        self.assertEqual(result['integrity'], 'CHECKED')
        self.assertEqual(result['resultStatus'], 'REPRODUCED')
        self.assertAlmostEqual(result['replay']['summary']['population'], 250000 * 1.01**20)

    def test_original_solver_mass_conservation_and_year_count(self):
        result = archive.replay_document(document())
        self.assertEqual(len(result['annual']), 20)
        for row in result['annual']:
            self.assertAlmostEqual(row['annualGenerated'], row['annualRecycled'] + row['annualCompostRetained'] + row['annualLandfill'])

    def test_zero_missing_and_order_failures_are_distinct(self):
        doc = document()
        doc['parameters']['baseWasteRate']['value'] = 0
        self.assertEqual(archive.replay_document(doc)['summary']['annualLandfill'], 0)
        doc['parameters']['baseWasteRate'] = {'value': None, 'source': 'missing', 'sourceId': None}
        replay = archive.inspect_archive(archive.pack_project(doc))['replay']
        self.assertEqual(replay['status'], 'MISSING_INPUT')
        self.assertIsNone(replay['annual'])
        doc = document()
        doc['parameters']['startYear']['value'] = 2051
        self.assertEqual(archive.replay_document(doc)['issues'], [{'field': 'schedule', 'code': 'ORDER'}])

    def test_fractional_legacy_and_expert_population_remains_exact(self):
        for kind in ('legacy', 'user', 'published', 'synthetic'):
            doc = document()
            source = doc['sources'][0]
            source['kind'] = kind
            if kind == 'published':
                source.update(publisher='User declaration', url='https://example.invalid/data', period='2030', geography='Example')
            for parameter in doc['parameters'].values():
                parameter['source'] = kind
            doc['parameters']['basePopulation']['value'] = 250000.25
            self.assertEqual(archive.inspect_archive(archive.pack_project(doc))['document']['parameters']['basePopulation']['value'], 250000.25)

    def test_validation_unknown_fields_versions_ranges_model_and_source(self):
        variants = []
        for key, value in [('schemaVersion', 2), ('schemaVersion', True), ('revision', 0), ('revision', 10**9+1), ('id', '../unsafe'), ('model', {'id': 'city-planning-v1', 'fingerprint': 'unknown'})]:
            doc = document(); doc[key] = value; variants.append(doc)
        doc = document(); doc['extra'] = 1; variants.append(doc)
        for key, value in [('value', float('nan')), ('value', True), ('value', -1), ('sourceId', 'absent'), ('source', 'measured')]:
            doc = document(); doc['parameters']['baseWasteRate'][key] = value; variants.append(doc)
        for doc in variants:
            with self.subTest(document=repr(doc)[:100]), self.assertRaises((archive.ArchiveError, ValueError)):
                archive.parse_document(doc)

    def test_provenance_limits_missing_and_mismatched_sources(self):
        for change in (lambda d: d['sources'].append(copy.deepcopy(d['sources'][0])),
                       lambda d: d['sources'][0].update(title=''), lambda d: d['sources'][0].update(title='a'*241),
                       lambda d: d['sources'][0].update(kind='published'), lambda d: d['sources'][0].update(url='javascript:alert(1)'),
                       lambda d: d['sources'][0].update(url='https://user:pass@example.invalid/'),
                       lambda d: d['sources'][0].update(url='https:example.invalid'),
                       lambda d: d['parameters']['baseWasteRate'].update(value=None)):
            doc = document(); change(doc)
            with self.assertRaises(archive.ArchiveError):
                archive.parse_document(doc)

    def test_strict_json_duplicate_keys_unicode_and_bounds(self):
        for data in (b'{"a":1,"a":2}', b'{"a":1,"\\u0061":2}', b'{"__proto__":{}}', b'NaN', b'1e999',
                     b'{"x":"\\ud800"}', b'\xef\xbb\xbf{}', b'\xff{}', b'{}true', b'['*26+b'0'+b']'*26, b'"'+b'a'*16385+b'"'):
            with self.subTest(data=data[:40]), self.assertRaises(archive.ArchiveError):
                archive.read_json(data)
        self.assertEqual(archive.read_json('"😀 İstanbul 教学"'.encode()), '😀 İstanbul 教学')

    def test_store_zip_crc_encryption_compression_metadata_and_names(self):
        data = archive.pack_project(document())
        central = struct.unpack_from('<I', data, len(data)-6)[0]
        for offset, value in [(43, 255), (6, 1), (8, 8), (28, 1), (4, 45), (30, 46),
                              (len(data)-12, 4), (central+38, 1), (central+46, 46)]:
            changed = bytearray(data); changed[offset] = value
            with self.subTest(offset=offset), self.assertRaises((archive.ArchiveError, struct.error)):
                archive.inspect_archive(bytes(changed))

    def test_archive_trailing_prefix_truncation_and_size_are_rejected(self):
        data = archive.pack_project(document())
        for bad in (data[:-1], data[1:], b'x'+data, data+b'x', b'0'*(archive.MAX_BYTES+1)):
            with self.assertRaises((archive.ArchiveError, struct.error)):
                archive.inspect_archive(bad)

    def test_hash_fails_even_with_valid_new_crc(self):
        def change(parts):
            doc = archive.read_json(parts['project.json']); doc['title'] = 'Altered'; parts['project.json'] = archive.json_bytes(doc)
        with self.assertRaisesRegex(archive.ArchiveError, 'SHA-256'):
            archive.inspect_archive(modified_archive(change, False))

    def test_rehashed_fabricated_result_is_still_rejected(self):
        def change(parts):
            result = archive.read_json(parts['results.json']); result['summary']['annualLandfill'] *= 2; parts['results.json'] = archive.json_bytes(result)
        with self.assertRaisesRegex(archive.ArchiveError, 'do not reproduce'):
            archive.inspect_archive(modified_archive(change))

    def test_rehashed_duplicate_key_and_source_corruption_are_rejected(self):
        def duplicate(parts):
            parts['project.json'] = parts['project.json'].replace(b'"revision":1', b'"revision":1,"revision":1')
        with self.assertRaises(archive.ArchiveError):
            archive.inspect_archive(modified_archive(duplicate))

    def test_tolerance_cannot_be_overridden_by_file(self):
        def change(parts):
            m = archive.read_json(parts['manifest.json']); m['resultPolicy']['absoluteTolerance'] = 1e99; parts['manifest.json'] = archive.json_bytes(m)
        with self.assertRaises(archive.ArchiveError):
            archive.inspect_archive(modified_archive(change))

    def test_snapshot_comparison_retains_types_and_structure(self):
        self.assertTrue(archive.results_agree({'a': 1e6}, {'a': 1e6+1e-5}))
        for bad in ({'a': 1e6+1}, {'a': '1000000'}, {'a': 1e6, 'extra': 0}, {'a': True}, {'a': None}, []):
            self.assertFalse(archive.results_agree({'a': 1e6}, bad))

    def test_cli_readonly_pack_and_no_overwrite(self):
        script = Path(archive.__file__)
        with tempfile.TemporaryDirectory(prefix='oe archive ') as directory:
            root = Path(directory); source = root/'project.json'; target = root/'project.openenviro'
            source.write_bytes(archive.json_bytes(document()))
            packed = subprocess.run([sys.executable, '-B', str(script), 'pack', str(source), '--out', str(target)], capture_output=True, text=True)
            self.assertEqual(packed.returncode, 0, packed.stderr)
            before = target.read_bytes()
            for command in ('inspect', 'validate', 'replay'):
                check = subprocess.run([sys.executable, '-B', str(script), command, str(target)], capture_output=True, text=True)
                self.assertEqual(check.returncode, 0, check.stderr)
                self.assertEqual(target.read_bytes(), before)
            denied = subprocess.run([sys.executable, '-B', str(script), 'pack', str(source), '--out', str(target)], capture_output=True, text=True)
            self.assertEqual(denied.returncode, 2)
            self.assertEqual(target.read_bytes(), before)
            self.assertEqual(sorted(p.name for p in root.iterdir()), ['project.json', 'project.openenviro'])


if __name__ == '__main__':
    unittest.main()
