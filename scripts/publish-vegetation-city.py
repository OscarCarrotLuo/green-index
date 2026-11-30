#!/usr/bin/env python3
"""Publish one accepted new-city vegetation return in the existing districts-v1 web format.

  python scripts/publish-vegetation-city.py miami            # verify and publish
  python scripts/publish-vegetation-city.py miami --check    # verify only

Each remote_5070/receipts/accepted/<city>.json is a pointer: its acceptance_sha256 binds the MAC_CITY_ACCEPTANCE.json it names.
The pointer, acceptance, summary, evaluation, districts, provenance file hashes, tile set, pinned geography inputs and counts must
all agree before anything is written. Web files are copied byte for byte; summary.json gains only the durable NAIP registration
(exact frozen item ids from the pinned naip_items.json, descending id) and provenance.json records that adaptation. research.json
marks vegetation complete and solar unavailable. Private source artifacts are only read. Needs geopandas (project venv).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
PROJECT = SITE.parent
EXPANSION = PROJECT / "outputs/vegetation_expansion_2026-11-30"
RECEIPTS = EXPANSION / "remote_5070/receipts/accepted"
RETURNS = EXPANSION / "remote_5070/city_returns"
GEOGRAPHY = EXPANSION / "geography"
QA = EXPANSION / "claude_vegetation_publish"
ALLOWED = ["houston", "atlanta", "washington", "miami", "boston", "detroit", "seattle", "san-diego", "denver", "orlando"]
REGISTER = "https://planetarycomputer.microsoft.com/api/data/v1/mosaic/register"
TILE_PARAMS = {"collection": "naip", "assets": "image", "asset_bidx": "image|1,2,3", "rescale": "0,255"}
VERSION = "vegetation-districts-v1"


def need(ok, why):
    if not ok:
        raise SystemExit(f"REFUSED: {why}")


def sha(p: Path) -> str:
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def read(p: Path):
    return json.loads(Path(p).read_text())


def under(p: Path, root: Path) -> bool:
    return Path(p).resolve().is_relative_to(root.resolve())


def verify(city: str) -> dict:
    need(city in ALLOWED, f"{city} is not an authorized new study area")
    pointer_path = RECEIPTS / f"{city}.json"
    need(pointer_path.is_file(), f"no accepted receipt for {city}")
    ptr = read(pointer_path)
    need(ptr.get("city") == city and str(ptr.get("status", "")).startswith("accepted_citywide_vegetation"), "pointer is not an accepted citywide vegetation return")
    acc_path = Path(ptr["acceptance"])
    need(under(acc_path, RETURNS / city) and acc_path.name == "MAC_CITY_ACCEPTANCE.json", "acceptance path outside this city's returns")
    need(sha(acc_path) == ptr["acceptance_sha256"], "MAC_CITY_ACCEPTANCE.json does not match the pointer's acceptance_sha256")
    acc = read(acc_path)
    need(acc.get("status") == "verified_city_return" and acc.get("city") == city and acc.get("used_for_score") is True, "acceptance is not a verified, score-bound return")
    web = Path(ptr["web_root"])
    need(under(web, acc_path.parent) and Path(acc["web_root"]).resolve() == web.resolve(), "web_root differs between pointer and acceptance")
    for key, name in [("summary_sha256", "summary.json"), ("evaluation_sha256", "evaluation.json"), ("districts_sha256", "districts.geojson")]:
        need(sha(web / name) == acc[key], f"{name} does not match the acceptance")
    need(ptr["summary_sha256"] == acc["summary_sha256"], "pointer and acceptance name different summaries")
    need(ptr["checkpoint_sha256"] == acc["checkpoint_sha256"] and ptr["urban_mask_sha256"] == acc["urban_footprint_sha256"], "checkpoint or urban mask differs")
    need(ptr["native_urban_counts"] == acc["all_municipal_counts"], "pointer counts differ from the acceptance")
    prov = read(web / "provenance.json")
    files = prov["files"]
    present = {str(p.relative_to(web)) for p in web.rglob("*") if p.is_file()} - {"provenance.json"}
    need(present == set(files), f"web files differ from provenance (extra {sorted(present - set(files))[:3]}, missing {sorted(set(files) - present)[:3]})")
    bad = [n for n, h in files.items() if sha(web / n) != h]
    need(not bad, f"{len(bad)} web files differ from provenance hashes, e.g. {bad[:3]}")
    tiles = sorted(p for p in (web / "tiles").rglob("*.png"))
    need(len(tiles) == acc["XYZ_tile_count"] and sorted(int(p.name) for p in (web / "tiles").iterdir() if p.is_dir()) == acc["zooms"], "tile set differs from the acceptance")
    s = read(web / "summary.json")
    need(s["city"] == city and s.get("run_identity") == acc["identity"] == prov["run_identity"], "summary run identity differs")
    need(s.get("geography_bundle_sha256") == ptr["geography"], "summary geography bundle differs from the pointer")
    t, c = s["totals"], acc["all_municipal_counts"]
    need(all(t[k] == c[k] for k in ["observed_land_m2", "tree_m2", "low_vegetation_m2", "land_m2"]), "summary totals differ from the accepted counts")
    need(t["districts"] == acc["official_districts"] == len(s["division"]["ids"]), "district count differs")
    need(str(acc["imagery_year"]) == s["period"] == str(prov["imagery_year"]), "imagery year differs")
    geo = GEOGRAPHY / city
    pinned = prov["inputs"]["files"]
    for name in ["naip_items.json", "boundary.geojson", "water.parquet", "scope.json"]:
        need(sha(geo / name) == pinned[name]["sha256"], f"geography/{city}/{name} differs from the run's pinned input")
    items = sorted(read(geo / "naip_items.json")["items"], key=lambda i: i["id"])
    scope = read(geo / "scope.json")
    need(len(items) == scope["naip_items"] and all(i["properties"]["datetime"][:4] == s["period"] for i in items), "NAIP items do not match the scope and imagery year")
    return {"pointer": pointer_path, "pointer_sha256": sha(pointer_path), "acceptance": acc_path, "acceptance_sha256": ptr["acceptance_sha256"], "acc": acc,
            "web": web, "summary": s, "provenance": prov, "items": items, "scope": scope, "geo": geo}


def imagery_block(v: dict) -> dict:
    city, s, items = v["summary"]["city"], v["summary"], v["items"]
    dates = sorted(i["properties"]["datetime"] for i in items)
    query = {"collections": ["naip"], "ids": [i["id"] for i in items], "sortby": [{"field": "id", "direction": "desc"}]}
    return {"label": f"USDA NAIP {s['period']}", "tile_size": 256, "minzoom": 11, "maxzoom": 18, "period": s["period"], "dates": [dates[0], dates[-1]],
            "attribution": "USDA Farm Service Agency · Microsoft Planetary Computer", "url": "https://planetarycomputer.microsoft.com/dataset/naip",
            "source_items": len(items), "source_item_manifest_sha256": sha(v["geo"] / "naip_items.json"),
            "priority": "Descending item id; first valid pixels match the inference mosaic, which reads items in ascending id and keeps the last valid pixel",
            "rendering": "RGB bands 1,2,3; byte range 0–255; no colour enhancement",
            "registration": {"api": REGISTER, "query": query, "tile_params": TILE_PARAMS,
                             "frozen_query": f"outputs/vegetation_expansion_2026-11-30/geography/{city}/naip_items.json (pinned run input, sorted item ids)",
                             "rule": "Registered by the page at load: the exact NAIP item ids, descending id. No expiring search URL is stored."}}


def bounds(v: dict) -> list[float]:
    """Same rule as the original cities: 2018 city limits minus water, major land pieces (≥2% of the largest), as WGS84 bounds."""
    import geopandas as gpd
    epsg = v["scope"]["epsg"]
    boundary = gpd.read_file(v["geo"] / "boundary.geojson").to_crs(epsg).geometry.union_all()
    water = gpd.read_parquet(v["geo"] / "water.parquet").to_crs(epsg).geometry.union_all()
    land = boundary.difference(water)
    pieces = list(land.geoms) if hasattr(land, "geoms") else [land]
    top = max(p.area for p in pieces)
    major = [p for p in pieces if p.area >= top * .02]
    return [round(x, 6) for x in gpd.GeoSeries(major, crs=epsg).to_crs(4326).total_bounds.tolist()]


def build(v: dict, dest_root: Path) -> dict:
    city, web = v["summary"]["city"], v["web"]
    out = dest_root / city / VERSION
    research_path = dest_root / city / "research.json"
    imagery = imagery_block(v)
    summary = {**v["summary"], "imagery": imagery}
    summary_bytes = (json.dumps(summary, indent=2) + "\n").encode()
    prov = dict(v["provenance"])
    prov["files"] = {**prov["files"], "summary.json": hashlib.sha256(summary_bytes).hexdigest()}
    prov["historical_basemap"] = imagery
    prov["public_adaptation"] = {"summary_source_sha256": v["provenance"]["files"]["summary.json"], "change": "summary.json: imagery registration block added; no other value changed",
                                 "acceptance_sha256": v["acceptance_sha256"], "pointer_sha256": v["pointer_sha256"]}
    research = {"schema_version": 1, "id": city, "name": v["scope"]["name"], "scope": "Administrative city limits", "bounds": bounds(v),
                "components": {"vegetation": {"status": "complete", "base": f"data/{city}/{VERSION}"},
                               "solar": {"status": "unavailable", "base": "", "message": f"Rooftop solar is not part of this study for {v['scope']['name']}."}}}
    if out.exists():
        # Idempotent re-run: the published folder must already equal what would be written.
        same = all((out / n).is_file() and sha(out / n) == h for n, h in v["provenance"]["files"].items() if n != "summary.json")
        same = same and (out / "summary.json").read_bytes() == summary_bytes
        need(same, f"{out} exists with different content; refusing to overwrite")
        return {"published": str(out.relative_to(SITE)), "already_published": True, "public_summary_sha256": sha(out / "summary.json"),
                "public_provenance_sha256": sha(out / "provenance.json"), "research_sha256": sha(research_path) if research_path.exists() else None, "bounds": research["bounds"]}
    part = out.with_name(out.name + ".partial")
    if part.exists():
        shutil.rmtree(part)
    for name in v["provenance"]["files"]:
        if name == "summary.json":
            continue
        (part / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(web / name, part / name)
    (part / "summary.json").write_bytes(summary_bytes)
    (part / "provenance.json").write_text(json.dumps(prov, indent=2) + "\n")
    copied = [n for n in v["provenance"]["files"] if n != "summary.json"]
    need(all(sha(part / n) == v["provenance"]["files"][n] for n in copied), "copy verification failed")
    part.rename(out)
    if research_path.exists():
        old = read(research_path)
        need(old == research, f"{research_path} exists with different content")
    else:
        research_path.write_text(json.dumps(research, indent=2) + "\n")
    return {"published": str(out.relative_to(SITE)), "already_published": False, "files": len(copied) + 2, "research": str(research_path.relative_to(SITE)),
            "public_summary_sha256": sha(out / "summary.json"), "public_provenance_sha256": sha(out / "provenance.json"), "research_sha256": sha(research_path), "bounds": research["bounds"]}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("city")
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--dest", type=Path, default=SITE / "public/data")
    a = ap.parse_args(argv)
    v = verify(a.city)
    result = {"city": a.city, "verified_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"), "acceptance_sha256": v["acceptance_sha256"],
              "pointer_sha256": v["pointer_sha256"], "accepted_summary_sha256": v["acc"]["summary_sha256"], "checkpoint_sha256": v["acc"]["checkpoint_sha256"],
              "web_files_verified": len(v["provenance"]["files"]), "tiles": v["acc"]["XYZ_tile_count"], "districts": v["acc"]["official_districts"],
              "imagery_year": v["acc"]["imagery_year"], "naip_items": len(v["items"]), "evaluation_reference_kind": v["acc"]["evaluation"]["reference_kind"]}
    if not a.check:
        result |= build(v, a.dest)
        (QA / a.city).mkdir(parents=True, exist_ok=True)
        (QA / a.city / "publish_receipt.json").write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps(result, indent=1, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
