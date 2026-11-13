"""python3 -m unittest tests/test_sync_building_energy.py"""
import gzip
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('sync', Path(__file__).resolve().parents[1] / 'scripts/sync-building-energy.py')
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

SUMMARY = {
    'period': '2017–2018',
    'classes': [{'code': 1, 'id': 'multifamily', 'label': 'Multifamily', 'eui_ref': 180, 'storey_m': 3.0},
                {'code': 4, 'id': 'other', 'label': 'Other building', 'eui_ref': None, 'storey_m': None}],
    'city': {'buildings': 10, 'modeled_buildings': 4, 'gfa_m2': 1000, 'energy_gwh': 1.2, 'by_class': []},
    'breaks': {'e': [10, 50, 100, 500], 'eui': [100, 150, 200, 300]},
    'tiles': {'minzoom': 14, 'maxzoom': 15, 'bounds': [-75.28, 39.86, -74.95, 40.14]},
    'sources': [],
}


def export(root, tile=b'\x1a\x05plain', **overrides):
    files = {'summary.json': SUMMARY, 'districts.json': [{'id': 'CTR', 'buildings': 10, 'modeled_buildings': 4, 'energy_gwh': 1.2, 'energy_gwh_km2': 3.1}], 'evaluation.json': {}}
    files.update(overrides)
    for name, value in files.items():
        if value is not None:
            (root / name).write_text(json.dumps(value))
    (root / 'buildings.csv').write_text('id,e\n1,2\n')
    (root / 'tiles/14/4824').mkdir(parents=True)
    (root / 'tiles/14/4824/6158.pbf').write_bytes(tile)


class SyncBuildingEnergy(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.source = Path(self.tmp.name) / 'outputs'
        self.dest = Path(self.tmp.name) / 'public/buildings-3d'
        self.source.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def test_complete_export_is_copied_and_source_untouched(self):
        export(self.source)
        before = sorted(p.relative_to(self.source) for p in self.source.rglob('*'))
        self.assertEqual(sync.main(['--source', str(self.source), '--dest', str(self.dest)]), 0)
        self.assertTrue((self.dest / 'tiles/14/4824/6158.pbf').is_file())
        self.assertEqual(json.loads((self.dest / 'summary.json').read_text())['classes'][1]['eui_ref'], None)
        self.assertEqual(before, sorted(p.relative_to(self.source) for p in self.source.rglob('*')))

    def test_check_mode_does_not_copy(self):
        export(self.source)
        self.assertEqual(sync.main(['--check', '--source', str(self.source), '--dest', str(self.dest)]), 0)
        self.assertFalse(self.dest.exists())

    def test_missing_file_fails_without_touching_dest(self):
        export(self.source, **{'evaluation.json': None})
        self.dest.mkdir(parents=True)
        (self.dest / 'keep.txt').write_text('previous sync')
        self.assertEqual(sync.main(['--source', str(self.source), '--dest', str(self.dest)]), 1)
        self.assertTrue((self.dest / 'keep.txt').is_file())

    def test_compressed_tiles_are_rejected(self):
        export(self.source, tile=gzip.compress(b'tile'))
        with self.assertRaisesRegex(sync.ExportError, 'gzip'):
            sync.validate(self.source)

    def test_contract_errors_are_listed(self):
        bad = dict(SUMMARY, breaks={'e': [5, 1], 'eui': [1]}, classes=[{'code': 0, 'label': 'Background'}])
        export(self.source, **{'summary.json': bad})
        with self.assertRaises(sync.ExportError) as caught:
            sync.validate(self.source)
        message = str(caught.exception)
        self.assertIn('breaks.e', message)
        self.assertIn('code must be an integer from 1', message)

    def test_fixture_cannot_reach_public(self):
        export(self.source, **{'summary.json': dict(SUMMARY, metadata={'fixture': 'UI test only'})})
        with self.assertRaisesRegex(sync.ExportError, 'fixture'):
            sync.sync(self.source, sync.DEST)
        self.assertEqual(sync.main(['--source', str(self.source), '--dest', str(self.dest)]), 0)

    def test_districts_may_be_wrapped(self):
        export(self.source, **{'districts.json': {'districts': [{'id': 'CTR', 'buildings': 1, 'modeled_buildings': 1, 'energy_gwh': 0.1, 'energy_gwh_km2': 0.2}]}})
        self.assertEqual(sync.validate(self.source), 1)


if __name__ == '__main__':
    unittest.main()
