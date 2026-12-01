# Sixteen-region atlas integration

The frontend uses 16 administrative study regions; Dallas and Fort Worth are combined. `public/data/<city>/research.json` identifies the current vegetation and solar exports. Philadelphia retains its dedicated view; the other cities share `src/cityResearch/`.

## Data roles

| Product | Website use | Scientific meaning |
|---|---|---|
| `municipal_scores.json` | Ranking, raw metrics and archive cards | Four greenery percentiles, equal weights, across 16 regions; economic context is separate |
| Vegetation summary + district CSV | City/district values and model details | Counts from accepted native 1 m classifications |
| `districts-display.geojson` | Lightweight map boundaries | Display-only topology repair/simplification; original district properties remain identical |
| `districts.geojson` | Original geometry download | Full original district export |
| Class PNG tiles | Flat pixel layer and schematic tree placement | Accepted tree-canopy and grass/shrub extent |
| Completed solar exports | Philadelphia, SF, Dallas–Fort Worth maps | Model-predicted PV area over the export's observed roof denominator |
| `solar-preliminary-v1/metadata.json` | NYC, LA and Chicago preliminary maps | Actual candidate/sample predictions, with citywide PV percentage left null |

The original six-region integration log is preserved outside the release repository at `../archive/website-release-2026-11-30/documentation-before/green-index/MULTICITY_INTEGRATION.md`.

## Solar availability and scope

`src/solarAvailability.ts` controls the Solar option across the archive, data cards, lens rail and direct routes. A city with no published solar product has no Solar option; its old solar route resolves to vegetation.

- **Completed:** Philadelphia (2018), SF (2022), Dallas–Fort Worth (2015).
- **NYC preliminary:** completed 2018 citywide candidate scan, 51 district overview features, 83,513 candidate-group centers in 31 viewport partitions, plus five native-mask examples. These are screening candidates, not a coverage estimate.
- **LA preliminary:** one registered 2017 control block, with its original image and roof prediction; the older partial survey is represented only as a coarse grid.
- **Chicago preliminary:** predictions at 12 held-out 2018 test sites, covering 48 evaluated cores.
- **Other ten regions:** vegetation only.

The preliminary contract is `metadata.json` with `map`, `layers` and `scenes`. Local paths resolve relative to the export directory. Native image corners are NW, NE, SE, SW. NYC's small `group-tile-index.json` selects intersecting partitions at detailed zoom; it does not require downloading every candidate at city scale.

## Vegetation 3D

The shared 3D view reads the current city's accepted canopy class tiles near the map view. GPU instances draw schematic crowns and trunks, with ground grass/shrub from the class raster. Context buildings may use official Philadelphia footprints or OpenStreetMap. Heights and individual tree count are visualization parameters, not measured inventories or additional index inputs.

Keep loads, decoded tiles and GPU instances bounded to the viewport. Release resources when leaving the view. The 2D class areas and score feed do not change when the 3D view is toggled.

## Loading and deployment

The homepage research story and Methodology page read `public/data/home-story/vegetation/story.json`, `solar/story.json`, `agents/workflow.json`, `agents/efficiency.json` and `methodology/index.json`. Solar case rasters are bundled under `home-story/solar/`; vegetation and Methodology galleries also reference the existing city exports. These presentation manifests retain the accepted metrics and registered imagery. They do not publish new scientific results. Data downloads continue to use `municipal_scores.json` and the active products listed by each city's `research.json`.

- Versioned data and parsed results can be reused between visits; dynamic source registration remains separate.
- SF solar display outlines use viewport-loaded gzip partitions. The original downloadable `detections.geojson` remains available, and each original feature is preserved unchanged in the partitions.
- Original NAIP registration is renewed at runtime when needed; a failed original-image service must not hide accepted local classification data.
- DFW's 2015 imagery proxy is available in the local preview only. The hosted site keeps accepted measurements and outlines over correctly credited context imagery.
- Do not restore the archived Philadelphia trial/v1/v2 export folders. Current v3 results, compact model-comparison data and roof footprints are the active sources.

## Verification and release records

The current intake, display-geometry checks, original/published file manifests, performance measurements, screenshots and deployment receipts live in `../outputs/website_release_2026-11-30/`. Scientific acceptance for the 16-region vegetation feed is in `../outputs/vegetation_expansion_2026-11-30/`.

The 15-step homepage extension, Data/Methodology refinement and flat leaf/PV identity have separate records in `../outputs/homepage_story_2026-11-30/`: `HOMEPAGE_STORY_FEEDBACK.json`, `FIX_BATCH_RESULT.json`, `INDEPENDENT_FIX_VERDICT.json`, `RASTER_PROVENANCE.json`, the final/fix-batch screenshots and `DOCUMENTATION_REPORT.json`. The independent verdict resolves F01–F04 at that bounded scope; it is not a hosted-deployment receipt.

The score-sync tests run against committed data and bundled contracts, using temporary acceptance fixtures. Actual publishing still requires the private producer's matching acceptance receipt. GitHub Actions installs the Python test requirements, runs the tests and builds the site before deploying Pages.
