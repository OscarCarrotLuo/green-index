#!/usr/bin/env python3
"""Write a small 3D-view file for each study area's published vegetation export (no science values are created or changed).

  /Users/carrot_ask/.cache/philadelphia-pilot-venv/bin/python scripts/build-vegetation-3d-views.py [city ...]

For every city with a complete `vegetation-districts-v1` export (Philadelphia keeps its own vegetation-3d/summary.json), this reads the
published zoom-15 U-Net class tiles and districts and writes public/data/<city>/vegetation-3d.json:
  - the class tile template and the exact tree / grass-shrub colours the browser looks for (verified in the tiles);
  - the city bounding box (research.json) that limits where trees are placed;
  - a starting local view: the z15 tile fully inside the city, with 25–55 % tree pixels and at most 35 % grass/shrub, closest to the
    density-weighted centre of the districts (district label points weighted by 1 / area, i.e. the compact central districts).
Trees are drawn in the browser from the class tiles near the view; this file holds no tree geometry.
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import Point, box, shape
from shapely.ops import unary_union

SITE = Path(__file__).resolve().parents[1]
DATA = SITE / "public/data"
TREE, LOW = (40, 115, 76), (175, 199, 107)
Z = 15
CITIES = ["new-york", "los-angeles", "san-francisco", "chicago", "dallas-fort-worth", "houston", "atlanta", "washington", "miami",
          "boston", "detroit", "seattle", "san-diego", "denver", "orlando"]


def tile_bounds(x: int, y: int, z: int):
    n = 2 ** z
    lon = lambda t: t / n * 360 - 180
    lat = lambda t: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * t / n))))
    return lon(x), lat(y + 1), lon(x + 1), lat(y)


def build(city: str) -> dict:
    research = json.loads((DATA / city / "research.json").read_text())
    veg = research["components"]["vegetation"]
    assert veg["status"] == "complete", f"{city}: vegetation not complete"
    rel = veg["base"]
    export = SITE / "public" / rel
    summary = json.loads((export / "summary.json").read_text())
    template = summary["tiles"]["url"]
    assert template == "tiles/{z}/{x}/{y}.png" and summary["tiles"]["maxzoom"] >= Z, f"{city}: unexpected tile template"
    districts = json.loads((export / "districts.geojson").read_text())["features"]
    city_shape = unary_union([shape(f["geometry"]) for f in districts])
    # Density-weighted centre: compact districts (small area for equal representation) sit in the dense core.
    weights = [(1 / max(f["properties"].get("area_km2") or shape(f["geometry"]).area, 1e-9), f["properties"]["label"]) for f in districts]
    tw = sum(w for w, _ in weights)
    cx, cy = sum(w * p[0] for w, p in weights) / tw, sum(w * p[1] for w, p in weights) / tw
    best, colours = None, {"tree": 0, "low": 0}
    for path in sorted((export / "tiles" / str(Z)).glob("*/*.png")):
        x, y = int(path.parent.name), int(path.stem)
        b = tile_bounds(x, y, Z)
        if not city_shape.contains(box(*b)):
            continue
        a = np.asarray(Image.open(path).convert("RGBA"))
        rgb, alpha = a[..., :3].astype(int), a[..., 3]
        tree = (alpha > 0) & (np.abs(rgb - TREE).max(-1) <= 8)
        low = (alpha > 0) & (np.abs(rgb - LOW).max(-1) <= 8)
        colours["tree"] += int(tree.sum()); colours["low"] += int(low.sum())
        ts, ls = tree.mean(), low.mean()
        if not (0.25 <= ts <= 0.55 and ls <= 0.35):
            continue
        mx, my = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        d = math.hypot((mx - cx) * math.cos(math.radians(cy)), my - cy)
        if best is None or d < best[0]:
            best = (d, x, y, round(float(ts), 4), round(float(ls), 4), (round(mx, 6), round(my, 6)))
    assert colours["tree"] > 0 and colours["low"] > 0, f"{city}: class colours not found in the tiles"
    assert best, f"{city}: no z15 tile meets the view rule"
    _, x, y, ts, ls, centre = best
    w, s, e, n = research["bounds"]
    return {
        "schema": "vegetation-3d-view-v1",
        "city": city,
        "name": research["name"],
        "center": list(centre),
        "view": {"zoom": 15.6, "pitch": 58, "bearing": -28},
        "bbox": [w, s, e, n],
        "classes": {"tiles": f"{rel}/tiles/{{z}}/{{x}}/{{y}}.png", "zoom": Z, "tree_rgb": list(TREE), "low_rgb": list(LOW),
                    "summary_sha256": hashlib.sha256((export / "summary.json").read_bytes()).hexdigest()},
        "buildings": {"source": "openstreetmap",
                      "note": "Context only: OpenStreetMap buildings via OpenFreeMap (OpenMapTiles render_height; a default where no height is mapped)."},
        "heights": {
            "tree": "Schematic: trees are placed in the browser about every 7 m inside the U-Net tree canopy of the zoom-15 class tiles near the view; crown and height grow with distance from the canopy edge. The U-Net maps extent, not single trees or height.",
            "low": "Grass and shrubs are one U-Net class, shown flat on the ground from the class tiles.",
            "buildings": "OpenStreetMap building heights where mapped; context, not part of the vegetation measurement.",
        },
        "selection": {"tile": [Z, x, y], "tree_share": ts, "grass_shrub_share": ls, "density_centre": [round(cx, 6), round(cy, 6)],
                      "rule": "z15 tile fully inside the districts with 25–55% tree and ≤35% grass/shrub pixels, closest to the 1/area-weighted district label centre"},
    }


def main(argv: list[str]) -> int:
    for city in argv or CITIES:
        doc = build(city)
        out = DATA / city / "vegetation-3d.json"
        out.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
        print(city, doc["center"], doc["selection"]["tree_share"], doc["selection"]["grass_shrub_share"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
