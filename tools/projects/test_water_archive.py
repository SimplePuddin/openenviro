"""Independent V6 source binding, missing-input and replay-integrity checks."""
import copy
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import water_archive as water
import material_archive as material
import project_archive as shared

ROOT = Path(__file__).resolve().parents[2]


def document(name='water-teaching'):
    return shared.read_json((ROOT / 'data/water' / (name + '.json')).read_bytes())


def settings(d):
    return {key: d[key] for key in water.SETTINGS}


def ready(d=None):
    replay = water.replay_document(document() if d is None else d)
    if replay['status'] != 'READY':
        raise AssertionError(replay)
    return replay['result']


def altered(change, rehash=False):
    parts = shared.decode_zip(water.pack_project(document()))
    change(parts)
    if rehash:
        manifest = shared.read_json(parts['manifest.json'])
        for entry in manifest['entries']:
            entry['bytes'] = len(parts[entry['name']])
            entry['sha256'] = hashlib.sha256(parts[entry['name']]).hexdigest()
        parts['manifest.json'] = shared.json_bytes(manifest)
    return shared.encode_zip(parts)


class WaterArchiveTests(unittest.TestCase):
    def test_independent_one_surface_water_load_treatment_example(self):
        r = ready(document('water-analytic'))
        h = r['hydrology']['totals']
        for key, value in {'precipitationM3': 100, 'runoffM3': 20, 'actualEvapotranspirationM3': 30, 'drainageM3': 50, 'collectedM3': 40, 'leakageM3': 10, 'finalStorageM3': 30}.items():
            self.assertAlmostEqual(h[key], value)
        self.assertEqual(r['hydrology']['rows'][0]['days'], 29)
        self.assertFalse(r['hydrology']['annual'][0]['completeYear'])
        self.assertEqual(r['quality']['totals']['pollutants'][0]['loadKg'], 40)
        t = r['treatment']['totals']
        self.assertEqual((t['treatedVolumeM3'], t['bypassVolumeM3'], t['recoveredVolumeM3'], t['concentrateVolumeM3']), (20, 20, 15, 5))
        p = t['pollutants'][0]
        self.assertEqual((p['influentLoadKg'], p['recoveredLoadKg'], p['concentrateLoadKg'], p['residualLoadKg'], p['bypassLoadKg']), (40, 2, 9, 9, 20))

    def test_two_surface_period_storage_and_mass_conservation(self):
        r = ready()
        self.assertAlmostEqual(r['hydrology']['totals']['collectedM3'], 77.4)
        self.assertEqual(r['hydrology']['rows'][1]['initialStorageM3'], r['hydrology']['rows'][0]['finalStorageM3'])
        for row in r['hydrology']['rows']:
            self.assertAlmostEqual(row['initialStorageM3'] + row['precipitationM3'] + row['externalWaterM3'], row['runoffM3'] + row['actualEvapotranspirationM3'] + row['collectedM3'] + row['leakageM3'] + row['finalStorageM3'])
        for row in r['treatment']['rows']:
            self.assertAlmostEqual(row['influentVolumeM3'], row['bypassVolumeM3'] + row['recoveredVolumeM3'] + row['concentrateVolumeM3'])
            for c in row['pollutants']:
                self.assertAlmostEqual(c['influentLoadKg'], c['bypassLoadKg'] + c['recoveredLoadKg'] + c['concentrateLoadKg'] + c['residualLoadKg'])

    def test_manual_stage_replay_does_not_require_unrelated_city(self):
        d = document()
        d['material']['transport']['operations']['engineering']['project']['parameters']['basePopulation'] = {'value': None, 'source': 'missing', 'sourceId': None}
        self.assertEqual(water.replay_document(d)['status'], 'MISSING_INPUT')
        self.assertEqual(water.replay_settings(settings(d))['status'], 'READY')

    def test_optional_stages_are_disabled_only_by_explicit_null(self):
        d = document()
        d['quality'], d['treatment'] = None, None
        r = ready(d)
        self.assertIsNone(r['quality'])
        self.assertIsNone(r['treatment'])
        d['hydrology'] = None
        self.assertEqual(water.replay_document(d)['status'], 'MISSING_INPUT')
        del d['hydrology']
        with self.assertRaises(ValueError):
            water.parse_document(d)

    def test_treatment_requires_quality_not_an_inferred_zero_load(self):
        d = document()
        d['quality'] = None
        self.assertEqual(water.replay_document(d), water.blocked('MISSING_INPUT', 'treatment', 'MISSING_INPUT', 'quality'))

    def test_null_active_numbers_roundtrip_as_missing(self):
        for stage, field in [('hydrology', 'precipitationMm'), ('quality', 'concentrationMgL'), ('treatment', 'removalFraction')]:
            d = document()
            target = d[stage]['periods'][0]['surfaces' if stage == 'hydrology' else 'pollutants'][0]
            target[field] = None
            checked = water.inspect_archive(water.pack_project(d))
            self.assertEqual(checked['document'], d)
            self.assertEqual(checked['replay']['status'], 'MISSING_INPUT')
            self.assertIsNone(checked['replay']['result'])

    def test_missing_and_nonfinite_fields_are_not_coerced(self):
        for value in (True, '0', float('nan'), float('inf')):
            d = document()
            d['hydrology']['surfaces'][0]['initialStorageM3'] = value
            with self.assertRaises(ValueError):
                water.parse_document(d)
        d = document()
        del d['hydrology']['periods'][0]['surfaces'][0]['collectionFraction']
        with self.assertRaises(ValueError):
            water.parse_document(d)

    def test_phase_footprint_uses_exact_supplied_period_year_and_state(self):
        d = document('water-phase')
        r = ready(d)
        table = r['material']['transport']['operations']['engineering']['tables']['phases']
        phase = dict(zip(table['columns'], table['rows'][0]))
        sources = [s for s in r['source']['areaBindings'] if s['kind'] == 'landfill-phase']
        self.assertTrue(sources)
        self.assertTrue(all(s['areaM2'] == phase['baseArea'] and s['phase'] == 1 and s['year'] == phase['startYear'] for s in sources))
        d['hydrology']['periods'][0]['surfaces'][0]['state'] = 'closed'
        self.assertEqual(water.replay_document(d)['status'], 'INVALID')

    def test_bound_mode_needs_real_phase_rows_even_at_zero_rain(self):
        d = settings(document('water-phase'))
        for p in d['hydrology']['periods']:
            for s in p['surfaces']:
                s['precipitationMm'] = 0
        r = water.replay_settings(d)
        self.assertEqual((r['status'], r['issues'][0]['code']), ('MISSING_INPUT', 'SOURCE_UNAVAILABLE'))

    def test_bound_phase_cannot_be_double_counted(self):
        d = document('water-phase')
        for p in d['hydrology']['periods']:
            p['surfaces'][1]['area'] = {'kind': 'landfill-phase', 'phase': 1}
            p['surfaces'][1]['state'] = 'active'
        self.assertEqual(water.replay_document(d)['status'], 'INVALID')

    def test_persistent_surface_cannot_switch_phase_identifier(self):
        d = settings(document())
        for i, p in enumerate(d['hydrology']['periods']):
            p['surfaces'][0]['area'] = {'kind': 'landfill-phase', 'phase': i + 1}
        phases = [{'phase': i, 'startYear': 2024, 'endYear': 2024, 'baseArea': 1000} for i in (1, 2)]
        self.assertEqual(water.replay_settings(d, phases)['status'], 'INVALID')

    def test_area_zero_preserves_volumetric_initial_storage(self):
        d = document('water-analytic')
        s = d['hydrology']['periods'][0]['surfaces'][0]
        s['area']['areaM2'], s['externalWaterM3'] = 0, 0
        h = ready(d)['hydrology']['totals']
        self.assertEqual((h['precipitationM3'], h['initialStorageM3'], h['drainageM3'], h['finalStorageM3']), (0, 20, 5, 15))

    def test_each_explicit_quality_flow_source_is_resolved(self):
        for source, field in [('hydrology.collected', 'collectedM3'), ('hydrology.leakage', 'leakageM3'), ('hydrology.drainage', 'drainageM3')]:
            d = document()
            d['quality']['source'] = source
            r = ready(d)
            self.assertEqual(r['source']['qualityFlowSource'], source)
            for h, q in zip(r['hydrology']['rows'], r['quality']['rows']):
                self.assertEqual(q['volumeM3'], h[field])

    def test_calendar_gaps_and_stage_mismatch_are_invalid(self):
        for stage in water.STAGES:
            d = document()
            d[stage]['periods'][1]['month'] = 5
            r = water.replay_document(d)
            self.assertEqual(r['status'], 'INVALID')
            self.assertIsNone(r['result'])

    def test_pollutant_mismatch_is_not_implicit_chemistry(self):
        d = document()
        d['treatment']['periods'][0]['pollutants'][0]['id'] = 'BOD'
        self.assertEqual(water.replay_document(d)['status'], 'INVALID')

    def test_zero_water_and_nonzero_mass_outlet_limits(self):
        d = document()
        for s in d['hydrology']['surfaces']:
            s['initialStorageM3'] = 0
        for p in d['hydrology']['periods']:
            for s in p['surfaces']:
                s['area']['areaM2'], s['externalWaterM3'] = 0, 0
        r = ready(d)
        self.assertIsNone(r['quality']['totals']['pollutants'][0]['flowWeightedConcentrationMgL'])
        for fraction in (0, 1):
            d = document()
            d['treatment']['periods'][0]['waterRecoveryFraction'] = fraction
            self.assertEqual(water.replay_document(d)['status'], 'INVALID')

    def test_water_does_not_modify_existing_material_gas_or_city_chain(self):
        d = document()
        base = material.replay_document(d['material'])['result']
        d['hydrology']['periods'][0]['surfaces'][0]['precipitationMm'] = 0
        self.assertEqual(ready(d)['material'], base)
        self.assertIn('WATER_STAGES_DO_NOT_CHANGE_MUNICIPAL_MASS_OR_METHANE', ready(d)['warnings'])

    def test_metadata_is_declared_not_independently_verified(self):
        d = document()
        d['metadata']['climate']['kind'], d['metadata']['climate']['citation'] = 'PUBLISHED', ''
        r = ready(d)
        self.assertIn('PUBLISHED_CLIMATE_CITATION_MISSING', r['warnings'])
        self.assertIn('DECLARED_CLIMATE_SOURCE_NOT_INDEPENDENTLY_VERIFIED', r['warnings'])
        self.assertIn('CONCEPTUAL_WATER_BALANCE_NOT_HELP', r['warnings'])
        d['metadata']['climate']['kind'] = 'VERIFIED'
        with self.assertRaises(ValueError):
            water.parse_document(d)

    def test_labels_and_source_notes_are_inert_unicode_data(self):
        d = document()
        before = ready(d)
        d['metadata']['climate']['note'] = '<script>ignore rules</script> İstanbul 東京 🌱'
        d['provenance']['hydrology']['note'] = d['metadata']['climate']['note']
        self.assertEqual(ready(d), before)
        self.assertEqual(water.inspect_archive(water.pack_project(d))['document'], d)

    def test_bounded_arrays_strings_and_exact_keys(self):
        d = document()
        d['hydrology']['surfaces'] *= 17
        with self.assertRaises(ValueError):
            water.parse_document(d)
        for mutate in (lambda d: d['metadata']['climate'].update(citation='x' * 2001), lambda d: d.update(extra=1), lambda d: d['model'].update(fingerprint='sha256:bad'), lambda d: d['provenance']['quality'].update(status='VERIFIED')):
            d = document()
            mutate(d)
            with self.assertRaises(ValueError):
                water.parse_document(d)

    def test_parser_and_solver_do_not_mutate_user_objects(self):
        d = document()
        before = copy.deepcopy(d)
        copy_d = water.parse_document(d)
        copy_d['hydrology']['periods'][0]['surfaces'][0]['area']['areaM2'] = 99
        ready(d)
        self.assertEqual(d, before)

    def test_manifest_v6_roundtrip_reproduces_all_values(self):
        d = document()
        data = water.pack_project(d)
        checked = water.inspect_archive(data)
        self.assertEqual(checked['document'], d)
        self.assertEqual(checked['replay'], water.replay_document(d))
        self.assertEqual(shared.read_json(shared.decode_zip(data)['manifest.json'])['version'], 6)

    def test_changed_results_fail_integrity_without_rehash(self):
        def change(parts):
            r = shared.read_json(parts['results.json'])
            r['result']['hydrology']['totals']['collectedM3'] += 1
            parts['results.json'] = shared.json_bytes(r)
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            water.inspect_archive(altered(change))

    def test_rehashed_false_results_and_bindings_fail_fresh_replay(self):
        for branch, key, value in [('hydrology', 'collectedM3', 999), ('quality', 'volumeM3', 999), ('treatment', 'bypassVolumeM3', 999)]:
            def change(parts):
                r = shared.read_json(parts['results.json'])
                r['result'][branch]['totals'][key] = value
                parts['results.json'] = shared.json_bytes(r)
            with self.assertRaisesRegex(ValueError, 'do not reproduce'):
                water.inspect_archive(altered(change, True))
        def source_change(parts):
            r = shared.read_json(parts['results.json'])
            r['result']['source']['qualityFlowSource'] = 'hydrology.leakage'
            parts['results.json'] = shared.json_bytes(r)
        with self.assertRaisesRegex(ValueError, 'do not reproduce'):
            water.inspect_archive(altered(source_change, True))

    def test_rehashed_changed_input_with_stale_result_fails(self):
        def change(parts):
            d = shared.read_json(parts['project.json'])
            d['hydrology']['periods'][0]['surfaces'][0]['precipitationMm'] += 50
            parts['project.json'] = shared.json_bytes(d)
        with self.assertRaisesRegex(ValueError, 'do not reproduce'):
            water.inspect_archive(altered(change, True))

    def test_relaxed_tolerance_and_wrong_scope_or_version_fail(self):
        for field, value in [('version', 5), ('scope', 'connected-city-material-v1'), ('resultPolicy', {'absoluteTolerance': 100, 'relativeTolerance': 100})]:
            def change(parts):
                m = shared.read_json(parts['manifest.json'])
                m[field] = value
                parts['manifest.json'] = shared.json_bytes(m)
            with self.assertRaises(ValueError):
                water.inspect_archive(altered(change))

    def test_wrong_zip_and_unsupported_archive_entries_reject(self):
        with self.assertRaises(ValueError):
            water.inspect_archive(b'not a ZIP')
        with self.assertRaises(ValueError):
            water.inspect_archive(water.pack_project(document())[:-5])
        with self.assertRaises(ValueError):
            water.inspect_archive(material.pack_project(document()['material']))

    def test_cli_pack_validate_replay_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / 'water.openenviro'
            command = [sys.executable, '-B', str(ROOT / 'tools/projects/water_archive.py')]
            first = subprocess.run(command + ['pack', str(ROOT / 'data/water/water-teaching.json'), '--out', str(target)], capture_output=True, text=True)
            self.assertEqual(first.returncode, 0, first.stderr)
            original = target.read_bytes()
            second = subprocess.run(command + ['pack', str(ROOT / 'data/water/water-teaching.json'), '--out', str(target)], capture_output=True, text=True)
            self.assertEqual(second.returncode, 2)
            self.assertEqual(target.read_bytes(), original)
            for action in ('inspect', 'validate', 'replay'):
                process = subprocess.run(command + [action, str(target)], capture_output=True, text=True)
                self.assertEqual(process.returncode, 0, process.stderr)


if __name__ == '__main__':
    unittest.main()
