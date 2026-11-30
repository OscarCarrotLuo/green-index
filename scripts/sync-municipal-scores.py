#!/usr/bin/env python3
"""Validate the accepted 16-region municipal score feed and copy it, unchanged, into the site.

  python3 scripts/sync-municipal-scores.py            # validate and publish public/data/municipal_scores.json
  python3 scripts/sync-municipal-scores.py --check    # validate only

Gate: ACCEPTED_RETURN_STATUS.json must name this exact feed (verified_private_feed_sha256) with no errors; otherwise exit 2 (waiting).
Checks: the JSON Schema in FRONTEND_SCORE_HANDOFF.json (Draft 2020-12); contract_sha256 equals the frozen scoring contract;
the regions are exactly the site's 16 ids (src/data.ts) with the same national MSA ranks, so excluded regions cannot return;
no score, percentile or rank appears before status.greenery_ranking_ready. The bytes are copied as they are: no value is
recomputed, rounded or reformatted. The backend refreshes the same producer file (adopt_city_return.py) as cities pass.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
PROJECT = SITE.parent
METRICS = PROJECT / "outputs/vegetation_expansion_2026-11-30/context_metrics"
SOURCE = METRICS / "municipal_scores.json"
# The exact release contracts also travel with the frontend so a clean checkout
# can validate its published feed. Actual publication still requires the private
# producer feed and its acceptance receipt below.
CONTRACTS = SITE / "scripts/contracts"
SCHEMA = CONTRACTS / "municipal-score-schema.json"
CONTRACT = CONTRACTS / "scoring-contract.json"
STATUS = METRICS / "ACCEPTED_RETURN_STATUS.json"
DEST = SITE / "public/data/municipal_scores.json"
CATALOG = SITE / "src/data.ts"


def sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def site_catalog(path: Path = CATALOG) -> dict[str, int]:
    """id -> national MSA population rank, from the cities array in src/data.ts."""
    text = path.read_text()
    head = "export const cities: City[] = "
    start = text.index(head) + len(head)
    end = text.index("\n];", start) + 2
    return {c["id"]: c["populationRank"] for c in json.loads(text[start:end])}


class Waiting(Exception):
    """The adoption worker has not yet published a verified status for this exact feed."""


def verified_status(feed_path: Path, status_path: Path = STATUS) -> dict:
    """Copy only the feed the adoption worker verified: actual SHA equals verified_private_feed_sha256 and errors is empty."""
    status = json.loads(status_path.read_text())
    if status.get("errors"):
        raise Waiting(f"adoption status reports errors: {status['errors']}")
    if status.get("verified_private_feed_sha256") != sha(feed_path):
        raise Waiting("feed SHA differs from verified_private_feed_sha256 (adoption still in progress)")
    return status


def validate(feed_path: Path, schema_path: Path = SCHEMA, contract_path: Path = CONTRACT, catalog: dict[str, int] | None = None, status_doc: dict | None = None) -> dict:
    from jsonschema import Draft202012Validator

    feed = json.loads(feed_path.read_text())
    schema = json.loads(schema_path.read_text())
    errors = sorted(Draft202012Validator(schema).iter_errors(feed), key=lambda e: list(e.path))
    if errors:
        e = errors[0]
        raise ValueError(f"schema: {'/'.join(map(str, e.path)) or '(root)'}: {e.message} ({len(errors)} error(s))")
    if feed["contract_sha256"] != sha(contract_path):
        raise ValueError("contract_sha256 does not match the frozen scoring contract")
    catalog = catalog if catalog is not None else site_catalog()
    ranks = {c["city"]: c["national_msa_population_rank"] for c in feed["cities"]}
    if ranks != catalog:
        extra, missing = sorted(set(ranks) - set(catalog)), sorted(set(catalog) - set(ranks))
        raise ValueError(f"regions or national ranks differ from the site catalog (extra {extra}, missing {missing})")
    status = feed["status"]
    if not status["greenery_ranking_ready"]:
        keys = ["green_score", "green_rank"] + [f"{k}_percentile" for k in status["greenery_weights"]]
        leaked = [c["city"] for c in feed["cities"] if any(c["vegetation"][k] is not None for k in keys)]
        if leaked:
            raise ValueError(f"scores present before the ranking is released: {leaked}")
    measured = sum(c["vegetation"]["measurement_status"] == "accepted" for c in feed["cities"])
    if status_doc is not None:
        if status_doc.get("regions_with_four_measures") != measured or sorted(status_doc.get("pending_regions", [])) != sorted(status["pending_regions"]) \
                or status_doc.get("greenery_ranking_ready") != status["greenery_ranking_ready"]:
            raise ValueError("verified adoption status disagrees with the feed contents")
    return {"measured": measured, "ready": status["greenery_ranking_ready"], "pending": status["pending_regions"], "solar": status["solar_reference_count"]}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--source", type=Path, default=SOURCE)
    ap.add_argument("--dest", type=Path, default=DEST)
    ap.add_argument("--status", type=Path, default=STATUS, help="adoption worker's verified-feed pointer")
    ap.add_argument("--check", action="store_true", help="validate only")
    a = ap.parse_args(argv)
    try:
        status_doc = verified_status(a.source, a.status)
        summary = validate(a.source, status_doc=status_doc)
    except Waiting as exc:
        print(f"WAITING: {exc}", file=sys.stderr)
        return 2
    except ValueError as exc:
        print(f"REFUSED: {exc}", file=sys.stderr)
        return 1
    if not a.check:
        a.dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = a.dest.with_suffix(".json.partial")
        shutil.copyfile(a.source, tmp)
        tmp.replace(a.dest)
        assert sha(a.dest) == sha(a.source)
    dest = a.dest.resolve()
    shown = str(dest.relative_to(SITE)) if dest.is_relative_to(SITE) else str(dest)
    print(json.dumps({"source_sha256": sha(a.source), "published": None if a.check else shown, **summary}, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
