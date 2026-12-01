# American Green Index

An interactive urban atlas for the MUSA 6950 final project. [Hosted website](https://oscarcarrotluo.github.io/green-index/) · [Local preview](http://127.0.0.1:5173/green-index/#/)

## Explore

- Sixteen selected municipal study regions, a U.S. overview and draggable glass city archive.
- Vegetation and tree-canopy maps, official district comparisons and pixel-level model results for every region.
- A greenery ranking based on four equal-weight measures, with raw values and economic context.
- Three accepted rooftop solar maps (Philadelphia, San Francisco and Dallas–Fort Worth), plus preliminary products for New York, Los Angeles and Chicago.
- Schematic 3D vegetation generated from each city's canopy classification near the map view.

The study uses administrative city boundaries, with Dallas + Fort Worth combined. Metropolitan population ranks are navigation context. Vegetation scores are relative to these 16 regions; solar comparisons use their own three-region reference group. Income is context only.

## Research story

The homepage has 15 fullscreen steps. The national atlas, city archive, vegetation ranking and ranked table lead into image-to-district classification, side-by-side cities, validation and the existing 3D tour. The solar chapter follows with accepted results, six places, error cases, review and labels, and before/after comparisons. Efficiency and the human-and-agent workflow close the story.

Figures use registered research imagery and paired exports. The label workflow separates human object decisions and pixel labels from the retrospective 32-case vision–language model pilot; that pilot changed no labels or maps. Future review routing is marked as proposed. Detailed definitions, sensitivity analysis, validation tables and case galleries are in the 12-section Methodology page. Data combines the searchable 16-region catalog with accepted metrics, product status, downloads and sources.

The shared header and favicon use the approved flat leaf/PV mark. The existing Urbanist type, blue-charcoal background, silver glass and green selection remain the visual system. [DESIGN.md](DESIGN.md), [.impeccable/design.json](.impeccable/design.json) and the [homepage surface brief](.impeccable/surfaces/src-home-tsx.md) record the implementation.

## Local development

Requires Node.js 24 and pnpm 11.25.0. The data-adapter tests also use Python 3.12+ and `requirements-test.txt`.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev
```

Open the printed URL ending in `/green-index/`.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-test.txt
pnpm check
pnpm test
pnpm build
pnpm preview
```

The production output is `dist/`. Routes use URL hashes and the Vite base is `/green-index/`. Internet access provides aerial/vector basemaps; WebGL supports maps and the 3D archive. City model classifications and score files are local static assets.

## Data and folders

| Path | Contents |
|---|---|
| `src/` | Homepage, archive, ranking, data/method pages and research maps |
| `src/cityResearch/` | Shared city-data parsing, vegetation and solar views |
| `src/philadelphia/` | Philadelphia view and shared scientific/3D helpers |
| `src/story/` and `src/method/` | Homepage research steps and detailed Methodology sections |
| `public/data/home-story/` | Registered story manifests, solar case assets, workflow and efficiency evidence |
| `public/data/<city>/research.json` | Active versioned layers for each city |
| `public/data/municipal_scores.json` | Accepted 16-region metrics and greenery ranking |
| `public/data/<city>/<version>/` | Current map tiles, summaries, evaluation and download files |
| `scripts/` | Data adapters and publication scripts |
| `tests/` | Scientific-data adapters, routing and rendering logic checks |
| `../outputs/website_release_2026-11-30/` | Integration, performance and release receipts |
| `../outputs/homepage_story_2026-11-30/` | Story review, bounded fix verdict, screenshots and raster provenance |
| `../archive/website-release-2026-11-30/` | Superseded files preserved outside the web bundle |

Some inherited SF candidate images retain their original `solar-local-v3/candidates/` URLs because the current reviewed release references them. These are active assets, not an alternative citywide result. Raw imagery, training checkpoints, machine caches and private run directories are kept outside this repository.

## Model and score

The vegetation model follows the course's four-band/four-class U-Net, with local adaptation and spatially separated validation. Greenery score inputs are vegetation share, tree-canopy share, urban-area vegetation share and vegetation area per 2018 resident; each contributes 25% after percentile ranking across 16 regions. Economic context does not change the score.

Solar models and imagery differ by city. The map's model details identify the source year, architecture, checkpoint, reference interpretation and evaluated scope. Preliminary candidate or sample predictions do not become citywide coverage estimates. The separate three-city solar reference uses equal weights for roof use and PV area per resident.

3D trees illustrate the mapped canopy. Their height and shape are schematic, not tree inventory measurements. Ground classification and scientific area totals remain the 2D model output.

## GitHub Pages

The existing GitHub Actions workflow tests, builds and deploys each push to `main`. Release verification should distinguish the local preview, the pushed commit and the completed hosted deployment. Hash-based routes support direct links, for example `/green-index/#/city/houston/vegetation`.

## Attribution

- Aerial classification imagery: USDA NAIP and the city-specific orthophotography listed in each export.
- Boundaries and population: Census TIGER/Line, 2014–2018 ACS and the official local district sources recorded with each city.
- Context imagery: Esri World Imagery and attributed providers.
- Context vector map: OpenStreetMap via OpenFreeMap.
- Fonts: Urbanist and retained Manrope files with their SIL Open Font Licenses in `public/fonts/`.
- Interface inspiration: Rondesignlab's ClauseOS visual study; this atlas is independently implemented with project research data.
