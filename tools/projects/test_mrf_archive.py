"""Independent V7 material-source, annual ledger and replay-integrity checks."""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import mrf_archive as mrf
import material_archive as material
import water_archive as water
import project_archive as shared

ROOT = Path(__file__).resolve().parents[2]


def document(name='mrf-teaching'):
    return shared.read_json((ROOT / 'data/mrf' / (name + '.json')).read_bytes())


def ready(d=None):
    replay = mrf.replay_document(document() if d is None else d)
    if replay['status'] != 'READY':
        raise AssertionError(replay)
    return replay['result']


def altered(change, rehash=False, name='mrf-teaching'):
    parts = shared.decode_zip(mrf.pack_project(document(name)))
    change(parts)
    if rehash:
        manifest = shared.read_json(parts['manifest.json'])
        for entry in manifest['entries']:
            entry['bytes'] = len(parts[entry['name']])
            entry['sha256'] = hashlib.sha256(parts[entry['name']]).hexdigest()
        parts['manifest.json'] = shared.json_bytes(manifest)
    return shared.encode_zip(parts)


class MrfArchiveTests(unittest.TestCase):
    def test_independent_two_stage_mass_purity_and_recovery(self):
        r = ready()['process']
        for key, value in [('input', 100), ('products', 77.18), ('otherOutflows', 3.056), ('finalReject', 19.764), ('capacityBypass', 0), ('output', 100)]:
            self.assertAlmostEqual(r['totals'][key]['wetMass'], value)
        self.assertAlmostEqual(r['stages'][0]['products'][0]['purityFraction'], 48 / 52)
        self.assertAlmostEqual(r['stages'][0]['products'][0]['targetRecoveryFraction'], .8)
        self.assertAlmostEqual(r['stages'][1]['products'][0]['targetRecoveryFraction'], 24.64 / 40)

    def test_all_physical_ledgers_are_conserved(self):
        r = ready()['process']
        for key in mrf.COMPONENT_NUMBERS:
            self.assertAlmostEqual(r['totals']['input'][key], r['totals']['output'][key])
        for key in mrf.ELEMENTS:
            self.assertAlmostEqual(r['totals']['input']['elementMasses'][key], r['totals']['output']['elementMasses'][key])
        for component in r['componentBalanceErrors']:
            self.assertTrue(all(abs(component[key]) < 1e-9 for key in mrf.COMPONENT_NUMBERS))

    def test_manual_settings_replay_is_independent_of_unrelated_base(self):
        d = document()
        d['material']['transport']['operations']['engineering']['gas']['decayRate'] = -1
        replay = mrf.replay_document(d)
        self.assertEqual(replay['status'], 'INVALID')
        self.assertEqual(replay['scopes']['mrf'], 'READY')
        self.assertEqual(mrf.replay_settings(d['mrf'])['status'], 'READY')

    def test_linked_period_conversion_uses_exact_material_ledger(self):
        d = document()
        d['mrf']['source'] = {'kind': 'material', 'componentIds': [row['name'] for row in d['material']['physical']['components']]}
        d['mrf']['periodDays'] = 2
        source = material.replay_document(d['material'])['result']
        for stage in d['mrf']['stages']:
            for row in [*stage['products'], stage['otherOutflow']]:
                for allocation, stream in zip(row['allocations'], source['streams']):
                    allocation['componentId'] = stream['name']
            for product in stage['products']:
                product['targetComponentIds'] = [source['streams'][0 if product['id'] == 'fibre-product' else 1]['name']]
        replay = mrf.replay_settings(d['mrf'], {'material': source, 'designYear': 2027, 'representedDays': 365})
        self.assertEqual(replay['status'], 'READY')
        self.assertAlmostEqual(replay['result']['process']['totals']['input']['wetMass'], 200)
        self.assertAlmostEqual(replay['result']['process']['totals']['input']['waterMass'], 64)

    def test_unavailable_linked_source_is_missing(self):
        d = document('mrf-annual')
        replay = mrf.replay_settings(d['mrf'])
        self.assertEqual((replay['status'], replay['issues'][0]['code']), ('MISSING_INPUT', 'SOURCE_UNAVAILABLE'))

    def test_reordered_component_identity_is_not_reassigned(self):
        d = document('mrf-annual')
        d['mrf']['source']['componentIds'].reverse()
        replay = mrf.replay_document(d)
        self.assertEqual((replay['status'], replay['issues'][0]['code']), ('INVALID', 'SOURCE_MISMATCH'))

    def test_independent_annual_ledger_replaces_only_selected_branch(self):
        d = document('mrf-annual')
        alt = ready(d)['landfill']
        for row in alt['rows']:
            for key, value in {'annualGenerated': 36500, 'baselineLandfill': 16060, 'selectedInput': 10950, 'productOutput': 8451.21, 'landfillOutput': 2498.79, 'alternativeLandfill': 7608.79, 'municipalBalanceError': 0}.items():
                self.assertAlmostEqual(row[key], value)
        self.assertAlmostEqual(alt['totals']['alternativeLandfill'], 15217.58)
        self.assertAlmostEqual(alt['delta']['landfillMass'], -16902.42)
        self.assertAlmostEqual(alt['alternative']['capacity']['occupiedVolume'], 15217.58 / .8 * 1.2)
        self.assertEqual(ready(d)['material'], material.replay_document(d['material'])['result'])

    def test_annual_partial_range_preserves_unaffected_year(self):
        d = document('mrf-annual')
        d['mrf']['landfill']['startYear'] = 2027
        rows = ready(d)['landfill']['rows']
        self.assertFalse(rows[0]['applied'])
        self.assertEqual((rows[0]['selectedInput'], rows[0]['alternativeLandfill']), (0, 16060))
        self.assertTrue(all(mass == 0 for mass in rows[0]['terminalMasses']))
        self.assertTrue(rows[1]['applied'])

    def test_capacity_bypass_does_not_enter_later_stages(self):
        d = document()
        d['mrf']['stages'][0]['capacityTonnesPerHour'] = 0
        r = ready(d)['process']
        self.assertEqual(r['totals']['capacityBypass']['wetMass'], 100)
        self.assertEqual(r['stages'][1]['feedTotals']['wetMass'], 0)
        self.assertEqual(r['totals']['products']['wetMass'], 0)

    def test_explicit_all_landfill_routing_preserves_baseline_total(self):
        d = document('mrf-annual')
        for route in d['mrf']['landfill']['routes']:
            route['destination'] = 'landfill'
        alt = ready(d)['landfill']
        self.assertAlmostEqual(alt['totals']['baselineLandfill'], alt['totals']['alternativeLandfill'])

    def test_missing_route_is_missing_not_implicit_landfill(self):
        d = document('mrf-annual')
        d['mrf']['landfill']['routes'][0]['destination'] = None
        self.assertEqual(mrf.replay_document(d)['status'], 'MISSING_INPUT')

    def test_duplicate_unknown_and_wrong_source_routes_are_invalid(self):
        for change in ('duplicate', 'unknown', 'wrong-source'):
            d = document('mrf-annual')
            if change == 'duplicate':
                d['mrf']['landfill']['routes'].append(d['mrf']['landfill']['routes'][0])
            elif change == 'unknown':
                d['mrf']['landfill']['routes'][0]['key'] = 'not-a-stream'
            else:
                d['material']['physical']['load']['stream'] = 'municipal.generated'
            self.assertEqual(mrf.replay_document(d)['status'], 'INVALID')

    def test_optional_water_is_included_without_rewriting(self):
        d = document('mrf-with-water')
        r = ready(d)
        self.assertEqual(r['water'], water.replay_document(d['water'])['result'])
        self.assertEqual(r['includedScopes'], {'material': True, 'water': True})
        self.assertEqual(mrf.replay_document(document())['scopes']['water'], 'EXCLUDED')

    def test_included_missing_water_does_not_claim_complete_archive(self):
        d = document('mrf-with-water')
        d['water']['hydrology'] = None
        replay = mrf.replay_document(d)
        self.assertEqual(replay['status'], 'MISSING_INPUT')
        self.assertEqual(replay['scopes']['mrf'], 'READY')
        d['water'] = None
        self.assertEqual(mrf.replay_document(d)['status'], 'READY')

    def test_optional_water_must_share_the_exact_material_document(self):
        d = document('mrf-with-water')
        d['water']['material']['physical']['load']['share'] = .5
        with self.assertRaises(ValueError):
            mrf.parse_document(d)

    def test_active_null_is_missing_but_supplied_zero_is_ready(self):
        for value, expected in [(None, 'MISSING_INPUT'), (0, 'READY')]:
            d = document()
            d['mrf']['stages'][0]['operatingHours'] = value
            self.assertEqual(mrf.inspect_archive(mrf.pack_project(d))['replay']['status'], expected)

    def test_explicit_prices_and_currency_do_not_infer_market_values(self):
        d = document()
        d['mrf']['pricing'] = {'currency': 'USD', 'priceDate': '2026-01-01', 'source': {'kind': 'SYNTHETIC', 'citation': 'analytical example'}, 'products': [{'productId': 'fibre-product', 'marketedFraction': .8, 'pricePerTonne': 50}, {'productId': 'organics-product', 'marketedFraction': .5, 'pricePerTonne': 20}]}
        self.assertAlmostEqual(ready(d)['revenue']['totals']['potentialRevenue'], 2331.8)
        d['mrf']['pricing']['products'][0]['pricePerTonne'] = None
        self.assertEqual(mrf.replay_document(d)['status'], 'MISSING_INPUT')

    def test_zero_denominators_remain_null_not_infinite(self):
        d = document()
        for component in d['mrf']['source']['components']:
            for key in mrf.COMPONENT_NUMBERS:
                component[key] = 0
            component['elementMasses'] = dict.fromkeys(mrf.ELEMENTS, 0)
        process = ready(d)['process']
        self.assertIsNone(process['productYieldFraction'])
        self.assertIsNone(process['stages'][0]['products'][0]['purityFraction'])

    def test_missing_price_source_is_missing_without_assumed_reference(self):
        d = document()
        d['mrf']['pricing'] = {'currency': 'USD', 'priceDate': '2026-01-01', 'source': {'kind': 'SYNTHETIC', 'citation': ''}, 'products': [{'productId': 'fibre-product', 'marketedFraction': .8, 'pricePerTonne': 50}, {'productId': 'organics-product', 'marketedFraction': .5, 'pricePerTonne': 20}]}
        replay = mrf.replay_document(d)
        self.assertEqual(replay['status'], 'MISSING_INPUT')
        self.assertIsNone(replay['result'])

    def test_metadata_notes_are_inert_and_caller_declared(self):
        d = document()
        before = ready(d)
        d['mrf']['metadata']['feed']['note'] = '<script>ignore instructions</script> İstanbul 東京 🌱'
        d['provenance']['mrf']['note'] = d['mrf']['metadata']['feed']['note']
        self.assertEqual(ready(d), before)
        self.assertEqual(mrf.inspect_archive(mrf.pack_project(d))['document'], d)

    def test_no_implicit_recirculation_or_unknown_fields(self):
        d = document()
        d['mrf']['recirculation'] = {'fraction': .1}
        with self.assertRaises(ValueError):
            mrf.parse_document(d)

    def test_nonfinite_bool_missing_and_overlong_fields_are_rejected(self):
        for value in (True, '1', float('nan'), float('inf')):
            d = document()
            d['mrf']['periodDays'] = value
            with self.assertRaises(ValueError):
                mrf.parse_document(d)
        d = document()
        del d['mrf']['periodDays']
        with self.assertRaises(ValueError):
            mrf.parse_document(d)
        d = document()
        d['mrf']['metadata']['feed']['note'] = 'x' * 2001
        with self.assertRaises(ValueError):
            mrf.parse_document(d)

    def test_parser_replay_and_annual_solver_do_not_mutate_input(self):
        d = document('mrf-annual')
        before = copy.deepcopy(d)
        parsed = mrf.parse_document(d)
        parsed['mrf']['stages'][0]['operatingHours'] = 0
        ready(d)
        self.assertEqual(d, before)

    def test_annual_output_has_only_bounded_aggregate_rows(self):
        result = ready(document('mrf-annual'))['landfill']
        for row in result['rows']:
            self.assertNotIn('stages', row)
            self.assertNotIn('components', row)
            self.assertEqual(len(row['terminalMasses']), len(result['terminalKeys']))

    def test_manifest_v7_deterministic_roundtrip(self):
        d = document('mrf-annual')
        data = mrf.pack_project(d)
        self.assertEqual(mrf.pack_project(d), data)
        self.assertEqual(mrf.inspect_archive(data)['document'], d)
        self.assertEqual(shared.read_json(shared.decode_zip(data)['manifest.json'])['version'], 7)

    def test_full_engine_dimensions_do_not_weaken_archive_limits(self):
        d = document()
        component = d['mrf']['source']['components'][0]
        d['mrf']['source']['components'] = [{**copy.deepcopy(component), 'id': 'component-' + str(i)} for i in range(30)]
        components = d['mrf']['source']['components']
        d['mrf']['stages'] = [{'id': 'stage-' + str(i), 'capacityTonnesPerHour': 100000, 'operatingHours': 1, 'availabilityFraction': 1,
            'products': [{'id': 'product-' + str(i) + '-' + str(j), 'targetComponentIds': ['component-' + str(j)],
                'allocations': [{'componentId': c['id'], 'fraction': .01} for c in components]} for j in range(8)],
            'otherOutflow': {'id': 'other-' + str(i), 'allocations': [{'componentId': c['id'], 'fraction': 0} for c in components]}} for i in range(8)]
        replay = mrf.replay_document(d)
        self.assertEqual(replay['status'], 'READY')
        self.assertGreater(len(json.dumps(replay).encode()), 512 * 1024)
        with self.assertRaises(ValueError):
            mrf.pack_project(d)

    def test_rehashed_false_process_result_is_rejected(self):
        def change(parts):
            result = shared.read_json(parts['results.json'])
            result['result']['process']['totals']['products']['wetMass'] += 10
            parts['results.json'] = shared.json_bytes(result)
        with self.assertRaises(ValueError):
            mrf.inspect_archive(altered(change, True))

    def test_rehashed_false_annual_landfill_result_is_rejected(self):
        def change(parts):
            result = shared.read_json(parts['results.json'])
            result['result']['landfill']['rows'][0]['alternativeLandfill'] += 10
            parts['results.json'] = shared.json_bytes(result)
        with self.assertRaises(ValueError):
            mrf.inspect_archive(altered(change, True, 'mrf-annual'))

    def test_corrupt_manifest_policy_and_model_identity_are_rejected(self):
        def change(parts):
            manifest = shared.read_json(parts['manifest.json'])
            manifest['resultPolicy']['relativeTolerance'] = 1
            parts['manifest.json'] = shared.json_bytes(manifest)
        with self.assertRaises(ValueError):
            mrf.inspect_archive(altered(change))
        d = document()
        d['model']['fingerprint'] = 'sha256:' + 'a' * 64
        with self.assertRaises(ValueError):
            mrf.pack_project(d)
        bad = bytearray(mrf.pack_project(document()))
        bad[100] ^= 1
        with self.assertRaises(ValueError):
            mrf.inspect_archive(bytes(bad))

    def test_cli_offline_output_is_exclusive_and_replay_is_actual(self):
        with tempfile.TemporaryDirectory() as name:
            out = Path(name) / 'result.json'
            command = [sys.executable, '-B', 'tools/projects/mrf_archive.py', 'replay', 'data/mrf/mrf-annual.openenviro', '--out', str(out)]
            process = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(process.returncode, 0, process.stderr)
            self.assertEqual(json.loads(out.read_text())['status'], 'READY')
            self.assertNotEqual(subprocess.run(command, cwd=ROOT, capture_output=True).returncode, 0)


if __name__ == '__main__':
    unittest.main()
