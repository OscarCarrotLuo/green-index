"""Copy the rooftop solar segmentation export into the frontend.

Reads ../outputs/solar_segmentation/export (written by the research pipeline) and
replaces public/data/philadelphia/solar. Never writes to the source.
Contract: .impeccable/review/solar-segmentation/contract.md

    python3 scripts/sync-solar.py            # validate, then copy
    python3 scripts/sync-solar.py --check    # validate only
    python3 scripts/sync-solar.py --source DIR --dest DIR
"""
from pathlib import Path
import argparse
import hashlib
import json
import math
import re
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'outputs/solar_segmentation/export'
DEST = ROOT / 'public/data/philadelphia/solar'
AUDIT = ROOT / '.impeccable/review/solar-segmentation'
FILES = ['summary.json', 'areas.geojson', 'evaluation.json', 'roofs.geojson', 'areas.csv']
TILESETS = ['rgb', 'pv']
SIGNATURES = {'png': (b'\x89PNG\r\n\x1a\n',), 'jpg': (b'\xff\xd8\xff',), 'webp': (b'RIFF',)}
REL = 1e-3  # totals must reconcile to 0.1%


class ExportError(ValueError):
    pass


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _fraction(v):
    return v is None or (_num(v) and 0 <= v <= 1)


def _close(a, b, rel=REL, abs_=1e-6):
    return math.isclose(a, b, rel_tol=rel, abs_tol=abs_)


def _coverage_ok(c, pv, roof):
    if roof == 0:
        return c is None or c == 0
    return c is not None and _close(c, pv / roof, rel=1e-3, abs_=1e-6)


def check_summary(s):
    problems = []
    t = s.get('totals') or {}
    for key in ['areas', 'mapped_km2', 'buildings', 'roof_m2', 'pv_m2']:
        if not _num(t.get(key)) or t[key] < 0:
            problems.append(f'summary.totals.{key} must be a non-negative number')
    if not _fraction(t.get('coverage')):
        problems.append('summary.totals.coverage must be a fraction 0–1 or null')
    if not problems:
        if t['pv_m2'] > t['roof_m2'] * (1 + REL):
            problems.append('summary.totals.pv_m2 exceeds roof_m2')
        if not _coverage_ok(t.get('coverage'), t['pv_m2'], t['roof_m2']):
            problems.append('summary.totals.coverage must equal pv_m2 / roof_m2')
        if 'pv_buildings' in t and (not _num(t['pv_buildings']) or t['pv_buildings'] > t['buildings']):
            problems.append('summary.totals.pv_buildings must be a number no larger than buildings')
    tiles = s.get('tiles') or {}
    b = tiles.get('bounds')
    if not (isinstance(b, list) and len(b) == 4 and all(_num(x) for x in b) and b[0] < b[2] and b[1] < b[3]):
        problems.append('summary.tiles.bounds must be [west, south, east, north]')
    for kind in TILESETS:
        ts = tiles.get(kind)
        if not isinstance(ts, dict):
            problems.append(f'summary.tiles.{kind} is required')
            continue
        if not (isinstance(ts.get('minzoom'), int) and isinstance(ts.get('maxzoom'), int) and ts['minzoom'] <= ts['maxzoom']):
            problems.append(f'summary.tiles.{kind} needs integer minzoom <= maxzoom')
        if ts.get('format', 'png') not in SIGNATURES:
            problems.append(f'summary.tiles.{kind}.format must be png, webp or jpg')
    color = (tiles.get('pv') or {}).get('color')
    if color is not None and not re.fullmatch(r'#[0-9a-fA-F]{6}', str(color)):
        problems.append('summary.tiles.pv.color must be a #rrggbb colour')
    a = s.get('assessment')
    if a is not None and not (isinstance(a, dict) and isinstance(a.get('status'), str) and isinstance(a.get('coverage_ready'), bool)
                              and all(isinstance(a.get(k, ''), str) for k in ('title', 'message'))):
        problems.append('summary.assessment needs status (text), coverage_ready (true/false), and text title/message')
    model = s.get('model') or {}
    if 'pretrained' in model and not isinstance(model['pretrained'], bool):
        problems.append('summary.model.pretrained must be true or false')
    if model.get('threshold') is not None and not _fraction(model['threshold']):
        problems.append('summary.model.threshold must be a probability 0–1')
    return problems


def _features(fc, name):
    if not isinstance(fc, dict) or fc.get('type') != 'FeatureCollection' or not isinstance(fc.get('features'), list):
        raise ExportError(f'{name} must be a GeoJSON FeatureCollection')
    return fc['features']


def check_areas(fc, totals):
    feats = _features(fc, 'areas.geojson')
    problems, ids = [], set()
    sums = {'roof_m2': 0.0, 'pv_m2': 0.0, 'buildings': 0, 'area_km2': 0.0, 'pv_buildings': 0}
    for f in feats:
        p = f.get('properties') or {}
        aid = p.get('id')
        if aid in (None, '') or aid in ids:
            problems.append(f'areas.geojson: id missing or repeated ({aid!r})')
        ids.add(aid)
        if (f.get('geometry') or {}).get('type') not in ('Polygon', 'MultiPolygon'):
            problems.append(f'areas.geojson {aid}: geometry must be a Polygon or MultiPolygon')
        for key in ['area_km2', 'buildings', 'roof_m2', 'pv_m2', 'pv_buildings']:
            if not _num(p.get(key)) or p[key] < 0:
                problems.append(f'areas.geojson {aid}: {key} must be a non-negative number')
        lab = p.get('label')
        if not (isinstance(lab, list) and len(lab) == 2 and all(_num(x) for x in lab)):
            problems.append(f'areas.geojson {aid}: label must be [lng, lat]')
        if not _fraction(p.get('coverage')):
            problems.append(f'areas.geojson {aid}: coverage must be a fraction 0–1 or null')
        elif _num(p.get('pv_m2')) and _num(p.get('roof_m2')) and not _coverage_ok(p.get('coverage'), p['pv_m2'], p['roof_m2']):
            problems.append(f'areas.geojson {aid}: coverage must equal pv_m2 / roof_m2')
        if _num(p.get('pv_buildings')) and _num(p.get('buildings')) and p['pv_buildings'] > p['buildings']:
            problems.append(f'areas.geojson {aid}: pv_buildings exceeds buildings')
        for key in sums:
            if _num(p.get(key)):
                sums[key] += p[key]
    if problems or not totals:
        return problems, ids
    if len(feats) != totals.get('areas'):
        problems.append(f'areas.geojson has {len(feats)} areas; summary.totals.areas is {totals.get("areas")}')
    for key, total in [('roof_m2', 'roof_m2'), ('pv_m2', 'pv_m2'), ('area_km2', 'mapped_km2')]:
        if _num(totals.get(total)) and not _close(sums[key], totals[total]):
            problems.append(f'areas.geojson {key} sums to {sums[key]:.6g}; summary.totals.{total} is {totals[total]:.6g}')
    if _num(totals.get('buildings')) and sums['buildings'] != totals['buildings']:
        problems.append(f'areas.geojson buildings sum to {sums["buildings"]}; summary.totals.buildings is {totals["buildings"]}')
    if _num(totals.get('pv_buildings')) and sums['pv_buildings'] != totals['pv_buildings']:
        problems.append(f'areas.geojson pv_buildings sum to {sums["pv_buildings"]}; summary.totals.pv_buildings is {totals["pv_buildings"]}')
    return problems, ids


def check_roofs(fc, totals, area_ids, areas=None):
    feats = _features(fc, 'roofs.geojson')
    problems, roof, pv, detected, bad, unlinked, per_area = [], 0.0, 0.0, 0, 0, 0, {}
    for f in feats:
        p = f.get('properties') or {}
        ok = p.get('id') not in (None, '') and _num(p.get('roof_m2')) and _num(p.get('pv_m2')) and p['roof_m2'] >= 0 and 0 <= p['pv_m2'] <= p['roof_m2'] * (1 + REL) + 1e-6 \
            and _fraction(p.get('coverage')) and _coverage_ok(p.get('coverage'), p['pv_m2'], p['roof_m2'])
        # area_id links the roof to its trial area; `area` alone (older exports) is read as the id.
        link = p.get('area_id', p.get('area') if 'area_id' not in p else None)
        if link is not None and link not in area_ids:
            ok = False
        if (f.get('geometry') or {}).get('type') not in ('Polygon', 'MultiPolygon'):
            ok = False
        if not ok:
            bad += 1
            if bad <= 3:
                problems.append(f'roofs.geojson: invalid feature {p!r}')
            continue
        roof += p['roof_m2']
        pv += p['pv_m2']
        detected += p['pv_m2'] >= 1
        if link is not None:
            agg = per_area.setdefault(link, [0, 0.0, 0.0, 0])
            agg[0] += 1
            agg[1] += p['roof_m2']
            agg[2] += p['pv_m2']
            agg[3] += p['pv_m2'] >= 1
        else:
            unlinked += 1
    if bad > 3:
        problems.append(f'roofs.geojson: {bad} invalid features in total')
    if problems or not totals:
        return problems
    if _num(totals.get('buildings')) and len(feats) != totals['buildings']:
        problems.append(f'roofs.geojson has {len(feats)} roofs; summary.totals.buildings is {totals["buildings"]}')
    if _num(totals.get('roof_m2')) and not _close(roof, totals['roof_m2']):
        problems.append(f'roofs.geojson roof_m2 sums to {roof:.6g}; summary.totals.roof_m2 is {totals["roof_m2"]:.6g}')
    if _num(totals.get('pv_m2')) and not _close(pv, totals['pv_m2']):
        problems.append(f'roofs.geojson pv_m2 sums to {pv:.6g}; summary.totals.pv_m2 is {totals["pv_m2"]:.6g}')
    if _num(totals.get('pv_buildings')) and detected != totals['pv_buildings']:
        problems.append(f'roofs.geojson has {detected} roofs with ≥ 1 m² PV; summary.totals.pv_buildings is {totals["pv_buildings"]}')
    # With every roof linked, each trial area must reconcile with its own roofs.
    if areas and per_area and not unlinked:
        for f in areas:
            p = f.get('properties') or {}
            n, r, v, d = per_area.get(p.get('id'), [0, 0.0, 0.0, 0])
            if n != p.get('buildings') or d != p.get('pv_buildings') or not _close(r, p.get('roof_m2', 0)) or not _close(v, p.get('pv_m2', 0)):
                problems.append(f'roofs.geojson for area {p.get("id")}: {n} roofs, {r:.6g} m² roof, {v:.6g} m² PV, {d} with PV do not match areas.geojson')
    return problems


def _metrics(m, where):
    problems = []
    for key in ['iou', 'precision', 'recall', 'f1']:
        if key in m and not _fraction(m[key]):
            problems.append(f'{where}.{key} must be a fraction 0–1 or null')
    if m.get('pv_area_bias') is not None and not _num(m['pv_area_bias']):
        problems.append(f'{where}.pv_area_bias must be a number or null')
    return problems


def check_evaluation(ev, source):
    if not isinstance(ev, dict):
        return ['evaluation.json must be an object']
    problems = []
    q = ev.get('queens')
    if q is not None:
        test = q.get('test') or {}
        problems += _metrics(test, 'evaluation.queens.test')
        conf = test.get('confusion')
        if conf is not None:
            if not (isinstance(conf, list) and len(conf) == 2 and all(isinstance(r, list) and len(r) == 2 and all(isinstance(n, int) and n >= 0 for n in r) for r in conf)):
                problems.append('evaluation.queens.test.confusion must be [[tn, fp], [fn, tp]] counts')
            elif _num(test.get('pixels')) and sum(map(sum, conf)) != test['pixels']:
                problems.append('evaluation.queens.test.pixels must equal the confusion total')
        for b in q.get('baselines') or []:
            problems += _metrics(b, f'evaluation.queens.baselines[{b.get("label")}]')
        if q.get('examples_rule') is not None and not isinstance(q['examples_rule'], str):
            problems.append('evaluation.queens.examples_rule must be one sentence of text')
        for x in q.get('examples') or []:
            if x.get('label') is not None and not isinstance(x['label'], str):
                problems.append(f'evaluation.queens.examples {x.get("id")}: label must be text')
            for key in ['rgb', 'reference', 'prediction']:
                if not x.get(key) or not (source / x[key]).is_file():
                    problems.append(f'evaluation.queens.examples {x.get("id")}: {key} file missing ({x.get(key)!r})')
    t = ev.get('philadelphia_transfer')
    if t is not None:
        for x in t.get('examples') or []:
            for key in ['rgb', 'reference', 'prediction']:
                if not x.get(key) or not (source / x[key]).is_file():
                    problems.append(f'evaluation.philadelphia_transfer.examples {x.get("id")}: {key} file missing ({x.get(key)!r})')
        if not t.get('reference'):
            problems.append('evaluation.philadelphia_transfer.reference must name the label source')
        problems += _metrics(t.get('pooled') or {}, 'evaluation.philadelphia_transfer.pooled')
        for site in t.get('sites') or []:
            if not site.get('id'):
                problems.append('evaluation.philadelphia_transfer.sites: id missing')
            problems += _metrics(site, f'evaluation.philadelphia_transfer.sites[{site.get("id")}]')
            for key in ['reference_coverage', 'predicted_coverage']:
                if not _fraction(site.get(key)):
                    problems.append(f'evaluation.philadelphia_transfer.sites[{site.get("id")}].{key} must be a fraction 0–1 or null')
    return problems


def check_tiles(folder, summary):
    problems, counts = [], {}
    tiles = summary.get('tiles') or {}
    for kind in TILESETS:
        ts = tiles.get(kind) or {}
        fmt = ts.get('format', 'png')
        files = sorted((folder / kind).glob(f'*/*/*.{fmt}')) if (folder / kind).is_dir() else []
        counts[kind] = len(files)
        if not files:
            problems.append(f'tiles/{kind}/{{z}}/{{x}}/{{y}}.{fmt} missing')
            continue
        zooms = {int(p.parts[-3]) for p in files}
        if isinstance(ts.get('minzoom'), int) and isinstance(ts.get('maxzoom'), int):
            outside = sorted(z for z in zooms if not ts['minzoom'] <= z <= ts['maxzoom'])
            absent = sorted(set(range(ts['minzoom'], ts['maxzoom'] + 1)) - zooms)
            if outside:
                problems.append(f'tiles/{kind} has zoom {outside} outside summary.tiles.{kind}')
            if absent:
                problems.append(f'tiles/{kind} has no tiles at zoom {absent}')
        sample = files[:: max(1, len(files) // 50)]
        if any(not p.read_bytes()[:12].startswith(SIGNATURES.get(fmt, (b'',))) for p in sample):
            problems.append(f'tiles/{kind}: files do not match the {fmt} format (or are compressed)')
    return problems, counts


def validate(source):
    missing = [f for f in FILES if not (source / f).is_file()]
    if missing:
        raise ExportError(f'Missing in {source}: {", ".join(missing)}')
    loaded = {}
    for name in ['summary.json', 'areas.geojson', 'evaluation.json', 'roofs.geojson']:
        try:
            loaded[name] = json.loads((source / name).read_text())
        except json.JSONDecodeError as error:
            raise ExportError(f'{name} is not valid JSON: {error}') from error
    summary = loaded['summary.json']
    if not isinstance(summary, dict):
        raise ExportError('summary.json must be an object')
    problems = check_summary(summary)
    totals = None if problems else summary['totals']
    area_problems, area_ids = check_areas(loaded['areas.geojson'], totals)
    problems += area_problems
    problems += check_roofs(loaded['roofs.geojson'], totals, area_ids, (loaded['areas.geojson'] or {}).get('features'))
    problems += check_evaluation(loaded['evaluation.json'], source)
    tile_problems, counts = check_tiles(source / 'tiles', summary)
    problems += tile_problems
    if problems:
        raise ExportError('Export does not match the contract:\n- ' + '\n- '.join(problems))
    return counts


def is_fixture(source):
    meta = json.loads((source / 'summary.json').read_text()).get('metadata') or {}
    return bool(meta.get('fixture'))


def sync(source, dest, audit=None, allow_fixture=False):
    counts = validate(source)
    # Test fixtures never reach the published folder.
    if is_fixture(source) and dest.resolve() == DEST.resolve() and not allow_fixture:
        raise ExportError('summary.metadata.fixture is set: test fixtures cannot be synced into public/')
    staging = dest.with_name(dest.name + '.incoming')
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True)
    for name in FILES:
        shutil.copy2(source / name, staging / name)
    shutil.copytree(source / 'tiles', staging / 'tiles')
    if (source / 'gallery').is_dir():
        shutil.copytree(source / 'gallery', staging / 'gallery')
    if dest.exists():
        shutil.rmtree(dest)
    staging.rename(dest)
    if audit is not None:
        audit.mkdir(parents=True, exist_ok=True)
        report = {'source': str(source),
                  'files': {name: hashlib.sha256((dest / name).read_bytes()).hexdigest() for name in FILES},
                  'tiles': {kind: {'count': counts[kind], 'bytes': sum(p.stat().st_size for p in (dest / 'tiles' / kind).rglob('*') if p.is_file())} for kind in TILESETS},
                  'gallery': sum(1 for p in (dest / 'gallery').rglob('*') if p.is_file()) if (dest / 'gallery').is_dir() else 0}
        (audit / 'assets.json').write_text(json.dumps(report, indent=2))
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
            print(f'Export is complete: {len(FILES)} files, {counts["rgb"]} RGB and {counts["pv"]} PV tiles in {args.source}')
            return 0
        published = args.dest.resolve() == DEST.resolve()
        counts = sync(args.source, args.dest, AUDIT if published and not is_fixture(args.source) else None, args.allow_fixture)
    except ExportError as error:
        print(error, file=sys.stderr)
        return 1
    print(f'Synced {len(FILES)} files, {counts["rgb"]} RGB and {counts["pv"]} PV tiles to {args.dest}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
