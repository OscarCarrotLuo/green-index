"""Copy the solar retraining comparison (408 reviewed v1 detection cores, baseline vs retrained) into the frontend.

Reads ../outputs/solar_retraining/2026-11-09/balanced_replay/web_export and replaces
public/data/philadelphia/solar-retraining. Never writes to the source. This is a review and
evaluation dataset, not a citywide map: the map keeps its own export and readiness marker.
Notes: .impeccable/review/solar-v2/README.md

    python3 scripts/sync-solar-retraining.py            # validate, then copy
    python3 scripts/sync-solar-retraining.py --check    # validate only
    python3 scripts/sync-solar-retraining.py --source DIR --dest DIR
"""
from pathlib import Path
import argparse
import csv
import hashlib
import importlib.util
import json
import math
import re
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'outputs/solar_retraining/2026-11-09/balanced_replay/web_export'
DEST = ROOT / 'public/data/philadelphia/solar-retraining'
AUDIT = ROOT / '.impeccable/review/solar-v2'
CITYWIDE_V1 = ROOT / 'public/data/philadelphia/solar-citywide'
READY = 'analysis_ready.json'
REQUIRED = ['summary.json', 'review.json', 'evaluation.json', 'error_reduction.json', 'model_manifest.json', 'annotation_protocol.json', 'candidate_comparison.csv']
CLASSES = {'pv_visible', 'non_pv_visible', 'uncertain'}
SPLITS = {'train', 'valid', 'test'}
SOURCES = {'user', 'ai'}
IMAGES = ['rgb', 'baseline', 'retrained']
SHA = re.compile(r'^[0-9a-f]{64}$')
PHILADELPHIA = (-75.30, 39.85, -74.94, 40.15)  # generous lng/lat box around the city
SIGNATURES = {'.png': b'\x89PNG\r\n\x1a\n', '.webp': b'RIFF'}

_spec = importlib.util.spec_from_file_location('sync_solar', Path(__file__).with_name('sync-solar.py'))
_trial = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_trial)
ExportError, _num = _trial.ExportError, _trial._num


def _sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _load(path):
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError as error:
        raise ExportError(f'{path.name} is not valid JSON: {error}') from error


def _int(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0


def _same(a, b, tol=1e-9):
    return _num(a) and _num(b) and math.isclose(a, b, rel_tol=tol, abs_tol=tol)


def check_ready(ready, source):
    """The backend's readiness marker: complete, this scope, and every file it lists on disk with the same SHA-256, nothing else."""
    if not isinstance(ready, dict):
        return ['analysis_ready.json must be an object'], {}
    problems = []
    if ready.get('status') != 'complete':
        problems.append(f'analysis_ready.status is {ready.get("status")!r}; only a complete export can be synced')
    if ready.get('scope') != 'retraining_comparison':
        problems.append('analysis_ready.scope must be "retraining_comparison"')
    if not SHA.match(str(ready.get('checkpoint_sha256', ''))):
        problems.append('analysis_ready.checkpoint_sha256 must be a SHA-256')
    files = ready.get('files')
    if not isinstance(files, dict) or not files:
        return problems + ['analysis_ready.files must map every exported file to its SHA-256'], {}
    missing = [f for f in REQUIRED if f not in files]
    if missing:
        problems.append(f'analysis_ready.files does not list {", ".join(missing)}')
    absent, changed = [], []
    for name, digest in files.items():
        path = source / name
        if not path.is_file():
            absent.append(name)
        elif _sha(path) != digest:
            changed.append(name)
    if absent:
        problems.append(f'{len(absent)} listed files are missing (e.g. {absent[0]})')
    if changed:
        problems.append(f'{len(changed)} files differ from analysis_ready SHA-256 (e.g. {changed[0]})')
    extra = sorted(str(p.relative_to(source)) for p in source.rglob('*') if p.is_file() and p.name != READY and str(p.relative_to(source)) not in files)
    if extra:
        problems.append(f'{len(extra)} files are not listed in analysis_ready (e.g. {extra[0]})')
    return problems, files


def check_summary(s, ready, chips):
    problems = []
    if s.get('scope') != 'retraining_comparison' or s.get('status') != 'complete':
        problems.append('summary must have scope "retraining_comparison" and status "complete"')
    model = s.get('model') or {}
    if model.get('checkpoint_sha256') != ready.get('checkpoint_sha256'):
        problems.append('summary.model.checkpoint_sha256 differs from analysis_ready')
    if not (_num(model.get('threshold')) and 0 < model['threshold'] < 1):
        problems.append('summary.model.threshold must be a probability between 0 and 1')
    if not _int(model.get('selected_epoch')):
        problems.append('summary.model.selected_epoch must be a whole number')
    for key in ['selection', 'review_scope', 'evaluation_scope', 'training']:
        if not isinstance(s.get(key), str) or not s[key].strip():
            problems.append(f'summary.{key} must be one sentence of text')
    counts = {c: sum(x.get('class_name') == c for x in chips) for c in CLASSES}
    for where, value in (('summary.counts', s.get('counts')), ('analysis_ready.counts', ready.get('counts'))):
        if value != counts:
            problems.append(f'{where} {value!r} does not match review.json {counts!r}')
    inventory = model.get('review_inventory') or {}
    if inventory and inventory != {'pv': counts['pv_visible'], 'non_pv': counts['non_pv_visible'], 'uncertain': counts['uncertain']}:
        problems.append('summary.model.review_inventory does not match review.json')
    users = sum(x.get('review_source') == 'user' for x in chips)
    if s.get('user_reviewed') != users:
        problems.append(f'summary.user_reviewed is {s.get("user_reviewed")!r}; review.json has {users} user-reviewed objects')
    if ready.get('candidate_cores') != len(chips):
        problems.append(f'analysis_ready.candidate_cores is {ready.get("candidate_cores")!r}; review.json has {len(chips)} chips')
    by_rank = {x.get('rank'): x for x in chips}
    excluded, confirmed = s.get('excluded_uncertain_rank'), s.get('user_confirmed_positive_rank')
    if excluded is not None:
        x = by_rank.get(excluded) or {}
        if not (x.get('class_name') == 'uncertain' and x.get('review_source') == 'user' and x.get('excluded_from_training') is True):
            problems.append(f'summary.excluded_uncertain_rank #{excluded} must be a user-reviewed uncertain object excluded from training')
    if confirmed is not None:
        x = by_rank.get(confirmed) or {}
        if not (x.get('class_name') == 'pv_visible' and x.get('review_source') == 'user'):
            problems.append(f'summary.user_confirmed_positive_rank #{confirmed} must be a user-reviewed PV object')
    if (s.get('metadata') or {}).get('fixture') is not None and not isinstance(s['metadata']['fixture'], bool):
        problems.append('summary.metadata.fixture must be true or false')
    return problems


def check_review(doc, source):
    chips = doc.get('chips') if isinstance(doc, dict) else None
    if not isinstance(chips, list) or not chips:
        return ['review.json must be {"schema_version": 1, "selection": text, "chips": [...]}'], []
    problems, ids, bad, images, area = [], set(), [], 0, None
    if [x.get('rank') for x in chips] != list(range(1, len(chips) + 1)):
        problems.append('review.json ranks must run 1…N in order (the original review ranks)')
    for x in chips:
        cid = x.get('id')
        ok = isinstance(cid, str) and cid and cid not in ids and x.get('class_name') in CLASSES and x.get('review_source') in SOURCES \
            and x.get('split') in SPLITS and isinstance(x.get('pixel_annotated'), bool) and isinstance(x.get('excluded_from_training'), bool) \
            and x.get('human_object_reviewed') is (x.get('review_source') == 'user') and isinstance(x.get('reason'), str) \
            and all(_int(x.get(k)) for k in ('original_pixels', 'new_pixels')) and all(_num(x.get(k)) and x[k] >= 0 for k in ('old_m2', 'new_m2')) \
            and isinstance(x.get('center'), list) and len(x['center']) == 2 and all(_num(v) for v in x['center']) \
            and PHILADELPHIA[0] <= x['center'][0] <= PHILADELPHIA[2] and PHILADELPHIA[1] <= x['center'][1] <= PHILADELPHIA[3] \
            and isinstance(x.get('building_ids'), list)
        # An excluded object carries no pixel labels and is the uncertain one.
        if ok and x['excluded_from_training'] and (x['class_name'] != 'uncertain' or x['pixel_annotated']):
            ok = False
        # `note` states the current judgement; the AI's own wording is kept apart, and for an AI-reviewed object they are the same.
        if ok and 'original_ai_note' in x and not (isinstance(x['original_ai_note'], str) and (x['review_source'] != 'ai' or x.get('note') in (None, x['original_ai_note']))):
            ok = False
        if not ok:
            bad.append(cid)
            continue
        ids.add(cid)
        for count, m2 in (('original_pixels', 'old_m2'), ('new_pixels', 'new_m2')):
            if x[count] > 0:
                area = area or x[m2] / x[count]
                if not _same(x[m2], x[count] * area, 1e-6):
                    bad.append(cid)
            elif x[m2] != 0:
                bad.append(cid)
        for key in IMAGES:
            path = source / str(x.get(key) or '')
            if not (x.get(key) and str(x[key]).startswith(f'chips/{cid}/') and path.is_file() and path.read_bytes()[:8].startswith(SIGNATURES.get(path.suffix, b'?'))):
                images += 1
    if bad:
        problems.append(f'review.json: {len(bad)} invalid chips (e.g. {bad[0]!r})')
    if images:
        problems.append(f'review.json: {images} chip images missing, misplaced or not PNG/WebP')
    return problems, chips


def _metrics_ok(m):
    if not isinstance(m, dict) or not all(_int(m.get(k)) for k in ('tp', 'fp', 'fn', 'tn')):
        return False
    tp, fp, fn = m['tp'], m['fp'], m['fn']
    expected = {'iou': tp / (tp + fp + fn) if tp + fp + fn else None, 'precision': tp / (tp + fp) if tp + fp else None, 'recall': tp / (tp + fn) if tp + fn else None}
    return all((m.get(k) is None and v is None) or (v is not None and _same(m.get(k), v, 1e-9)) for k, v in expected.items())


def check_evaluation(ev, summary, protocol, baseline_sha=None):
    if not isinstance(ev, dict):
        return ['evaluation.json must be an object']
    problems = []
    for name in ('baseline', 'retrained'):
        run = ev.get(name) or {}
        if not SHA.match(str(run.get('checkpoint_sha256', ''))) or not (_num(run.get('threshold')) and 0 < run['threshold'] < 1):
            problems.append(f'evaluation.{name} needs checkpoint_sha256 and threshold')
        for split in sorted(SPLITS):
            part = (run.get('local') or {}).get(split) or {}
            if not (_int(part.get('chips')) and _int(part.get('groups')) and _metrics_ok(part.get('metrics'))):
                problems.append(f'evaluation.{name}.local.{split} needs chips, groups and metrics whose IoU, precision and recall match tp/fp/fn')
        if not _metrics_ok(run.get('queens_fixed_benchmark')):
            problems.append(f'evaluation.{name}.queens_fixed_benchmark metrics must match tp/fp/fn')
    if problems:
        return problems
    model = summary.get('model') or {}
    if ev['retrained']['checkpoint_sha256'] != model.get('checkpoint_sha256') or not _same(ev['retrained']['threshold'], model.get('threshold')):
        problems.append('evaluation.retrained checkpoint/threshold differ from summary.model')
    if ev['baseline']['checkpoint_sha256'] == ev['retrained']['checkpoint_sha256']:
        problems.append('evaluation.baseline and evaluation.retrained use the same checkpoint')
    if baseline_sha and ev['baseline']['checkpoint_sha256'] != baseline_sha.get('checkpoint_sha256'):
        problems.append('evaluation.baseline checkpoint differs from the published v1 citywide map model')
    if baseline_sha and not _same(ev['baseline']['threshold'], baseline_sha.get('threshold'), 1e-6):
        problems.append('evaluation.baseline threshold differs from the published v1 citywide map model')
    for split in sorted(SPLITS):
        b, r = ev['baseline']['local'][split], ev['retrained']['local'][split]
        if (b['chips'], b['groups']) != (r['chips'], r['groups']):
            problems.append(f'evaluation.local.{split}: baseline and retrained score different chips')
        planned = next((x for x in (protocol.get('summary') or []) if x.get('split') == split), None)
        if planned and (planned.get('chips'), planned.get('groups')) != (r['chips'], r['groups']):
            problems.append(f'evaluation.local.{split} chips/groups differ from annotation_protocol.summary')
    if not isinstance(ev.get('interpretation'), str):
        problems.append('evaluation.interpretation must state the scope of these scores')
    return problems


def check_error_reduction(er, chips):
    if not isinstance(er, dict):
        return ['error_reduction.json must be an object']
    problems = []
    expected = {'all_reviewed_non_pv': sum(x['class_name'] == 'non_pv_visible' for x in chips),
                'local_test_non_pv': sum(x['class_name'] == 'non_pv_visible' and x['split'] == 'test' and x['pixel_annotated'] for x in chips)}
    for key, cores in expected.items():
        e = er.get(key) or {}
        if e.get('cores') != cores:
            problems.append(f'error_reduction.{key}.cores is {e.get("cores")!r}; review.json gives {cores}')
            continue
        o, kept = e.get('original_false_positive_pixels'), e.get('retained_original_false_positive_pixels')
        if not (_int(o) and _int(kept) and kept <= o and _int(e.get('cores_still_predicted_ge_1m2')) and _num(e.get('whole_core_new_prediction_m2'))):
            problems.append(f'error_reduction.{key} needs pixel counts, cores still ≥ 1 m² and new prediction m²')
        elif o and not _same(e.get('removed_fraction'), 1 - kept / o, 1e-9):
            problems.append(f'error_reduction.{key}.removed_fraction must equal 1 − retained / original')
    return problems


def check_protocol(p, chips):
    pv = sum(x['class_name'] == 'pv_visible' for x in chips)
    want = {'all_candidate_cores': len(chips), 'pv_object_cores': pv, 'non_pv_object_cores': sum(x['class_name'] == 'non_pv_visible' for x in chips),
            'uncertain_excluded': sum(x['excluded_from_training'] for x in chips)}
    problems = [f'annotation_protocol.{k} is {p.get(k)!r}; review.json gives {v}' for k, v in want.items() if p.get(k) != v]
    traced, only = p.get('newly_pixel_annotated_positive_cores'), p.get('positive_object_only_cores')
    if not (_int(traced) and _int(only) and traced + only == pv):
        problems.append('annotation_protocol positive cores (traced + object-only) must equal the PV objects')
    elif only != sum(x['class_name'] == 'pv_visible' and not x['pixel_annotated'] for x in chips):
        problems.append('annotation_protocol.positive_object_only_cores differs from review.json pixel_annotated')
    return problems


def check_comparison_csv(path, chips):
    with path.open(newline='') as handle:
        rows = list(csv.DictReader(handle))
    if [(int(r.get('rank') or 0), r.get('id')) for r in rows] != [(x['rank'], x['id']) for x in chips]:
        return ['candidate_comparison.csv must list the same ranks and ids as review.json']
    return []


def check_v1(chips, source, v1):
    """The review keeps the published v1 map's detection order, areas and prediction images."""
    if not v1 or not (v1 / 'candidates.json').is_file():
        return []
    old = (_load(v1 / 'candidates.json').get('chips') or [])
    if [c.get('id') for c in old] != [x['id'] for x in chips]:
        return ['review.json ids by rank differ from the published v1 candidates.json order']
    problems = []
    off = [x['rank'] for x, c in zip(chips, old) if not _same(x['old_m2'], c.get('pv_m2'), 1e-9)]
    if off:
        problems.append(f'review.json old_m2 differs from v1 candidates pv_m2 at {len(off)} ranks (e.g. #{off[0]})')
    images = [x['rank'] for x, c in zip(chips, old) if (v1 / str(c.get('prediction'))).is_file() and _sha(source / x['baseline']) != _sha(v1 / c['prediction'])]
    if images:
        problems.append(f'review.json baseline image differs from the v1 prediction at {len(images)} ranks (e.g. #{images[0]})')
    return problems


def validate(source, v1=CITYWIDE_V1):
    if not (source / READY).is_file():
        raise ExportError(f'{source / READY} is missing: the backend writes it only after export and verification succeed')
    ready_problems, files = check_ready(_load(source / READY), source)
    missing = [f for f in REQUIRED if not (source / f).is_file()]
    if missing:
        raise ExportError(f'Missing in {source}: {", ".join(missing)}')
    ready, summary = _load(source / READY), _load(source / 'summary.json')
    review_problems, chips = check_review(_load(source / 'review.json'), source)
    problems = ready_problems + review_problems
    if not review_problems:
        protocol = _load(source / 'annotation_protocol.json')
        v1_model = (_load(v1 / 'summary.json').get('model') or {}) if v1 and (v1 / 'summary.json').is_file() else None
        problems += check_summary(summary, ready, chips)
        if _load(source / 'model_manifest.json') != summary.get('model'):
            problems.append('model_manifest.json differs from summary.model')
        problems += check_evaluation(_load(source / 'evaluation.json'), summary, protocol, v1_model)
        problems += check_error_reduction(_load(source / 'error_reduction.json'), chips)
        problems += check_protocol(protocol, chips)
        problems += check_comparison_csv(source / 'candidate_comparison.csv', chips)
        problems += check_v1(chips, source, v1)
    if problems:
        raise ExportError('Retraining export does not match the contract:\n- ' + '\n- '.join(problems))
    return {'chips': len(chips), 'files': len(files) + 1, 'user': sum(x['review_source'] == 'user' for x in chips)}


def is_fixture(source):
    return bool((_load(source / 'summary.json').get('metadata') or {}).get('fixture'))


def sync(source, dest, audit=None, allow_fixture=False, **checks):
    counts = validate(source, **checks)
    if is_fixture(source) and dest.resolve() == DEST.resolve() and not allow_fixture:
        raise ExportError('summary.metadata.fixture is set: test fixtures cannot be synced into public/')
    staging = dest.with_name(dest.name + '.incoming')
    if staging.exists():
        shutil.rmtree(staging)
    names = sorted(_load(source / READY)['files']) + [READY]
    for name in names:
        (staging / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source / name, staging / name)
    if dest.exists():
        shutil.rmtree(dest)
    staging.rename(dest)
    if audit is not None:
        audit.mkdir(parents=True, exist_ok=True)
        top = {n: {'sha256': _sha(dest / n), 'bytes': (dest / n).stat().st_size} for n in names if '/' not in n}
        chips = [n for n in names if n.startswith('chips/')]
        report = {'source': str(source), 'files': top, 'chips': {'files': len(chips), 'bytes': sum((dest / n).stat().st_size for n in chips)},
                  'total_bytes': sum((dest / n).stat().st_size for n in names)}
        (audit / 'retraining-assets.json').write_text(json.dumps(report, indent=2))
    return counts


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--source', type=Path, default=SOURCE)
    parser.add_argument('--dest', type=Path, default=DEST)
    parser.add_argument('--check', action='store_true', help='validate the export without copying')
    parser.add_argument('--allow-fixture', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    try:
        if args.check:
            counts = validate(args.source)
            print(f'Retraining export is complete: {counts["chips"]} reviewed cores ({counts["user"]} user-reviewed), {counts["files"]} files in {args.source}')
            return 0
        published = args.dest.resolve() == DEST.resolve()
        counts = sync(args.source, args.dest, AUDIT if published and not is_fixture(args.source) else None, args.allow_fixture)
    except ExportError as error:
        print(error, file=sys.stderr)
        return 1
    print(f'Synced solar retraining: {counts["chips"]} reviewed cores, {counts["files"]} files to {args.dest}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
