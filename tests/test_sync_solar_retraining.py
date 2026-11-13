"""python3 -m unittest tests/test_sync_solar_retraining.py — contract checks on a tiny synthetic retraining comparison in a temp folder."""
import copy
import hashlib
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('sync_solar_retraining', Path(__file__).resolve().parents[1] / 'scripts/sync-solar-retraining.py')
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)

PNG = b'\x89PNG\r\n\x1a\n' + b'\x00' * 8
WEBP = b'RIFF\x00\x00\x00\x00WEBP'
NEW, OLD = 'e' * 64, 'b' * 64
AREA = 0.5


def chip(rank, cid, cls, source, split, annotated=True, old=4, new=0, excluded=False):
    return {'rank': rank, 'id': cid, 'split': split, 'class_name': cls, 'reason': 'panel_array' if cls == 'pv_visible' else 'blue_cover',
            'human_object_reviewed': source == 'user', 'review_source': source, 'pixel_annotated': annotated, 'excluded_from_training': excluded,
            'original_pixels': old, 'new_pixels': new, 'old_m2': old * AREA, 'new_m2': new * AREA, 'center': [-75.16, 39.95], 'building_ids': ['b1'],
            'rgb': f'chips/{cid}/rgb.webp', 'baseline': f'chips/{cid}/baseline.png', 'retrained': f'chips/{cid}/retrained.png'}


CHIPS = [chip(1, 'c1', 'non_pv_visible', 'ai', 'train'), chip(2, 'c2', 'pv_visible', 'user', 'train', new=6),
         chip(3, 'c3', 'uncertain', 'user', 'test', annotated=False, old=1, excluded=True), chip(4, 'c4', 'non_pv_visible', 'ai', 'test')]
COUNTS = {'pv_visible': 1, 'non_pv_visible': 2, 'uncertain': 1}
MODEL = {'checkpoint_sha256': NEW, 'threshold': 0.96, 'selected_epoch': 16, 'review_inventory': {'pv': 1, 'non_pv': 2, 'uncertain': 1}}
SUMMARY = {'schema_version': 1, 'status': 'complete', 'scope': 'retraining_comparison', 'model': MODEL, 'counts': COUNTS, 'user_reviewed': 2,
           'selection': 's', 'review_scope': 'r', 'evaluation_scope': 'e', 'training': 't', 'excluded_uncertain_rank': 3, 'user_confirmed_positive_rank': 2}


def metrics(tp, fp, fn, tn=100):
    return {'iou': tp / (tp + fp + fn), 'precision': tp / (tp + fp), 'recall': tp / (tp + fn), 'tp': tp, 'fp': fp, 'fn': fn, 'tn': tn}


def run(sha, thr, m):
    return {'checkpoint_sha256': sha, 'threshold': thr, 'queens_fixed_benchmark': m,
            'local': {s: {'chips': n, 'groups': n, 'metrics': m} for s, n in (('train', 3), ('valid', 2), ('test', 2))}}


EVALUATION = {'baseline': run(OLD, 0.97, metrics(1, 1, 9)), 'retrained': run(NEW, 0.96, metrics(5, 1, 5)), 'interpretation': 'Annotated pixels only.'}
ERRORS = {'all_reviewed_non_pv': {'cores': 2, 'original_false_positive_pixels': 8, 'retained_original_false_positive_pixels': 0, 'removed_fraction': 1.0, 'whole_core_new_prediction_m2': 0.0, 'cores_still_predicted_ge_1m2': 0},
          'local_test_non_pv': {'cores': 1, 'original_false_positive_pixels': 4, 'retained_original_false_positive_pixels': 1, 'removed_fraction': 0.75, 'whole_core_new_prediction_m2': 0.5, 'cores_still_predicted_ge_1m2': 0}}
PROTOCOL = {'all_candidate_cores': 4, 'pv_object_cores': 1, 'non_pv_object_cores': 2, 'uncertain_excluded': 1, 'newly_pixel_annotated_positive_cores': 1, 'positive_object_only_cores': 0,
            'summary': [{'split': s, 'chips': n, 'groups': n} for s, n in (('train', 3), ('valid', 2), ('test', 2))]}


def export(root, ready=None, **overrides):
    docs = {'summary.json': SUMMARY, 'review.json': {'schema_version': 1, 'selection': 's', 'chips': CHIPS}, 'evaluation.json': EVALUATION,
            'error_reduction.json': ERRORS, 'model_manifest.json': MODEL, 'annotation_protocol.json': PROTOCOL}
    docs.update(overrides)
    for name, value in docs.items():
        (root / name).write_text(json.dumps(value))
    chips = docs['review.json']['chips']
    (root / 'candidate_comparison.csv').write_text('rank,id\n' + ''.join(f'{x["rank"]},{x["id"]}\n' for x in chips))
    for x in chips:
        (root / f'chips/{x["id"]}').mkdir(parents=True, exist_ok=True)
        (root / x['rgb']).write_bytes(WEBP)
        (root / x['baseline']).write_bytes(PNG + x['id'].encode())
        (root / x['retrained']).write_bytes(PNG)
    files = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}
    marker = {'status': 'complete', 'scope': 'retraining_comparison', 'checkpoint_sha256': NEW, 'candidate_cores': len(chips), 'counts': COUNTS, 'files': files}
    marker.update(ready or {})
    (root / 'analysis_ready.json').write_text(json.dumps(marker))


class RetrainingSync(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.src = Path(self.tmp.name) / 'export'
        self.src.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def fails(self, pattern, **kwargs):
        with self.assertRaisesRegex(sync.ExportError, pattern):
            sync.validate(self.src, **kwargs)

    def test_valid_export_syncs_every_listed_file(self):
        export(self.src)
        self.assertEqual(sync.validate(self.src, v1=None), {'chips': 4, 'files': 20, 'user': 2})
        dest = Path(self.tmp.name) / 'public/solar-retraining'
        sync.sync(self.src, dest, v1=None)
        self.assertTrue((dest / 'chips/c3/retrained.png').is_file() and (dest / 'analysis_ready.json').is_file())

    def test_changed_or_unlisted_files_are_refused(self):
        export(self.src)
        (self.src / 'chips/c1/retrained.png').write_bytes(PNG + b'x')
        self.fails('differ from analysis_ready', v1=None)
        export(self.src)
        (self.src / 'notes.txt').write_text('x')
        self.fails('not listed', v1=None)

    def test_only_a_complete_marker_for_this_scope(self):
        export(self.src, ready={'status': 'running'})
        self.fails('only a complete export', v1=None)
        export(self.src, ready={'scope': 'citywide'})
        self.fails('retraining_comparison', v1=None)

    def test_original_ranks_must_be_kept(self):
        chips = copy.deepcopy(CHIPS)
        chips[1]['rank'], chips[2]['rank'] = 3, 2
        export(self.src, **{'review.json': {'chips': chips}})
        self.fails('ranks must run', v1=None)

    def test_review_source_and_excluded_rank_must_agree(self):
        export(self.src, **{'summary.json': {**SUMMARY, 'user_reviewed': 1}})
        self.fails('user_reviewed', v1=None)
        export(self.src, **{'summary.json': {**SUMMARY, 'excluded_uncertain_rank': 4}})
        self.fails('excluded_uncertain_rank', v1=None)
        chips = copy.deepcopy(CHIPS)
        chips[0]['human_object_reviewed'] = True  # an AI-reviewed object cannot claim a human review
        export(self.src, **{'review.json': {'chips': chips}})
        self.fails('invalid chips', v1=None)

    def test_ai_wording_is_kept_apart_from_the_current_note(self):
        chips = copy.deepcopy(CHIPS)
        chips[0].update(note='Blue tarp.', original_ai_note='Blue tarp.')
        chips[1].update(note='Confirmed as PV by the user.', original_ai_note='Identity unresolved.')
        export(self.src, **{'review.json': {'chips': chips}})
        self.assertEqual(sync.validate(self.src, v1=None)['chips'], 4)
        chips[0]['note'] = 'Rewritten.'  # an AI-reviewed object has no later decision to differ from
        export(self.src, **{'review.json': {'chips': chips}})
        self.fails('invalid chips', v1=None)

    def test_areas_must_follow_pixel_counts(self):
        chips = copy.deepcopy(CHIPS)
        chips[1]['new_m2'] = 9.0
        export(self.src, **{'review.json': {'chips': chips}})
        self.fails('invalid chips', v1=None)

    def test_metrics_must_match_their_counts(self):
        ev = copy.deepcopy(EVALUATION)
        ev['retrained']['local']['test']['metrics']['recall'] = 0.9
        export(self.src, **{'evaluation.json': ev})
        self.fails('match tp/fp/fn', v1=None)
        ev = copy.deepcopy(EVALUATION)
        ev['retrained']['checkpoint_sha256'] = 'f' * 64
        export(self.src, **{'evaluation.json': ev})
        self.fails('differ from summary.model', v1=None)

    def test_error_reduction_counts_follow_review(self):
        export(self.src, **{'error_reduction.json': {**ERRORS, 'local_test_non_pv': {**ERRORS['local_test_non_pv'], 'cores': 2}}})
        self.fails('local_test_non_pv.cores', v1=None)

    def test_baseline_must_be_the_published_map_model(self):
        export(self.src)
        v1 = Path(self.tmp.name) / 'v1'
        (v1 / 'candidates').mkdir(parents=True)
        cand = [{'id': x['id'], 'pv_m2': x['old_m2'], 'prediction': f'candidates/{x["id"]}.png'} for x in CHIPS]
        for x in CHIPS:
            (v1 / f'candidates/{x["id"]}.png').write_bytes(PNG + x['id'].encode())
        (v1 / 'candidates.json').write_text(json.dumps({'chips': cand}))
        (v1 / 'summary.json').write_text(json.dumps({'model': {'checkpoint_sha256': OLD, 'threshold': 0.97}}))
        self.assertEqual(sync.validate(self.src, v1=v1)['chips'], 4)
        (v1 / 'candidates.json').write_text(json.dumps({'chips': [cand[1], cand[0], *cand[2:]]}))
        self.fails('v1 candidates.json order', v1=v1)
        (v1 / 'candidates.json').write_text(json.dumps({'chips': cand}))
        (v1 / 'summary.json').write_text(json.dumps({'model': {'checkpoint_sha256': 'a' * 64, 'threshold': 0.97}}))
        self.fails('published v1 citywide map model', v1=v1)

    def test_fixture_never_reaches_public(self):
        export(self.src, **{'summary.json': {**SUMMARY, 'metadata': {'fixture': True}}})
        with self.assertRaisesRegex(sync.ExportError, 'fixture'):
            sync.sync(self.src, sync.DEST, v1=None)


if __name__ == '__main__':
    unittest.main()
