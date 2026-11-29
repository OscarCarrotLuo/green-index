"""Copy the citywide rooftop solar export into the frontend.

v1 (the frozen Queens model): ../outputs/solar_citywide/export → public/data/philadelphia/solar-citywide,
with the model checked against the six-area trial export.
v2 (a retrained model, `model_version` in the summary): ../outputs/solar_citywide_v2/2026-11-09/export →
public/data/philadelphia/solar-citywide-v2. The model is checked against the run's own readiness marker
(the export's parent analysis_ready.json), provenance and checkpoint file, never against the trial.
Never writes to the source. Contracts: .impeccable/review/solar-citywide/contract.md, .impeccable/review/solar-v2/README.md

    python3 scripts/sync-solar-citywide.py            # v1: validate, then copy
    python3 scripts/sync-solar-citywide.py --check    # v1: validate only
    python3 scripts/sync-solar-citywide.py --v2 [--check]
    python3 scripts/sync-solar-citywide.py --source DIR --dest DIR
"""
from pathlib import Path
import argparse
import csv
import hashlib
import importlib.util
import json
import re
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT.parent
SOURCE = PROJECT / 'outputs/solar_citywide/export'
DEST = ROOT / 'public/data/philadelphia/solar-citywide'
AUDIT = ROOT / '.impeccable/review/solar-citywide'
SOURCE_V2 = PROJECT / 'outputs/solar_citywide_v2/2026-11-09/export'
DEST_V2 = ROOT / 'public/data/philadelphia/solar-citywide-v2'
AUDIT_V2 = ROOT / '.impeccable/review/solar-v2'
RETRAINING = ROOT / 'public/data/philadelphia/solar-retraining'
TRIAL = PROJECT / 'outputs/solar_segmentation/export/summary.json'
FOOTPRINT_TILES = ROOT / 'public/data/philadelphia/solar-footprints/summary.json'
FILES = ['summary.json', 'areas.geojson', 'areas.csv', 'detection_points.geojson', 'detections.geojson', 'buildings.csv', 'candidates.json', 'evaluation.json', 'provenance.json']
OPTIONAL = ['grid.geojson']
FOLDERS = ['candidates', 'gallery', 'roof_counts']
V2_OPTIONAL_FOLDERS = ['gallery']  # v2 evaluation lives in the retraining dataset; no gallery is required
READY = 'analysis_ready.json'
SHA = re.compile(r'^[0-9a-f]{64}$')
IMAGERY_MINZOOM = 15

_spec = importlib.util.spec_from_file_location('sync_solar', Path(__file__).with_name('sync-solar.py'))
trial = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(trial)
ExportError, _num, _fraction, _close, _coverage_ok, check_evaluation = trial.ExportError, trial._num, trial._fraction, trial._close, trial._coverage_ok, trial.check_evaluation
AREA_REL = 5e-3  # district pixel areas vs the vector city area


def _features(fc, name):
    if not isinstance(fc, dict) or fc.get('type') != 'FeatureCollection' or not isinstance(fc.get('features'), list):
        raise ExportError(f'{name} must be a GeoJSON FeatureCollection')
    return fc['features']


def _lnglat(v):
    return isinstance(v, list) and len(v) == 2 and all(_num(x) for x in v) and -180 <= v[0] <= 180 and -90 <= v[1] <= 90


def check_summary(s, reference=None, roofs=None):
    problems = []
    if s.get('scope') != 'citywide':
        problems.append('summary.scope must be "citywide"')
    if s.get('status') != 'complete':
        problems.append(f'summary.status is {s.get("status")!r}; only a complete run can be synced')
    t = s.get('totals') or {}
    for key in ['areas', 'mapped_km2', 'buildings', 'roof_m2', 'pv_m2', 'pv_buildings', 'candidate_buildings']:
        if not _num(t.get(key)) or t[key] < 0:
            problems.append(f'summary.totals.{key} must be a non-negative number')
    if not problems:
        if t['pv_m2'] > t['roof_m2']:
            problems.append('summary.totals.pv_m2 exceeds roof_m2')
        if not _coverage_ok(t.get('coverage'), t['pv_m2'], t['roof_m2']):
            problems.append('summary.totals.coverage must equal pv_m2 / roof_m2')
        if not t['pv_buildings'] <= t['candidate_buildings'] <= t['buildings']:
            problems.append('summary.totals must satisfy pv_buildings ≤ candidate_buildings ≤ buildings')
    p = s.get('processing') or {}
    if not (_num(p.get('total_blocks')) and p.get('completed_blocks') == p['total_blocks']):
        problems.append('summary.processing.completed_blocks must equal total_blocks')
    if p.get('valid_rgb_roof_fraction') is not None and not _fraction(p['valid_rgb_roof_fraction']):
        problems.append('summary.processing.valid_rgb_roof_fraction must be a fraction 0–1')
    tiles = s.get('tiles') or {}
    b = tiles.get('bounds')
    if not (isinstance(b, list) and len(b) == 4 and all(_num(x) for x in b) and b[0] < b[2] and b[1] < b[3]):
        problems.append('summary.tiles.bounds must be [west, south, east, north]')
    rgb = tiles.get('rgb') or {}
    if not (isinstance(rgb.get('minzoom'), int) and isinstance(rgb.get('maxzoom'), int) and IMAGERY_MINZOOM <= rgb['minzoom'] <= rgb['maxzoom']):
        problems.append(f'summary.tiles.rgb needs integer zooms with minzoom ≥ {IMAGERY_MINZOOM} (on-demand imagery)')
    url = (s.get('imagery') or {}).get('tile_url') or rgb.get('url') or ''
    if not (url.startswith('https://') and '{bbox-epsg-3857}' in url):
        problems.append('summary.imagery.tile_url must be an https export URL containing {bbox-epsg-3857}')
    r = tiles.get('roofs') or {}
    if roofs is not None and (r.get('source_layer') != 'buildings' or r.get('minzoom') != roofs.get('minzoom') or r.get('maxzoom') != roofs.get('maxzoom')):
        problems.append(f'summary.tiles.roofs must match the solar footprint tiles: source_layer "buildings", zoom {roofs.get("minzoom")}–{roofs.get("maxzoom")}')
    a = s.get('assessment')
    if a is not None and not (isinstance(a, dict) and isinstance(a.get('status'), str) and isinstance(a.get('coverage_ready'), bool)
                              and all(isinstance(a.get(k, ''), str) for k in ('title', 'message'))):
        problems.append('summary.assessment needs status (text), coverage_ready (true/false), and text title/message')
    model = s.get('model') or {}
    if reference is not None:
        ref = reference.get('model') or {}
        for key in ['checkpoint_sha256', 'threshold']:
            if model.get(key) != ref.get(key):
                problems.append(f'summary.model.{key} differs from the trial export (frozen model expected)')
    return problems


def check_areas(fc, totals):
    feats = _features(fc, 'areas.geojson')
    problems, out = [], {}
    keys = ['area_km2', 'buildings', 'roof_m2', 'pv_m2', 'pv_buildings', 'candidate_buildings']
    for f in feats:
        p = f.get('properties') or {}
        aid = p.get('id')
        if aid in (None, '') or aid in out:
            problems.append(f'areas.geojson: id missing or repeated ({aid!r})')
            continue
        out[aid] = p
        if (f.get('geometry') or {}).get('type') not in ('Polygon', 'MultiPolygon'):
            problems.append(f'areas.geojson {aid}: geometry must be a Polygon or MultiPolygon')
        bad = [k for k in keys if not _num(p.get(k)) or p[k] < 0]
        if bad:
            problems.append(f'areas.geojson {aid}: {", ".join(bad)} must be non-negative numbers')
            continue
        if not _lnglat(p.get('label')):
            problems.append(f'areas.geojson {aid}: label must be [lng, lat]')
        if not _fraction(p.get('coverage')) or not _coverage_ok(p.get('coverage'), p['pv_m2'], p['roof_m2']):
            problems.append(f'areas.geojson {aid}: coverage must equal pv_m2 / roof_m2')
        if not p['pv_buildings'] <= p['candidate_buildings'] <= p['buildings']:
            problems.append(f'areas.geojson {aid}: needs pv_buildings ≤ candidate_buildings ≤ buildings')
    if problems or not totals:
        return problems, out
    if len(out) != totals['areas']:
        problems.append(f'areas.geojson has {len(out)} districts; summary.totals.areas is {totals["areas"]}')
    sums = {k: sum(p[k] for p in out.values()) for k in keys}
    for key in ['roof_m2', 'pv_m2']:
        if not _close(sums[key], totals[key]):
            problems.append(f'areas.geojson {key} sums to {sums[key]:.6g}; summary.totals.{key} is {totals[key]:.6g}')
    for key in ['buildings', 'pv_buildings', 'candidate_buildings']:
        if sums[key] != totals[key]:
            problems.append(f'areas.geojson {key} sum to {sums[key]}; summary.totals.{key} is {totals[key]}')
    if not _close(sums['area_km2'], totals['mapped_km2'], rel=AREA_REL):
        problems.append(f'areas.geojson area_km2 sums to {sums["area_km2"]:.6g}; summary.totals.mapped_km2 is {totals["mapped_km2"]:.6g}')
    return problems, out


def check_detections(fc, points, totals, areas):
    feats, pts = _features(fc, 'detections.geojson'), _features(points, 'detection_points.geojson')
    problems, seen, bad = [], set(), 0
    pv_sum, big = 0.0, 0
    part_pv, counts, large = {}, {}, {}
    for f in feats:
        p = f.get('properties') or {}
        bid, aid = p.get('building_id'), p.get('area_id')
        ok = bid not in (None, '') and bid not in seen and aid in areas and (f.get('geometry') or {}).get('type') in ('Polygon', 'MultiPolygon') \
            and _num(p.get('roof_m2')) and _num(p.get('pv_m2')) and 0 < p['pv_m2'] <= p['roof_m2'] and _coverage_ok(p.get('coverage'), p['pv_m2'], p['roof_m2']) \
            and _lnglat(p.get('center'))
        parts = p.get('district_parts')
        if ok and not (isinstance(parts, list) and parts and all(isinstance(x, dict) and x.get('area_id') in areas and _num(x.get('pv_m2')) and _num(x.get('roof_m2')) for x in parts)
                       and _close(sum(x['pv_m2'] for x in parts), p['pv_m2'])):
            ok = False
        if not ok:
            bad += 1
            if bad <= 3:
                problems.append(f'detections.geojson: invalid feature {({k: p.get(k) for k in ("id", "building_id", "area_id", "pv_m2", "roof_m2", "district_parts")})!r}')
            continue
        seen.add(bid)
        pv_sum += p['pv_m2']
        big += p['pv_m2'] >= 1
        counts[aid] = counts.get(aid, 0) + 1
        large[aid] = large.get(aid, 0) + (p['pv_m2'] >= 1)
        # PV area belongs to the district its pixels lie in; the building itself is counted once, in area_id.
        for x in parts:
            part_pv[x['area_id']] = part_pv.get(x['area_id'], 0.0) + x['pv_m2']
    if bad > 3:
        problems.append(f'detections.geojson: {bad} invalid features in total')
    order = [(f.get('properties') or {}).get('building_id') for f in feats]
    if [(f.get('properties') or {}).get('building_id') for f in pts] != order:
        problems.append('detection_points.geojson must list the same buildings, in the same order, as detections.geojson')
    if any((f.get('geometry') or {}).get('type') != 'Point' for f in pts):
        problems.append('detection_points.geojson features must be Points')
    if problems or not totals:
        return problems
    if len(feats) != totals['candidate_buildings']:
        problems.append(f'detections.geojson has {len(feats)} buildings; summary.totals.candidate_buildings is {totals["candidate_buildings"]}')
    if big != totals['pv_buildings']:
        problems.append(f'detections.geojson has {big} buildings with ≥ 1 m² PV; summary.totals.pv_buildings is {totals["pv_buildings"]}')
    if not _close(pv_sum, totals['pv_m2']):
        problems.append(f'detections.geojson pv_m2 sums to {pv_sum:.6g}; summary.totals.pv_m2 is {totals["pv_m2"]:.6g}')
    for aid, p in areas.items():
        if not _close(part_pv.get(aid, 0.0), p['pv_m2']):
            problems.append(f'detections.geojson district_parts for {aid}: {part_pv.get(aid, 0.0):.6g} m² PV; areas.geojson has {p["pv_m2"]:.6g}')
        if counts.get(aid, 0) != p['candidate_buildings'] or large.get(aid, 0) != p['pv_buildings']:
            problems.append(f'detections.geojson area_id {aid}: {counts.get(aid, 0)} buildings, {large.get(aid, 0)} with ≥ 1 m²; areas.geojson has {p["candidate_buildings"]}, {p["pv_buildings"]}')
    return problems


def check_candidates(doc, totals, areas, source):
    chips = doc.get('chips') if isinstance(doc, dict) else None
    if not isinstance(chips, list):
        return ['candidates.json must be {"selection": text, "chips": [...]}']
    problems, ids, missing, pv = [], set(), 0, 0.0
    if doc.get('selection') is not None and not isinstance(doc['selection'], str):
        problems.append('candidates.selection must be one sentence of text')
    for c in chips:
        cid = c.get('id')
        if cid in (None, '') or cid in ids or not _num(c.get('pv_m2')) or c['pv_m2'] <= 0 or not _lnglat(c.get('center')) or c.get('area_id') not in (*areas, None):
            problems.append(f'candidates.json: invalid chip {cid!r}')
            continue
        ids.add(cid)
        pv += c['pv_m2']
        for key in ['rgb', 'prediction']:
            if not c.get(key) or not (source / c[key]).is_file():
                missing += 1
    if missing:
        problems.append(f'candidates.json: {missing} chip image files missing')
    if totals and not problems and not _close(pv, totals['pv_m2']):
        problems.append(f'candidates.json pv_m2 sums to {pv:.6g}; summary.totals.pv_m2 is {totals["pv_m2"]:.6g}')
    return problems


def check_grid(fc, totals, blocks):
    feats = _features(fc, 'grid.geojson')
    problems, ids, roof, pv = [], set(), 0.0, 0.0
    for f in feats:
        p = f.get('properties') or {}
        gid = p.get('id')
        if gid in (None, '') or gid in ids or not all(_num(p.get(k)) and p[k] >= 0 for k in ('city_km2', 'roof_m2', 'pv_m2')) \
                or not _fraction(p.get('coverage')) or not _coverage_ok(p.get('coverage'), p.get('pv_m2', 0), p.get('roof_m2', 0)):
            problems.append(f'grid.geojson: invalid block {gid!r}')
            continue
        ids.add(gid)
        roof += p['roof_m2']
        pv += p['pv_m2']
    if problems or not totals:
        return problems[:3] + ([f'grid.geojson: {len(problems)} invalid blocks in total'] if len(problems) > 3 else [])
    if _num(blocks) and len(ids) != blocks:
        problems.append(f'grid.geojson has {len(ids)} blocks; summary.processing.total_blocks is {blocks}')
    if not _close(roof, totals['roof_m2']) or not _close(pv, totals['pv_m2']):
        problems.append(f'grid.geojson sums to {roof:.6g} m² roof and {pv:.6g} m² PV; summary.totals are {totals["roof_m2"]:.6g} and {totals["pv_m2"]:.6g}')
    return problems


def roof_bucket(building_id, buckets):
    h = 0
    for char in building_id:
        h = (31 * h + ord(char)) % buckets
    return h


def check_roof_lookup(summary, source, totals, detections):
    """Observed-roof files for footprints without predicted PV: every key in its own bucket, totals and detections reconciled."""
    lookup = summary.get('roof_lookup')
    if not (isinstance(lookup, dict) and isinstance(lookup.get('template'), str) and '{bucket}' in lookup['template']
            and isinstance(lookup.get('buckets'), int) and lookup['buckets'] > 0 and _num(lookup.get('pixel_area_m2')) and lookup['pixel_area_m2'] > 0):
        return ['summary.roof_lookup needs template (with {bucket}), integer buckets and pixel_area_m2']
    problems, roofs, misplaced, invalid = [], {}, 0, 0
    for i in range(lookup['buckets']):
        path = source / lookup['template'].replace('{bucket}', str(i))
        if not path.is_file():
            problems.append(f'roof lookup file missing: {path.relative_to(source)}')
            continue
        data = _load(path)
        if not isinstance(data, dict):
            problems.append(f'{path.relative_to(source)} must map building_id to roof pixels')
            continue
        for key, pixels in data.items():
            if not (isinstance(pixels, int) and not isinstance(pixels, bool) and pixels > 0) or key in roofs:
                invalid += 1
                continue
            misplaced += roof_bucket(key, lookup['buckets']) != i
            roofs[key] = pixels
    if invalid:
        problems.append(f'roof lookup: {invalid} entries are repeated or not positive pixel counts')
    if misplaced:
        problems.append(f'roof lookup: {misplaced} building ids are in the wrong bucket file')
    if problems or not totals:
        return problems
    area = lookup['pixel_area_m2']
    if len(roofs) != totals['buildings']:
        problems.append(f'roof lookup has {len(roofs)} buildings; summary.totals.buildings is {totals["buildings"]}')
    if not _close(sum(roofs.values()) * area, totals['roof_m2']):
        problems.append(f'roof lookup sums to {sum(roofs.values()) * area:.6g} m² roof; summary.totals.roof_m2 is {totals["roof_m2"]:.6g}')
    off = [f['properties']['building_id'] for f in detections if not _close(roofs.get(f['properties']['building_id'], 0) * area, f['properties']['roof_m2'])]
    if off:
        problems.append(f'roof lookup disagrees with detections.geojson roof_m2 for {len(off)} buildings (e.g. {off[0]})')
    return problems


def check_buildings_csv(path, totals):
    with path.open(newline='') as handle:
        rows = csv.DictReader(handle)
        missing = {'building_id', 'roof_m2', 'pv_m2'} - set(rows.fieldnames or [])
        if missing:
            return [f'buildings.csv needs columns {", ".join(sorted(missing))}']
        n, pv = 0, 0.0
        for row in rows:
            n += 1
            pv += float(row['pv_m2'] or 0)
    if not totals:
        return []
    problems = []
    if n != totals['buildings']:
        problems.append(f'buildings.csv has {n} rows; summary.totals.buildings is {totals["buildings"]}')
    if not _close(pv, totals['pv_m2']):
        problems.append(f'buildings.csv pv_m2 sums to {pv:.6g}; summary.totals.pv_m2 is {totals["pv_m2"]:.6g}')
    return problems


def _load(path):
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError as error:
        raise ExportError(f'{path.name} is not valid JSON: {error}') from error


def model_version(summary):
    """2 for a retrained-model export (it names its model version), 1 for the original frozen model."""
    model = summary.get('model') or {}
    return 2 if summary.get('version') == 2 or summary.get('model_version') or model.get('model_version') else 1


def _sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _json(path):
    return _load(path) if path and Path(path).is_file() else None


def check_release(summary, source, project=PROJECT, previous=DEST, retraining=RETRAINING):
    """A v2 map is released by its own run: the parent analysis_ready.json, provenance and the checkpoint file must agree."""
    marker = source.parent / READY
    if not marker.is_file():
        raise ExportError(f'{marker} is missing: a v2 export is published only after the backend writes its readiness marker')
    ready, model = _load(marker), summary.get('model') or {}
    problems, sha, version = [], model.get('checkpoint_sha256'), summary.get('model_version') or model.get('model_version')
    if not SHA.match(str(sha or '')):
        problems.append('summary.model.checkpoint_sha256 must be a SHA-256')
    if not (_num(model.get('threshold')) and 0 < model['threshold'] < 1):
        problems.append('summary.model.threshold must be a probability between 0 and 1')
    if ready.get('status') != 'complete' or ready.get('scope') != 'citywide':
        problems.append('analysis_ready.json must have status "complete" and scope "citywide"')
    blocks = (summary.get('processing') or {}).get('total_blocks')
    if not (ready.get('completed_blocks') == ready.get('total_blocks') == blocks):
        problems.append(f'analysis_ready blocks {ready.get("completed_blocks")!r}/{ready.get("total_blocks")!r} must equal summary.processing.total_blocks {blocks!r}')
    for key, value in (('checkpoint_sha256', sha), ('threshold', model.get('threshold')), ('model_version', version), ('checkpoint_path', model.get('checkpoint_path') or summary.get('checkpoint_path'))):
        if ready.get(key) != value:
            problems.append(f'analysis_ready.{key} {ready.get(key)!r} differs from the summary ({value!r})')
    files = ready.get('files')
    if not isinstance(files, dict) or 'summary.json' not in files:
        problems.append('analysis_ready.files must map every exported file to its SHA-256')
        files = {}
    changed = [n for n, d in files.items() if not (source / n).is_file() or _sha256(source / n) != d]
    if changed:
        problems.append(f'{len(changed)} files are missing or differ from analysis_ready SHA-256 (e.g. {changed[0]})')
    extra = sorted(str(p.relative_to(source)) for p in source.rglob('*') if p.is_file() and str(p.relative_to(source)) not in files)
    if files and extra:
        problems.append(f'{len(extra)} exported files are not listed in analysis_ready (e.g. {extra[0]})')
    provenance = _json(source / 'provenance.json') or {}
    plan = provenance.get('plan') or {}
    if plan.get('checkpoint_sha256') != sha or plan.get('threshold') != model.get('threshold'):
        problems.append('provenance.plan checkpoint/threshold differ from the summary')
    if provenance.get('files') != {n: d for n, d in files.items() if n != 'provenance.json'}:
        problems.append('provenance.files must list the same files and SHA-256 as analysis_ready (except provenance.json)')
    if ready.get('verification_sha256') and provenance.get('verification_sha256') != ready['verification_sha256']:
        problems.append('provenance.verification_sha256 differs from analysis_ready')
    # The checkpoint the map names must be the file on disk.
    path = model.get('checkpoint_path') or summary.get('checkpoint_path')
    if not path or not (project / path).is_file():
        problems.append(f'checkpoint_path {path!r} is not a file under the project')
    elif _sha256(project / path) != sha:
        problems.append(f'{path} does not hash to summary.model.checkpoint_sha256')
    v1 = _json(Path(previous) / 'summary.json') if previous else None
    if v1:
        old_model, old_totals, totals = v1.get('model') or {}, v1.get('totals') or {}, summary.get('totals') or {}
        if old_model.get('checkpoint_sha256') == sha:
            problems.append('the v2 export uses the same checkpoint as the published v1 map')
        for key in ('buildings', 'roof_m2'):
            if not (_num(totals.get(key)) and _num(old_totals.get(key)) and _close(totals[key], old_totals[key], rel=1e-9)):
                problems.append(f'summary.totals.{key} differs from v1: the observed roof must be unchanged between model versions')
        prev = summary.get('previous')
        if prev is not None:
            if prev.get('checkpoint_sha256') != old_model.get('checkpoint_sha256'):
                problems.append('summary.previous.checkpoint_sha256 is not the published v1 model')
            if 'threshold' in prev and prev['threshold'] != old_model.get('threshold'):
                problems.append('summary.previous.threshold is not the published v1 threshold')
            off = [k for k, v in (prev.get('totals') or {}).items() if not (_num(v) and _num(old_totals.get(k)) and _close(v, old_totals[k], rel=1e-9))]
            if off:
                problems.append(f'summary.previous.totals differ from the published v1 totals ({", ".join(off)})')
    link = summary.get('retraining')
    if link is not None and link.get('checkpoint_sha256') != sha:
        problems.append('summary.retraining.checkpoint_sha256 differs from the map model')
    review = _json(Path(retraining) / 'summary.json') if retraining else None
    if review and (review.get('model') or {}).get('checkpoint_sha256') != sha:
        problems.append('the published solar-retraining comparison uses a different checkpoint from this map')
    ranks = {x.get('rank'): x.get('id') for x in ((_json(Path(retraining) / 'review.json') or {}).get('chips') or [])} if retraining else {}
    evaluation = _json(source / 'evaluation.json') or {}
    if 'philadelphia_transfer' in evaluation:
        problems.append('evaluation.json carries the v1 eleven-site transfer check; v2 evaluation belongs to the retraining dataset')
    if evaluation.get('checkpoint_sha256') not in (None, sha):
        problems.append('evaluation.json checkpoint differs from the map model')
    seen, bad = set(), 0
    for c in (_json(source / 'candidates.json') or {}).get('chips') or []:
        rank = c.get('review_rank')
        if rank is None:
            continue
        if not (isinstance(rank, int) and rank > 0 and rank not in seen and c.get('review_source') in ('user', 'ai')) or (ranks and ranks.get(rank) != c.get('id')):
            bad += 1
        seen.add(rank)
    if bad:
        problems.append(f'candidates.json: {bad} chips carry a review_rank that does not match the retraining review')
    for key, value in (summary.get('development_overlap') or {}).items():
        if not (_num(value) and value >= 0):
            problems.append(f'summary.development_overlap.{key} must be a non-negative number')
    return problems


def validate(source, reference=TRIAL, roofs=FOOTPRINT_TILES, project=PROJECT, previous=DEST, retraining=RETRAINING):
    summary = _load(source / 'summary.json') if (source / 'summary.json').is_file() else {}
    if not isinstance(summary, dict):
        raise ExportError('summary.json must be an object')
    v2 = model_version(summary) == 2
    folders = [d for d in FOLDERS if not (v2 and d in V2_OPTIONAL_FOLDERS)]
    missing = [f for f in FILES if not (source / f).is_file()] + [f'{d}/' for d in folders if not (source / d).is_dir()]
    if missing:
        raise ExportError(f'Missing in {source}: {", ".join(missing)}')
    # v1 is the frozen trial model; v2 names its own checkpoint and is released by its own run.
    ref = None if v2 else _json(reference)
    tile_meta = _load(roofs) if roofs and Path(roofs).is_file() else {}
    tiles = tile_meta.get('tiles', tile_meta) or None
    problems = check_summary(summary, ref, tiles)
    if v2:
        problems += check_release(summary, source, project, previous, retraining)
    totals = None if problems else summary['totals']
    area_problems, areas = check_areas(_load(source / 'areas.geojson'), totals)
    problems += area_problems
    if not area_problems:
        detections = _load(source / 'detections.geojson')
        detection_problems = check_detections(detections, _load(source / 'detection_points.geojson'), totals, areas)
        problems += detection_problems
        problems += check_candidates(_load(source / 'candidates.json'), totals, areas, source)
        problems += check_roof_lookup(summary, source, None if detection_problems else totals, detections['features'])
    if (source / 'grid.geojson').is_file():
        problems += check_grid(_load(source / 'grid.geojson'), totals, (summary.get('processing') or {}).get('total_blocks'))
    problems += check_buildings_csv(source / 'buildings.csv', totals)
    problems += check_evaluation(_load(source / 'evaluation.json'), source)
    if problems:
        raise ExportError('Export does not match the contract:\n- ' + '\n- '.join(problems))
    return {'chips': len(_load(source / 'candidates.json')['chips']), 'detections': summary['totals']['candidate_buildings']}


def is_fixture(source):
    return bool((_load(source / 'summary.json').get('metadata') or {}).get('fixture'))


def _bytes(folder):
    return sum(p.stat().st_size for p in folder.rglob('*') if p.is_file()) if folder.is_dir() else 0


def sync(source, dest, audit=None, allow_fixture=False, **checks):
    counts = validate(source, **checks)
    published = dest.resolve() in (DEST.resolve(), DEST_V2.resolve())
    # Test fixtures never reach a published folder, and each model version keeps its own folder.
    if is_fixture(source) and published and not allow_fixture:
        raise ExportError('summary.metadata.fixture is set: test fixtures cannot be synced into public/')
    v2 = model_version(_load(source / 'summary.json')) == 2
    if published and dest.resolve() != (DEST_V2 if v2 else DEST).resolve():
        raise ExportError(f'a v{2 if v2 else 1} export belongs in {(DEST_V2 if v2 else DEST).relative_to(ROOT)}, not {dest}')
    staging = dest.with_name(dest.name + '.incoming')
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True)
    names = FILES + [f for f in OPTIONAL if (source / f).is_file()]
    folders = [d for d in FOLDERS if (source / d).is_dir()]
    for name in names:
        shutil.copy2(source / name, staging / name)
    for folder in folders:
        shutil.copytree(source / folder, staging / folder)
    if dest.exists():
        shutil.rmtree(dest)
    staging.rename(dest)
    if audit is not None:
        audit.mkdir(parents=True, exist_ok=True)
        report = {'source': str(source),
                  'files': {name: {'sha256': hashlib.sha256((dest / name).read_bytes()).hexdigest(), 'bytes': (dest / name).stat().st_size} for name in names},
                  'folders': {folder: {'files': sum(1 for p in (dest / folder).rglob('*') if p.is_file()), 'bytes': _bytes(dest / folder)} for folder in folders},
                  'total_bytes': _bytes(dest)}
        (audit / ('citywide-assets.json' if v2 else 'assets.json')).write_text(json.dumps(report, indent=2))
    return counts


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--v2', action='store_true', help='use the retrained-model export and its own public folder')
    parser.add_argument('--source', type=Path)
    parser.add_argument('--dest', type=Path)
    parser.add_argument('--check', action='store_true', help='validate the export without copying')
    parser.add_argument('--allow-fixture', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    source, dest = args.source or (SOURCE_V2 if args.v2 else SOURCE), args.dest or (DEST_V2 if args.v2 else DEST)
    if args.v2 and not (source.parent / READY).is_file():
        print(f'v2 citywide is not released yet: {source.parent / READY} is missing', file=sys.stderr)
        return 1
    try:
        if args.check:
            counts = validate(source)
            version = model_version(_load(source / 'summary.json'))
            print(f'v{version} export is complete: {counts["detections"]} buildings with predicted PV, {counts["chips"]} chips in {source}')
            return 0
        audit = {DEST.resolve(): AUDIT, DEST_V2.resolve(): AUDIT_V2}.get(dest.resolve())
        counts = sync(source, dest, audit if audit and not is_fixture(source) else None, args.allow_fixture)
    except ExportError as error:
        print(error, file=sys.stderr)
        return 1
    print(f'Synced citywide solar: {counts["detections"]} buildings with predicted PV, {counts["chips"]} chips to {dest}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
