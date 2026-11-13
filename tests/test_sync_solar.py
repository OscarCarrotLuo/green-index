"""python3 -m unittest tests/test_sync_solar.py — contract checks on a tiny synthetic export in a temp folder."""
import copy
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('sync_solar', Path(__file__).resolve().parents[1] / 'scripts/sync-solar.py')
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

PNG = b'\x89PNG\r\n\x1a\n' + b'\x00' * 8
SQUARE = {'type': 'Polygon', 'coordinates': [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]}
SUMMARY = {
    'period': '2018', 'definition': 'PV area / observed roof area',
    'imagery': {'label': 'Imagery', 'resolution_m': 0.1524},
    'model': {'architecture': 'U-Net', 'pretrained': False, 'threshold': 0.5},
    'roof_mask': {'rule': 'Footprint ∩ roof class'},
    'totals': {'areas': 2, 'mapped_km2': 0.8, 'buildings': 3, 'roof_m2': 300.0, 'pv_m2': 30.0, 'coverage': 0.1, 'pv_buildings': 2},
    'tiles': {'bounds': [-75.3, 39.8, -74.9, 40.2], 'rgb': {'minzoom': 15, 'maxzoom': 16}, 'pv': {'minzoom': 15, 'maxzoom': 16, 'color': '#ff5ca8'}},
    'sources': [],
}
AREAS = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': 'CTR', 'name': 'Central', 'area_km2': 0.4, 'buildings': 2, 'roof_m2': 200.0, 'pv_m2': 25.0, 'coverage': 0.125, 'pv_buildings': 1, 'label': [0.5, 0.5]}},
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': 'STH', 'name': 'South', 'area_km2': 0.4, 'buildings': 1, 'roof_m2': 100.0, 'pv_m2': 5.0, 'coverage': 0.05, 'pv_buildings': 1, 'label': [0.5, 0.5]}},
]}
ROOFS = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': '1', 'roof_m2': 150.0, 'pv_m2': 25.0, 'coverage': 25 / 150, 'area_id': 'CTR', 'area': 'Central'}},
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': '2', 'roof_m2': 50.0, 'pv_m2': 0.0, 'coverage': 0.0, 'area_id': 'CTR', 'area': 'Central'}},
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': '3', 'roof_m2': 100.0, 'pv_m2': 5.0, 'coverage': 0.05, 'area_id': 'STH', 'area': 'South'}},
]}
EVALUATION = {
    'queens': {'split': 'By image', 'blocks': {'train': 24, 'validation': 8, 'test': 8},
               'test': {'tiles': 8, 'pixels': 100, 'iou': 0.5, 'precision': 0.6, 'recall': 0.7, 'f1': 0.65, 'pv_area_bias': -0.1, 'confusion': [[80, 5], [5, 10]]},
               'examples_rule': 'One example per diagnostic category.',
               'examples': [{'id': 'q1', 'label': 'High overlap', 'rgb': 'gallery/q1_rgb.png', 'reference': 'gallery/q1_reference.png', 'prediction': 'gallery/q1_prediction.png', 'iou': 0.5}]},
    'philadelphia_transfer': {'reference': 'AI visual labels', 'pooled': {'iou': 0.4, 'precision': 0.5, 'recall': 0.6},
                              'sites': [{'id': 'phl_02', 'split': 'validation', 'iou': 0.0, 'reference_coverage': 0.0, 'predicted_coverage': 0.01}]},
}


def export(root, **overrides):
    files = {'summary.json': SUMMARY, 'areas.geojson': AREAS, 'roofs.geojson': ROOFS, 'evaluation.json': EVALUATION}
    files.update(overrides)
    for name, value in files.items():
        if value is not None:
            (root / name).write_text(json.dumps(value))
    (root / 'areas.csv').write_text('id,coverage\nCTR,0.125\nSTH,0.05\n')
    for kind in ['rgb', 'pv']:
        for z in (15, 16):
            (root / f'tiles/{kind}/{z}/9500').mkdir(parents=True, exist_ok=True)
            (root / f'tiles/{kind}/{z}/9500/12000.png').write_bytes(PNG)
    (root / 'gallery').mkdir(exist_ok=True)
    for k in ['rgb', 'reference', 'prediction']:
        (root / f'gallery/q1_{k}.png').write_bytes(PNG)


class SyncSolar(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.source = Path(self.tmp.name) / 'outputs'
        self.dest = Path(self.tmp.name) / 'public/solar'
        self.source.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def problems(self, **overrides):
        export(self.source, **overrides)
        with self.assertRaises(sync.ExportError) as caught:
            sync.validate(self.source)
        return str(caught.exception)

    def test_complete_export_is_copied_and_source_untouched(self):
        export(self.source)
        before = sorted(p.relative_to(self.source) for p in self.source.rglob('*'))
        self.assertEqual(sync.main(['--source', str(self.source), '--dest', str(self.dest)]), 0)
        self.assertTrue((self.dest / 'tiles/pv/16/9500/12000.png').is_file())
        self.assertTrue((self.dest / 'gallery/q1_rgb.png').is_file())
        self.assertEqual(before, sorted(p.relative_to(self.source) for p in self.source.rglob('*')))

    def test_check_mode_does_not_copy(self):
        export(self.source)
        self.assertEqual(sync.main(['--check', '--source', str(self.source), '--dest', str(self.dest)]), 0)
        self.assertFalse(self.dest.exists())

    def test_missing_file_fails_without_touching_dest(self):
        export(self.source, **{'roofs.geojson': None})
        self.dest.mkdir(parents=True)
        (self.dest / 'keep.txt').write_text('previous sync')
        self.assertEqual(sync.main(['--source', str(self.source), '--dest', str(self.dest)]), 1)
        self.assertTrue((self.dest / 'keep.txt').is_file())

    def test_totals_must_reconcile_with_areas_and_roofs(self):
        bad = copy.deepcopy(SUMMARY)
        bad['totals'].update(pv_m2=40.0, coverage=40 / 300)
        message = self.problems(**{'summary.json': bad})
        self.assertIn('areas.geojson pv_m2 sums to 30', message)
        self.assertIn('roofs.geojson pv_m2 sums to 30', message)

    def test_coverage_must_equal_pv_over_roof(self):
        bad = copy.deepcopy(AREAS)
        bad['features'][0]['properties']['coverage'] = 0.2
        self.assertIn('CTR: coverage must equal pv_m2 / roof_m2', self.problems(**{'areas.geojson': bad}))

    def test_detection_count_uses_one_square_metre(self):
        bad = copy.deepcopy(SUMMARY)
        bad['totals']['pv_buildings'] = 3
        self.assertIn('roofs with ≥ 1 m² PV', self.problems(**{'summary.json': bad}))

    def test_tile_zooms_must_match_the_summary(self):
        bad = copy.deepcopy(SUMMARY)
        bad['tiles']['pv']['maxzoom'] = 17
        self.assertIn('tiles/pv has no tiles at zoom [17]', self.problems(**{'summary.json': bad}))

    def test_tiles_must_match_their_format(self):
        export(self.source)
        (self.source / 'tiles/rgb/15/9500/12000.png').write_bytes(b'\x1f\x8bgzip')
        with self.assertRaisesRegex(sync.ExportError, 'do not match the png format'):
            sync.validate(self.source)

    def test_examples_and_transfer_reference_are_required(self):
        bad = copy.deepcopy(EVALUATION)
        bad['queens']['examples'][0]['rgb'] = 'gallery/absent.png'
        del bad['philadelphia_transfer']['reference']
        message = self.problems(**{'evaluation.json': bad})
        self.assertIn('rgb file missing', message)
        self.assertIn('reference must name the label source', message)

    def test_roofs_link_to_known_areas(self):
        bad = copy.deepcopy(ROOFS)
        bad['features'][2]['properties']['area_id'] = 'XXX'
        self.assertIn('invalid feature', self.problems(**{'roofs.geojson': bad}))

    def test_each_area_reconciles_with_its_roofs(self):
        bad = copy.deepcopy(ROOFS)
        bad['features'][1]['properties']['area_id'] = 'STH'
        self.assertIn('roofs.geojson for area CTR', self.problems(**{'roofs.geojson': bad}))

    def test_assessment_shape(self):
        ok = dict(SUMMARY, assessment={'status': 'transfer_not_ready', 'coverage_ready': False, 'title': 'Philadelphia transfer: 0% recall', 'message': 'm'})
        export(self.source, **{'summary.json': ok})
        sync.validate(self.source)
        bad = dict(SUMMARY, assessment={'status': 'x', 'coverage_ready': 'no'})
        self.assertIn('summary.assessment', self.problems(**{'summary.json': bad}))

    def test_fixture_cannot_reach_public(self):
        export(self.source, **{'summary.json': dict(SUMMARY, metadata={'fixture': 'UI test only'})})
        with self.assertRaisesRegex(sync.ExportError, 'fixture'):
            sync.sync(self.source, sync.DEST)
        self.assertEqual(sync.main(['--source', str(self.source), '--dest', str(self.dest)]), 0)


if __name__ == '__main__':
    unittest.main()
