"""Copy the building-energy export into the frontend.

Reads ../outputs/building_energy_3d/use_cnn/energy_export (written by the research pipeline) and
replaces public/data/philadelphia/buildings-3d. Never writes to the source.

    python3 scripts/sync-building-energy.py            # validate, then copy
    python3 scripts/sync-building-energy.py --check    # validate only
    python3 scripts/sync-building-energy.py --source DIR --dest DIR
"""
from pathlib import Path
import argparse
import hashlib
import json
import shutil
import sys

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'outputs/building_energy_3d/use_cnn/energy_export'
DEST = ROOT / 'public/data/philadelphia/buildings-3d'
AUDIT = ROOT / '.impeccable/review/building-energy-3d'
FILES = ['summary.json', 'districts.json', 'evaluation.json', 'buildings.csv']


class ExportError(ValueError):
    pass


def _ascending(values):
    return isinstance(values, list) and all(isinstance(v, (int, float)) for v in values) and values == sorted(values)


def check_summary(s):
    problems = []
    classes = s.get('classes')
    if not isinstance(classes, list) or not classes:
        problems.append('summary.classes must be a non-empty list')
    else:
        for c in classes:
            if not isinstance(c.get('code'), int) or c['code'] < 1:
                problems.append(f'summary.classes: code must be an integer from 1 ({c!r})')
            if 'label' not in c:
                problems.append(f'summary.classes: label missing ({c!r})')
            if c.get('eui_ref') is not None and not isinstance(c['eui_ref'], (int, float)):
                problems.append(f'summary.classes: eui_ref must be a number or null ({c!r})')
    city = s.get('city') or {}
    for key in ['buildings', 'modeled_buildings', 'energy_gwh']:
        if not isinstance(city.get(key), (int, float)):
            problems.append(f'summary.city.{key} must be a number')
    breaks = s.get('breaks') or {}
    for key in ['e', 'eui']:
        if not _ascending(breaks.get(key)):
            problems.append(f'summary.breaks.{key} must be ascending numbers')
    tiles = s.get('tiles') or {}
    if not (isinstance(tiles.get('bounds'), list) and len(tiles['bounds']) == 4):
        problems.append('summary.tiles.bounds must be [west, south, east, north]')
    for key in ['minzoom', 'maxzoom']:
        if not isinstance(tiles.get(key), int):
            problems.append(f'summary.tiles.{key} must be an integer')
    return problems


def check_districts(d):
    rows = d.get('districts') if isinstance(d, dict) else d
    if not isinstance(rows, list) or not rows:
        return ['districts.json must be a non-empty list (or {"districts": [...]})']
    problems = []
    for row in rows:
        if 'id' not in row:
            problems.append(f'districts.json: id missing ({row!r})')
        for key in ['buildings', 'modeled_buildings', 'energy_gwh', 'energy_gwh_km2']:
            if not isinstance(row.get(key), (int, float)):
                problems.append(f'districts.json {row.get("id")}: {key} must be a number')
    return problems


def check_tiles(folder, summary):
    tiles = sorted(folder.glob('*/*/*.pbf')) if folder.is_dir() else []
    if not tiles:
        return ['tiles/{z}/{x}/{y}.pbf missing'], 0
    problems = []
    zooms = {int(p.parts[-3]) for p in tiles}
    t = summary.get('tiles') or {}
    if isinstance(t.get('minzoom'), int) and isinstance(t.get('maxzoom'), int):
        outside = sorted(z for z in zooms if not t['minzoom'] <= z <= t['maxzoom'])
        if outside:
            problems.append(f'tiles at zoom {outside} fall outside summary.tiles minzoom/maxzoom')
    # Static hosting cannot set Content-Encoding, so tiles must be stored uncompressed.
    sample = tiles[:: max(1, len(tiles) // 50)]
    if any(p.read_bytes()[:2] == b'\x1f\x8b' for p in sample):
        problems.append('tiles are gzip-compressed; export them uncompressed')
    return problems, len(tiles)


def validate(source):
    missing = [f for f in FILES if not (source / f).is_file()]
    if missing:
        raise ExportError(f'Missing in {source}: {", ".join(missing)}')
    loaded = {}
    for name in ['summary.json', 'districts.json', 'evaluation.json']:
        try:
            loaded[name] = json.loads((source / name).read_text())
        except json.JSONDecodeError as error:
            raise ExportError(f'{name} is not valid JSON: {error}') from error
    problems = check_summary(loaded['summary.json']) + check_districts(loaded['districts.json'])
    if not isinstance(loaded['evaluation.json'], dict):
        problems.append('evaluation.json must be an object')
    tile_problems, tile_count = check_tiles(source / 'tiles', loaded['summary.json'])
    problems += tile_problems
    if problems:
        raise ExportError('Export does not match the contract:\n- ' + '\n- '.join(problems))
    return tile_count


def is_fixture(source):
    meta = json.loads((source / 'summary.json').read_text()).get('metadata') or {}
    return bool(meta.get('fixture'))


def sync(source, dest, audit=None, allow_fixture=False):
    tile_count = validate(source)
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
    if dest.exists():
        shutil.rmtree(dest)
    staging.rename(dest)
    if audit is not None:
        audit.mkdir(parents=True, exist_ok=True)
        tiles = [p for p in (dest / 'tiles').rglob('*.pbf')]
        report = {
            'source': str(source),
            'files': {name: hashlib.sha256((dest / name).read_bytes()).hexdigest() for name in FILES},
            'tiles': {'count': len(tiles), 'bytes': sum(p.stat().st_size for p in tiles)},
        }
        (audit / 'assets.json').write_text(json.dumps(report, indent=2))
    return tile_count


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--source', type=Path, default=SOURCE)
    parser.add_argument('--dest', type=Path, default=DEST)
    parser.add_argument('--check', action='store_true', help='validate the export without copying')
    parser.add_argument('--allow-fixture', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    try:
        if args.check:
            count = validate(args.source)
            print(f'Export is complete: {len(FILES)} files and {count} tiles in {args.source}')
            return 0
        published = args.dest.resolve() == DEST.resolve()
        count = sync(args.source, args.dest, AUDIT if published and not is_fixture(args.source) else None, args.allow_fixture)
    except ExportError as error:
        print(error, file=sys.stderr)
        return 1
    print(f'Synced {len(FILES)} files and {count} tiles to {args.dest}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
