"""python3 -m unittest tests/test_sync_solar_citywide.py — contract checks on a tiny synthetic citywide export in a temp folder."""
import copy
import hashlib
import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('sync_solar_citywide', Path(__file__).resolve().parents[1] / 'scripts/sync-solar-citywide.py')
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

PNG = b'\x89PNG\r\n\x1a\n' + b'\x00' * 8
WEBP = b'RIFF\x00\x00\x00\x00WEBP'
SQUARE = {'type': 'Polygon', 'coordinates': [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]}
SHA = '3dbaa0c83c8fcc152af2fc3546cbfc2dfafaaf8f9cf8508ab94bfe7cc5e6c3b0'
URL = 'https://imagery.example/export?f=image&bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png24&layers=show:3'
# Building b2 straddles CTR and STH: counted in CTR (larger roof), PV split by where its pixels lie.
SUMMARY = {
    'scope': 'citywide', 'status': 'complete', 'period': '2018', 'definition': 'Model-predicted PV / observed roof',
    'imagery': {'label': 'Philadelphia aerial imagery 2018', 'resolution_m': 0.1524, 'tile_url': URL},
    'model': {'architecture': 'U-Net', 'threshold': 0.97, 'checkpoint_sha256': SHA},
    'roof_mask': {'rule': 'Footprint ∩ roof class'},
    'totals': {'areas': 2, 'mapped_km2': 2.0, 'buildings': 3, 'roof_m2': 300.0, 'pv_m2': 6.0, 'coverage': 0.02, 'pv_buildings': 2, 'candidate_buildings': 2},
    'processing': {'total_blocks': 2, 'completed_blocks': 2, 'valid_rgb_roof_fraction': 0.99},
    'assessment': {'status': 'citywide_prediction', 'coverage_ready': False, 'title': 'Citywide model output', 'message': 'm'},
    'tiles': {'bounds': [-75.3, 39.8, -74.9, 40.2], 'rgb': {'minzoom': 15, 'maxzoom': 20, 'url': URL},
              'roofs': {'url': '../solar-footprints/tiles/{z}/{x}/{y}.pbf', 'minzoom': 14, 'maxzoom': 15, 'source_layer': 'buildings'}},
    'sources': [],
    'roof_lookup': {'template': 'roof_counts/{bucket}.json', 'buckets': 4, 'pixel_area_m2': 0.5},
}
ROOFS = {'b1': 200, 'b2': 240, 'b3': 160}  # pixels × 0.5 m² = 100 + 120 + 80 m²
AREAS = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': 'CTR', 'name': 'Central', 'area_km2': 1.0, 'buildings': 2, 'roof_m2': 200.0, 'pv_m2': 4.0, 'coverage': 0.02, 'pv_buildings': 2, 'candidate_buildings': 2, 'label': [-75.16, 39.95]}},
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': 'STH', 'name': 'South', 'area_km2': 1.0, 'buildings': 1, 'roof_m2': 100.0, 'pv_m2': 2.0, 'coverage': 0.02, 'pv_buildings': 0, 'candidate_buildings': 0, 'label': [-75.17, 39.92]}},
]}


def detection(bid, area, roof, pv, parts):
    return {'type': 'Feature', 'geometry': {'type': 'MultiPolygon', 'coordinates': [SQUARE['coordinates']]},
            'properties': {'id': bid[1:], 'building_id': bid, 'area_id': area, 'area': 'Central', 'roof_m2': roof, 'pv_m2': pv, 'coverage': pv / roof, 'center': [-75.16, 39.95],
                           'district_parts': parts}}


DETECTIONS = {'type': 'FeatureCollection', 'features': [
    detection('b1', 'CTR', 100.0, 2.0, [{'area_id': 'CTR', 'pv_m2': 2.0, 'roof_m2': 100.0}]),
    detection('b2', 'CTR', 120.0, 4.0, [{'area_id': 'CTR', 'pv_m2': 2.0, 'roof_m2': 70.0}, {'area_id': 'STH', 'pv_m2': 2.0, 'roof_m2': 50.0}]),
]}
CANDIDATES = {'selection': 'Every core with predicted PV.', 'chips': [
    {'id': 'c1', 'pv_pixels': 1, 'pv_m2': 2.0, 'center': [-75.16, 39.95], 'area_id': 'CTR', 'rgb': 'candidates/c1/rgb.webp', 'prediction': 'candidates/c1/prediction.png'},
    {'id': 'c2', 'pv_pixels': 1, 'pv_m2': 4.0, 'center': [-75.17, 39.92], 'area_id': 'STH', 'rgb': 'candidates/c2/rgb.webp', 'prediction': 'candidates/c2/prediction.png'},
]}
GRID = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': '1_1', 'city_km2': 1.0, 'roof_m2': 300.0, 'pv_m2': 6.0, 'coverage': 0.02, 'status': 'inferred'}},
    {'type': 'Feature', 'geometry': SQUARE, 'properties': {'id': '1_2', 'city_km2': 1.0, 'roof_m2': 0.0, 'pv_m2': 0.0, 'coverage': None, 'status': 'no_reference_roof'}},
]}
EVALUATION = {'queens': {'test': {'iou': 0.21, 'precision': 0.86, 'recall': 0.22, 'confusion': [[90, 1], [7, 2]], 'pixels': 100}},
              'philadelphia_transfer': {'reference': 'AI visual labels', 'pooled': {'iou': 0.0, 'precision': None, 'recall': 0.0}, 'sites': []}}


def points(fc):
    return {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': f['properties']['center']}, 'properties': f['properties']} for f in fc['features']]}


def export(root, **overrides):
    files = {'summary.json': SUMMARY, 'areas.geojson': AREAS, 'detections.geojson': DETECTIONS, 'detection_points.geojson': points(DETECTIONS),
             'candidates.json': CANDIDATES, 'evaluation.json': EVALUATION, 'provenance.json': {'files': {}}, 'grid.geojson': GRID}
    files.update(overrides)
    for name, value in files.items():
        if value is not None:
            (root / name).write_text(json.dumps(value))
    (root / 'areas.csv').write_text('id,coverage\nCTR,0.02\nSTH,0.02\n')
    (root / 'buildings.csv').write_text('objectid,building_id,area_id,roof_m2,pv_m2\n1,b1,CTR,100,2\n2,b2,CTR,120,4\n3,b3,STH,80,0\n')
    for c in ['c1', 'c2']:
        (root / f'candidates/{c}').mkdir(parents=True, exist_ok=True)
        (root / f'candidates/{c}/rgb.webp').write_bytes(WEBP)
        (root / f'candidates/{c}/prediction.png').write_bytes(PNG)
    (root / 'gallery').mkdir(exist_ok=True)
    write_roofs(root, ROOFS)


def write_roofs(root, roofs, buckets=4):
    (root / 'roof_counts').mkdir(exist_ok=True)
    for i in range(buckets):
        (root / f'roof_counts/{i}.json').write_text(json.dumps({k: v for k, v in roofs.items() if sync.roof_bucket(k, buckets) == i}))


class SyncSolarCitywide(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.source, self.dest = base / 'export', base / 'public/solar-citywide'
        self.source.mkdir()
        self.trial, self.tiles = base / 'trial.json', base / 'buildings.json'
        self.trial.write_text(json.dumps({'model': {'threshold': 0.97, 'checkpoint_sha256': SHA}}))
        self.tiles.write_text(json.dumps({'tiles': {'minzoom': 14, 'maxzoom': 15}}))
        self.checks = {'reference': self.trial, 'roofs': self.tiles}

    def tearDown(self):
        self.tmp.cleanup()

    def problems(self, **overrides):
        export(self.source, **overrides)
        with self.assertRaises(sync.ExportError) as caught:
            sync.validate(self.source, **self.checks)
        return str(caught.exception)

    def test_complete_export_is_copied_and_source_untouched(self):
        export(self.source)
        before = sorted(p.relative_to(self.source) for p in self.source.rglob('*'))
        self.assertEqual(sync.sync(self.source, self.dest, **self.checks), {'chips': 2, 'detections': 2})
        self.assertTrue((self.dest / 'candidates/c2/rgb.webp').is_file())
        self.assertTrue((self.dest / 'grid.geojson').is_file())
        self.assertEqual(before, sorted(p.relative_to(self.source) for p in self.source.rglob('*')))

    def test_grid_is_optional(self):
        export(self.source, **{'grid.geojson': None})
        sync.validate(self.source, **self.checks)

    def test_cross_district_pv_follows_district_parts(self):
        bad = copy.deepcopy(DETECTIONS)
        # Assigning the whole straddling building's PV to its counting district breaks the pixel-space district totals.
        bad['features'][1]['properties']['district_parts'] = [{'area_id': 'CTR', 'pv_m2': 4.0, 'roof_m2': 120.0}]
        message = self.problems(**{'detections.geojson': bad, 'detection_points.geojson': points(bad)})
        self.assertIn('district_parts for CTR', message)
        self.assertIn('district_parts for STH', message)

    def test_parts_must_add_up_to_the_building(self):
        bad = copy.deepcopy(DETECTIONS)
        bad['features'][1]['properties']['district_parts'][1]['pv_m2'] = 1.0
        self.assertIn('invalid feature', self.problems(**{'detections.geojson': bad, 'detection_points.geojson': points(bad)}))

    def test_building_counts_follow_area_id(self):
        bad = copy.deepcopy(AREAS)
        bad['features'][0]['properties'].update(candidate_buildings=1, pv_buildings=1)
        bad['features'][1]['properties'].update(candidate_buildings=1, pv_buildings=1)
        self.assertIn('area_id CTR: 2 buildings', self.problems(**{'areas.geojson': bad}))

    def test_points_must_match_detections(self):
        swapped = points(DETECTIONS)
        swapped['features'].reverse()
        self.assertIn('same order', self.problems(**{'detection_points.geojson': swapped}))

    def test_only_complete_citywide_runs_sync(self):
        message = self.problems(**{'summary.json': dict(SUMMARY, status='running', processing={'total_blocks': 2, 'completed_blocks': 1})})
        self.assertIn('only a complete run', message)
        self.assertIn('completed_blocks must equal total_blocks', message)

    def test_imagery_and_roof_tiles(self):
        bad = copy.deepcopy(SUMMARY)
        bad['tiles']['rgb']['minzoom'] = 10
        bad['tiles']['roofs']['maxzoom'] = 16
        bad['imagery']['tile_url'] = bad['tiles']['rgb']['url'] = 'https://imagery.example/export?bbox=1,2,3,4'
        message = self.problems(**{'summary.json': bad})
        self.assertIn('minzoom ≥ 15', message)
        self.assertIn('must match the solar footprint tiles', message)
        self.assertIn('{bbox-epsg-3857}', message)

    def test_model_must_be_the_frozen_trial_model(self):
        bad = copy.deepcopy(SUMMARY)
        bad['model']['threshold'] = 0.5
        self.assertIn('model.threshold differs', self.problems(**{'summary.json': bad}))

    def test_totals_reconcile(self):
        bad = copy.deepcopy(SUMMARY)
        bad['totals'].update(pv_m2=7.0, coverage=7 / 300)
        message = self.problems(**{'summary.json': bad})
        self.assertIn('areas.geojson pv_m2 sums to 6', message)

    def test_chips_cover_every_pv_pixel(self):
        bad = copy.deepcopy(CANDIDATES)
        bad['chips'].pop()
        self.assertIn('candidates.json pv_m2 sums to 2', self.problems(**{'candidates.json': bad}))
        export(self.source)
        (self.source / 'candidates/c1/rgb.webp').unlink()
        with self.assertRaisesRegex(sync.ExportError, '1 chip image files missing'):
            sync.validate(self.source, **self.checks)

    def test_roof_lookup_buckets_and_totals(self):
        self.assertEqual(sync.roof_bucket('b1', 64), (31 * ord('b') + ord('1')) % 64)
        export(self.source)
        write_roofs(self.source, dict(ROOFS, b3=100))
        with self.assertRaisesRegex(sync.ExportError, 'roof lookup sums to 270'):
            sync.validate(self.source, **self.checks)
        write_roofs(self.source, {'b1': 200, 'b2': 240})
        with self.assertRaisesRegex(sync.ExportError, 'roof lookup has 2 buildings'):
            sync.validate(self.source, **self.checks)
        # A key filed under the wrong bucket would never be found by the page.
        (self.source / 'roof_counts/0.json').write_text(json.dumps({k: v for k, v in ROOFS.items() if sync.roof_bucket(k, 4) != 0}))
        with self.assertRaisesRegex(sync.ExportError, 'wrong bucket'):
            sync.validate(self.source, **self.checks)

    def test_roof_lookup_matches_detections(self):
        export(self.source)
        write_roofs(self.source, {'b1': 240, 'b2': 200, 'b3': 160})
        with self.assertRaisesRegex(sync.ExportError, 'disagrees with detections.geojson roof_m2 for 2 buildings'):
            sync.validate(self.source, **self.checks)

    def test_fixture_cannot_reach_public(self):
        export(self.source, **{'summary.json': dict(SUMMARY, metadata={'fixture': 'UI test only'})})
        with self.assertRaisesRegex(sync.ExportError, 'fixture'):
            sync.sync(self.source, sync.DEST, **self.checks)


CHECKPOINT = b'retrained weights'
NEW_SHA = hashlib.sha256(CHECKPOINT).hexdigest()


def summary_v2(**extra):
    s = copy.deepcopy(SUMMARY)
    s['model'].update(threshold=0.96, checkpoint_sha256=NEW_SHA, checkpoint_path='models/best_unet.pt', model_version='balanced-replay')
    s.update(model_version='balanced-replay', **extra)
    return s


def release(root, **ready):
    """What the v2 backend writes last: provenance over every exported file, then the parent readiness marker."""
    files = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file() and p.name != 'provenance.json'}
    (root / 'provenance.json').write_text(json.dumps({'plan': {'checkpoint_sha256': NEW_SHA, 'threshold': 0.96}, 'files': files, 'verification_sha256': 'v'}))
    files['provenance.json'] = hashlib.sha256((root / 'provenance.json').read_bytes()).hexdigest()
    marker = {'status': 'complete', 'scope': 'citywide', 'model_version': 'balanced-replay', 'checkpoint_sha256': NEW_SHA, 'checkpoint_path': 'models/best_unet.pt',
              'threshold': 0.96, 'total_blocks': 2, 'completed_blocks': 2, 'verification_sha256': 'v', 'files': files}
    marker.update(ready)
    (root.parent / 'analysis_ready.json').write_text(json.dumps(marker))


class SyncSolarCitywideV2(unittest.TestCase):
    """A retrained model is checked against its own run, not the frozen trial; v1 keeps the trial check."""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        base = Path(self.tmp.name)
        self.source, self.project = base / 'run/export', base / 'project'
        self.source.mkdir(parents=True)
        (self.project / 'models').mkdir(parents=True)
        (self.project / 'models/best_unet.pt').write_bytes(CHECKPOINT)
        trial, tiles = base / 'trial.json', base / 'buildings.json'
        trial.write_text(json.dumps({'model': {'threshold': 0.97, 'checkpoint_sha256': SHA}}))
        tiles.write_text(json.dumps({'tiles': {'minzoom': 14, 'maxzoom': 15}}))
        self.checks = {'reference': trial, 'roofs': tiles, 'project': self.project, 'previous': None, 'retraining': None}

    def tearDown(self):
        self.tmp.cleanup()

    def build(self, ready=None, **overrides):
        evaluation = {'schema_version': 2, 'checkpoint_sha256': NEW_SHA, 'queens': EVALUATION['queens']}
        export(self.source, **{'summary.json': summary_v2(), 'evaluation.json': evaluation, **overrides})
        shutil.rmtree(self.source / 'gallery')  # optional for v2
        release(self.source, **(ready or {}))

    def fails(self, pattern, **checks):
        with self.assertRaisesRegex(sync.ExportError, pattern):
            sync.validate(self.source, **{**self.checks, **checks})

    def test_new_checkpoint_passes_on_its_own_release(self):
        self.build()
        self.assertEqual(sync.model_version(summary_v2()), 2)
        self.assertEqual(sync.validate(self.source, **self.checks), {'chips': 2, 'detections': 2})

    def test_release_marker_is_required_and_must_agree(self):
        self.build()
        (self.source.parent / 'analysis_ready.json').unlink()
        self.fails('readiness marker')
        self.build(ready={'threshold': 0.97})
        self.fails('analysis_ready.threshold')
        self.build(ready={'completed_blocks': 1})
        self.fails('analysis_ready blocks')

    def test_checkpoint_file_must_match(self):
        self.build()
        (self.project / 'models/best_unet.pt').write_bytes(b'other weights')
        self.fails('does not hash')

    def test_files_changed_after_release_are_refused(self):
        self.build()
        (self.source / 'areas.csv').write_text('changed')
        self.fails('differ from analysis_ready')

    def test_v1_transfer_check_cannot_ride_along(self):
        self.build(**{'evaluation.json': {'checkpoint_sha256': NEW_SHA, **EVALUATION}})
        self.fails('eleven-site transfer')

    def test_observed_roof_and_previous_must_match_published_v1(self):
        v1 = Path(self.tmp.name) / 'v1'
        v1.mkdir()
        (v1 / 'summary.json').write_text(json.dumps({'model': {'checkpoint_sha256': SHA}, 'totals': SUMMARY['totals']}))
        self.build(**{'summary.json': summary_v2(previous={'checkpoint_sha256': SHA, 'totals': {'pv_m2': 6.0}})})
        sync.validate(self.source, **{**self.checks, 'previous': v1})
        (v1 / 'summary.json').write_text(json.dumps({'model': {'checkpoint_sha256': SHA}, 'totals': {**SUMMARY['totals'], 'roof_m2': 301.0, 'pv_m2': 5.0}}))
        with self.assertRaises(sync.ExportError) as caught:
            sync.validate(self.source, **{**self.checks, 'previous': v1})
        self.assertIn('observed roof must be unchanged', str(caught.exception))
        self.assertIn('previous.totals differ', str(caught.exception))

    def test_v2_never_overwrites_the_v1_folder(self):
        self.build()
        with self.assertRaisesRegex(sync.ExportError, 'belongs in'):
            sync.sync(self.source, sync.DEST, **self.checks)


if __name__ == '__main__':
    unittest.main()
