---
name: "American Green Index"
description: "An immersive metropolitan atlas in blue charcoal, silver glass and Harmony Green selection over living geographic imagery."
colors:
  harmony-green: "#8bebaa"
  blue-charcoal: "#080e16"
  silver-ink: "#ecf2fa"
  muted-silver: "#b2b8bf"
  fine-line: "#e4eaf21c"
  dossier-green: "#1f6235"
  pill-ink: "#0b2416"
  action-mint: "#bce4c5"
  action-ink: "#173720"
  round-action-mint: "#bfeacc"
  round-action-ink: "#173a25"
  satellite: "#e2e9e3"
  solar: "#f4cc75"
  buildings: "#b3bfdc"
  leaf-shade: "#3e9e66"
  vegetation: "#a8dbaf"
typography:
  display:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "clamp(56px, 5vw, 72px)"
    fontWeight: 430
    lineHeight: 1.02
    letterSpacing: "-.04em"
  city-display:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "clamp(46px, 5vw, 72px)"
    fontWeight: 420
    lineHeight: 1.1
    letterSpacing: "-.035em"
  headline:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "40px"
    fontWeight: 450
    lineHeight: 1.2
    letterSpacing: "-.025em"
  title:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "24px"
    fontWeight: 450
    letterSpacing: "-.025em"
  body:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.7
  reading:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.8
  label:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "14px"
    fontWeight: 400
  fine:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "12px"
    fontWeight: 400
  metric:
    fontFamily: "Urbanist, sans-serif"
    fontSize: "40px"
    fontWeight: 400
    lineHeight: 1.1
rounded:
  input: "12px"
  file: "13px"
  locator: "14px"
  panel: "16px"
  pill: "999px"
  circle: "50%"
spacing:
  tight: "8px"
  compact: "12px"
  small: "16px"
  control: "20px"
  panel: "24px"
  wide: "32px"
  page: "clamp(28px, 4.5vw, 80px)"
components:
  brand-mark:
    width: "27px"
    height: "27px"
  button-primary:
    backgroundColor: "{colors.action-mint}"
    textColor: "{colors.action-ink}"
    rounded: "{rounded.pill}"
    padding: "16px"
    width: "100%"
  button-glass:
    textColor: "{colors.silver-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "13px 19px"
  button-round:
    backgroundColor: "{colors.round-action-mint}"
    textColor: "{colors.round-action-ink}"
    rounded: "{rounded.circle}"
    width: "47px"
    height: "47px"
  navigation:
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "5px"
  search-input:
    rounded: "{rounded.input}"
    padding: "14px 16px"
  status-chip:
    rounded: "{rounded.pill}"
    padding: "12px 16px"
  glass-panel:
    textColor: "{colors.silver-ink}"
    rounded: "{rounded.panel}"
  layer-rail:
    rounded: "{rounded.pill}"
    padding: "7px"
  switch:
    width: "32px"
    height: "19px"
    padding: "3px"
  archive-file:
    rounded: "{rounded.file}"
    padding: "22px"
    width: "240px"
    height: "326px"
---

# Design System: American Green Index

## Overview

**Creative North Star: "A spatial atlas of living cities"**

The ClauseOS-inspired world pairs a blue-charcoal ground with silver transparent glass, geometric Urbanist lettering and luminous green selection. Geographic imagery remains visible through and around the controls. The American Green Index identity and English interface carry across the national atlas, city maps and Data and Methodology pages.

Depth comes from translucent material, fine lit rims and a physical archive rack. Active objects gain color and face the visitor; quiet controls use recessed pills and slender line icons. The interface supports an immersive desktop presentation while keeping labels, research status and keyboard controls explicit.

**Key Characteristics:**

- Blue-charcoal ground, silver text and Harmony Green interaction cues; one large saturated green surface per screen.
- Transparent glass with directional light, soft ambient shadows and fine rims.
- Urbanist throughout, with light display weights and compact operational labels.
- A cyclic archive rack whose selected file turns toward the viewer.

## Colors

The palette combines a near-black blue-charcoal ground, cool silver text and pale green light. Neutrals carry no green cast, so green reads as signal. The frontmatter records the implemented color values; the descriptions below explain their roles.

### Primary

- **Harmony Green** marks keyboard focus, the selected ruler tick and pill, map markers and active interaction cues.
- **Dossier Green** (`.green-surface`) is the large saturated surface, at most one or two per screen, with white text at AA contrast or better. It carries the index formula on the methodology page and the headline value in the Philadelphia results panel. It never encodes a score.

### Secondary

- **Solar** is the warm gold layer accent.
- **Vegetation** is the leaf-green layer accent.

These semantic colors appear in layer icons, legends and geographic context. They are not a decorative multi-accent theme.

### Neutral

- **Blue Charcoal** is the page background.
- **Silver Ink** is the main interface text.
- **Muted Silver** supports body copy and secondary information.
- **Fine Line** is the translucent divider color.
- **Satellite** is the neutral accent for the satellite lens.
- **Leaf Shade** is the shaded side of the leaf mark, beside its Harmony Green lit side. It is an identity detail, not a new surface palette.

**The Selection Rule.** Use Harmony Green and the green file material to identify interaction and selection; they do not certify environmental performance. Data availability uses shape instead: a hollow ring is pending, a filled dot is attached data.

## Typography

**Display and body font:** Urbanist, with a sans-serif fallback. The local variable font supplies weights from 100 through 900 and uses swap loading.

Large headings use light intermediate weights and tight tracking. Operational text stays compact and sentence case. Sizes come from one six-step scale, exposed as `--fs-xs` through `--fs-2xl`: 12 / 14 / 16 / 24 / 40 / 72px. Metadata and labels use 14px on desktop; 12px is reserved for attribution, the brand sub-label, tooltips and chart axis labels, and is the floor in narrow fallbacks. Display headings scale fluidly up to 72px.

The atlas display emphasizes its final word with pale green. City titles are separate from the longer MSA name beneath them. Page headings on the data and methodology pages scale fluidly up to 72px; section headings use the 40px headline (weight 450, line height 1.1); supporting paragraphs use the reading role. Introductory paragraphs use two-tone emphasis: muted text with key phrases in Silver Ink at the same weight. Metric values use tabular numbers; units remain adjacent in smaller text. The archive's WebGL texture also uses Urbanist, sized so the selected file renders at roughly 12 / 14 / 24 / 40px, and reduces long city names to fit the card.

## Layout

Desktop is the commissioned device class; dedicated mobile design is deferred. The implementation includes a readable narrow-screen fallback without establishing a separate mobile design language.

The homepage is a fixed seventeen-step deck below the sticky header (104px; 88px up to 1000px; 82px up to 760px): the page itself never scrolls, one wheel gesture, key or swipe moves one step, a step with several views (imagery and classes, cities, held-out windows) walks those views first, and a step taller than the screen scrolls inside itself first (see Homepage research story). The archive deck and the ranking chart scale with viewport height so each step fits at 1440 × 900 and 1280 × 720.

A shared fluid page gutter aligns the header, atlas, archive dossier and city controls. The primary content limit is 1680px; the header has a 1800px limit. At wide desktop sizes the atlas uses a 30% / 70% text-to-map grid, and the archive spans the content width. The geographic map and archive are large surfaces with room around their controls.

The city map fills the viewport (100svh, minimum height 700px); its full-height results panel, lens rail, map tools and attribution row follow the City maps section below. Glass marks what can be pressed, so the scale bar and attribution, which are information, carry no material. Data (`#/data`) and methodology (`#/method`) are full pages beneath the sticky header, not drawers. The data page lays the 16 study areas out as cards in a four-column grid (three at 1200px, two at 1000px, one below 760px).

At 1200px the layout tightens gaps and controls. At 1000px the atlas becomes a stacked composition and city results follow the map. The WebGL archive is enabled from 761px, and from 560px on devices with a fine hovering pointer (a narrow desktop window); phones and narrower layouts use the projected archive, with cropped wings to keep the selected file legible. At 760px the gutter becomes 22px; below 480px the header brand wraps to two short lines so Atlas, Data and Methodology stay on one row. At 1600px and above the atlas and archive receive more vertical space. These are implemented breakpoints, not a claim that a dedicated mobile design has been completed.

## Elevation & Depth

Glass combines a directional translucent gradient, three inset rim highlights and an ambient shadow. The common surface uses blur (24px) and saturation (120%); the city insight bar uses blur (20px) and saturation (125%). The sidecar carries the exact gradient-bearing component snippets and shadow values, because the frontmatter schema does not model these treatments.

**The Material Rule.** Retain transparency, lit inset edges and soft shadows together when extending a glass control. The map remains perceptible behind it.

**Frosted glass.** Following the reference's semi-transparent panels, `.frost` (silver) and `.frost-smoke` (dark) pair a translucent fill and a 20px backdrop blur (150% saturation) with a 1px light edge, a lit top rim and one diagonal sheen. They are used only where something sits behind them to blur: city cards (the lower half of each single card is frosted over its own aerial image, flush with the card edges and with a dark base so text keeps AA contrast over bright imagery), the data toolbar (in the page flow, never over the cards), data notes, method cards and the Philadelphia results panel, legend and hover card over the map. The data and method pages carry a faint dot grid and two soft glows so the glass reads against the ground.

The archive uses one orthographic 3D scene. Transparent extruded files share a lean while their yaw opens toward the rack ends; the selected file moves forward, enlarges and faces the camera. Side files use silver transparent textures, while the selected texture gains a green gradient. This is structural depth rather than a drop-shadow substitute.

State transitions use the shared easing curve (cubic-bezier(.16, 1, .3, 1)). Most control changes take 0.2–0.35s; both archive renderers instead use the same continuous rack pose, orthographic camera and exponential settling curve (rate 13). The fallback projects the same textured faces onto keyboard-accessible buttons; it adds no second transition. Its desktop stage is 440px high, narrowing to 408px at 1000px. Reduced motion removes CSS animation and transitions, disables route transitions and makes the rack settle immediately.

## Shapes

The general glass panel is a softly rounded rectangle. Inputs, locator panels and archive files use the nearby, slightly tighter corner values recorded in the frontmatter. Navigation and lens controls use full pills, while single icon actions use circles.

Fine inset lines describe transparent edges. Vertical separators divide nearby information within a common material; controls are not enclosed in heavy outlines. Geographic markers use concentric circles, and the identity mark is the flat leaf-and-module geometry described under Brand mark.

## Components

### Brand mark

One flat leaf at 45° with a pointed tip, drawn from two mirrored curves and cut by a single curved midrib that leans toward its upper edge and stops short of the tip; from there the tone boundary runs on to the tip. The upper side is lit in Harmony Green and the lower side sits in Leaf Shade, so the leaf reads as sunlit: light stands for the solar half of the atlas without a second icon. The midrib cut is real transparency, so the mark sits on any glass. It follows the habits of strong leaf marks: one bold silhouette, a negative-space midrib, geometric curves and a two-tone split for light, with no stem, veins or outline to blur at small sizes. Pure SVG geometry in a 32-unit box, legible from 16px (favicon, on a dark rounded square) to the 27px desktop header mark inside the existing glass circle (23px in the narrow header). It replaces the earlier leaf-and-module mark.

### Buttons

The filled action is pale mint with dark text and a full pill shape. The catalog control is a glass pill with an icon, label and count. The round map-entry action uses a diagonal vector arrow and rotates on hover; the atlas exploration arrow moves down slightly on hover. These transforms are removed for reduced motion.

Interactive controls retain the shared focus ring (2px Harmony Green, 5px offset). Disabled buttons reduce opacity to .45. The filled download action has no separate hover treatment in the source; the sidecar preserves that behavior rather than inventing a variant.

### Navigation and lens rail

The main navigation sits in a recessed pill. Its active item gains a slightly brighter glass fill and inset highlight. Hover increases text brightness and adds a faint fill. The navigation reads Atlas, Data and Methodology, in text only, and sits at the true centre of the header from 761px (a three-column grid with the brand left and Ask Atlas right). At the right, a compact recessed field labelled Ask Atlas, with no icon, replaces the former Find a city link (city search stays on the Data page): focusing it opens `#/ask` with the page's question field focused and anything typed kept; on `#/ask` it only moves focus there. It narrows from 228px to 160px by 1000px, becomes a short Ask Atlas text link below 760px, and below 480px, where the compact header has no room, a mint Ask Atlas text button at the lower right opens `#/ask` instead (not on city maps or on `#/ask`). A city map highlights the section it was opened from: Data when reached from a data card (its back link then returns to that card, `#/data/<city>`), Atlas otherwise. The section rides in `history.state`, so lens changes, reload and back/forward keep it. The city lens rail uses the same pill language, a brighter selected segment and a semantic icon color. The three lens links are the entire city rail. Basemap and opacity use fixed defaults.

### Inputs and switches

City search is an inset translucent field with a line icon, muted placeholder and bright entered text. The opacity control uses a native range input with a pale-green accent. The satellite switch is a small pill whose circular thumb translates horizontally; its on-state changes the track color. Focus remains visible through the common control rule.

### Status, locator and results surfaces

Research status is a quiet glass pill with a status ring and an explicit label. The locator pairs city identity with an entry action. The city results panel groups the current lens, its definition and year, the citywide value and the study scope. Missing metrics remain an em dash accompanied by explanatory status text; color or elevation does not imply validation.

### Cyclic city archive

The selected plate displays the city, its states and metropolitan population; no MSA code is shown anywhere on the site. Both WebGL and DOM fallback presentations use the same population label and unit. All 16 study areas remain in the continuous cyclic selection model. Dragging and horizontal wheel motion scrub the rack; release settles it. The rack is ordered by Census region (Northeast, Midwest, South, West) and by population rank within each region, so its order never reads as a performance ranking. Left and right arrow keys move selection, Enter opens the selected city, and the region ruler supplies named direct selections.

The archive ruler is a single row of evenly spaced ticks, one per city in rack order, with no region gaps and no labels at rest. It is a slider: drag along it, click a tick, or use the arrow, Home and End keys. The selected city rides above its tick in a Harmony Green pill with a short drop line; other city names appear on hover. The data page's selected region chip uses the same pill. The dossier below is a neutral glass button that follows the same selected city and shows its vegetation index and rank, green cover, tree canopy and rooftop solar status (measured share, Preliminary, or a dash); left alone, the rack advances on its own. The WebGL and projected fallback rack remain in the application scene; static sidecar specimens cover the shared controls.

### City index chart

The ranking step pairs its heading, status and one-line definition with a single-series column chart on a glass surface: neutral silver columns ordered by rank, at most 24px wide, 4px rounded caps, square at the baseline, recessive gridlines at 0/25/50/75/100. Columns are buttons that open their city; hover or focus turns a column Harmony Green and fills the focus bar below the chart with that city's rank, index, imagery year and four measures, and when left alone the focus walks down the ranking. The next step keeps the same text still and replaces the chart with the full ranked table (rank, study area, imagery, four measures, index; rows open the city). Ranks come only from the accepted feed once all 16 areas have four accepted measures; until then the panel lists measured values in catalog order with the pending count.

### Data and methodology pages

Pages carry no kickers, taglines or decorative subtitles: a heading stands alone unless the line beneath it carries scope, a unit or a caveat the reader needs (for example a Philadelphia map's "City boundary, 2017–2018"). Text never joins parts with a middle dot: commas, a colon or a line break do that work, and published records that use " · " are shown with commas.

The data page opens with its heading alone, then one toolbar: city search, Census-region chips with counts and the catalog download (accepted feed values, solar status and file paths per city). Each city is one link card in population order: a desaturated satellite thumbnail with the city code above a frosted strip holding the name and states on the left and the vegetation index, large and in pale green, at the bottom right, with no label or chip. Below the cards, Downloads holds the score feed link and one table row per study area: scope, imagery, green cover, tree canopy, index, rank, the four vegetation files, and the rooftop-solar product files (three accepted maps, three preliminary products, a dash otherwise), without status pills. Sources lists the shared sources, each city's official district layer and each solar imagery source. On desktop screens at least 761px wide and 640px tall the page snaps by proximity: card rows still settle 24px below the header, and the long downloads and sources sections scroll freely. `#/data/<city>` scrolls to that card, `#/data/downloads` to the table.

The methodology page is the detailed research layer behind the homepage, in three first-level menus: Green Index, Solar study and Workflow. The sticky rail lists the three menus and opens the current one's sections beneath it (below 1000px: three menu pills, then section pills); only the open menu's sections are on the page, and `#/method/<section>` opens the right menu. Green Index holds index (definitions, percentile formula, eight-scenario weight sensitivity with rank ranges and component correlations), vegetation pipeline (with the 3D-view note), validation (three registered held-out scenes in four panels, binary and four-class tables kept separate, citywide per-class shares, the 18-district reference/U-Net table), sixteen cities (each city's reference type and test sample, vegetation and published mean IoU, plus a sample browser) and sources. Solar study holds solar maps (products and roof denominators), model routes (the three accepted models from their exports, and the preliminary products), solar cases (all fourteen registered cases in groups, every asset with its role and a short case role), labels and review (protocol and the labelling group), the vision–language model pilot (its counts, scope and case), before and after (the Philadelphia development example and the separate DFW held-out benchmark) and solar sources. Workflow holds efficiency and the workflow record (the full record, with devices). Copy is declarative: definitions, short labels and case roles. Every homepage story step links to its section (`#/method/<section>`). Values are read from the same exports and story manifests as the homepage. Facts sit in hairline-divided grids and definition rows; tables use the quiet tabular style of the ranking table.

### Geographic imagery

National geography is drawn from vector dots, state borders and anchored city callouts. Satellite maps and archive thumbnails are remote geographic imagery with source attribution. The homepage story and methodology galleries ship registered research rasters (aerial crops, class maps, masks and overlays) copied unchanged from the story manifests and published exports, each listed with its checksum in the release's raster provenance file; none is generated or retouched. The brand mark and favicon are vector. The local font and its license are shipped. Reference imagery informs the material language and is not a product asset.

## Do's and Don'ts

### Do:

- Do preserve the blue-charcoal, silver-glass and Harmony Green world chosen from ClauseOS.
- Do retain Urbanist, outlined vector icons, visible keyboard focus and reduced-motion behavior.
- Do keep all 16 study areas reachable through the map, cyclic archive and searchable catalog.
- Do label population and research values by their actual meaning; publish values only when accepted, and mark preliminary products as Preliminary.
- Do keep geographic imagery and provider attribution visible in the map experience.

### Don't:

- Don't turn the population ordering or selected green card into an implied green-performance ranking.
- Don't flatten the archive into a generic card grid or remove its drag, loop and front-facing selection behavior.
- Don't replace contextual or illustrative map layers with unsupported claims of measured research results.
- Don't ship the ClauseOS reference imagery as product artwork or hide the map's source attribution.

### City maps · November 2026

City maps open on the geography. Context cities show the layer meaning and any available scoped metric, with no preview badge or empty score panel. Philadelphia’s satellite view uses the full map. Its thematic views keep the current result, selectors and legend visible; district lists, technical details, examples and downloads open on demand. On desktop the page is framed by two lines: the title and the full-height results panel share a top line; the lens rail (bottom left, as on every city map), the map tools and the panel share a bottom baseline, with the scale and attribution row beneath the rail. The panel's legend sits directly under its map selector. The map tools sit beside the panel (at the page edge on satellite, which has no panel). Every lens frames the city in the same place, clear of the title, the panel and the rail, so changing lens never moves the map. Below 1000px, the results follow the map. The vegetation legend (2D scale, pixel classes or the 3D key and note) stays in the panel under its map selector at every width, so it never covers the map; the solar legend stays on the map above the lens rail. All sixteen study areas use the same research frame, with a scope line under the title. Vegetation is a locally adapted U-Net map with district and 1 m pixel views and a local held-out check. Rooftop solar appears only where a product exists: accepted citywide maps in Philadelphia, San Francisco and Dallas–Fort Worth, Preliminary maps in New York, Los Angeles and Chicago; the other ten cities have no Solar lens. A component shows citywide values only when accepted.

### Current scope

The city rail contains Satellite and Vegetation everywhere, and Solar PV in the six cities with a solar product. Solar keeps only the footprint geometry needed to locate roofs and calculate coverage; technical energy and building-use panels are retired. The vegetation index has four equal-weight percentile components (green cover, tree canopy, urban green, green m² per resident) within the 16 study areas; rooftop solar has its own three-region reference and is never combined with it.

### Homepage research story · November 30

The homepage is a seventeen-step deck: atlas, city archives, vegetation ranking and ranking table, then the research story (image to district, cities side by side, validation, the 3D tour, rooftop solar results, solar places, error cases, review and labels, the vision–language model pilot, before and after, efficiency, and the workflow), then a closing screen, Keep exploring: three rows divided by hairlines (name, one line, one action pill; Ask Atlas's pill is mint), with no icons, cards or glass box, and a quiet "Scroll on to Ask Atlas" cue. One more scroll, key or swipe past it crossfades into `#/ask`, whose heading rises in. Each story step is one headline, at most a line or two of text and one figure on the established glass; steps whose figure explains itself (image to district, cities side by side, the two solar map steps, the ranking) carry the headline alone; the text column has no kicker and ends with a quiet "Methodology" pill linking to the detailed section. Figures crossfade and text rises, as on the first steps; the ranking chart and table still share still text. Every picture is a registered export from the story manifests at its own aspect ratio (class maps and masks drawn with hard pixels); paired images switch together, sliders are native range inputs, and multi-place views are stills, never live maps. Switching steps keep their buttons and their idle auto-advance, and the scroll gesture walks the same views (image and classes, the four cities' imagery and vegetation, the three held-out windows, each solar city's map, the six places' imagery and overlay) before the deck moves on; entering from below opens on the last view. The validation step's three window thumbnails sit at the foot of its scores column, level with the bottom of the comparison. The efficiency step is one flow (1→2→3 above, 4→5→6 below running right to left, step 5 back up to 2) with next-step stages drawn dashed and a two-item key; the workflow step is a generic five-stage flow (Direct, Prepare, Compute, Check, Publish) with a "difficult cases" loop back to Direct, naming roles and never particular AI models or machines. The 3D tour carries its heading and an Open Philadelphia button that opens `#/city/philadelphia/vegetation/3d`, straight in 3D. Only the shown step runs its idle auto-advance, decoding or WebGL; the solar example stacks its three cities and crossfades them so no image source swaps mid-step. Accent use: Harmony Green for vegetation and the emphasised model, warm solar `#f4cc75` for rooftop solar values and preliminary tags, teal/gold/orange only as the legend colours of the exported overlays. Below 760px each step stacks text over figure and scrolls inside itself before the deck moves on.

### Ask Atlas · December 1

`#/ask` (also `#/agent`) is a page of its own, composed like the data and methodology pages but centred: the heading Ask Atlas, one line of scope, one large frosted question field with a mint Ask button, the suggested questions as pill chips, and a quiet line linking to the city maps. Answers appear below, newest first, each on the story-figure glass: the question in pale green, a headline, a short answer, a compact comparison (bars for one measure, a hairline table for several), sources with their year, mint map actions, and follow-up chips. The page is in English; a question typed in Chinese is understood and answered in English. Presets answer from the published file, typed questions from the browser-safe query module, and only the rest from the local API; without the API the page says so in one line and offers suggestions. A map action opens the existing city map with its metric and districts carried in the address (`?metric=…&district=…`); the map selects a single district or frames a group on the U-Net layer, so it shows the answer's numbers. The conversation and the draft survive leaving the page.

The city archives step keeps its heading, cards, ruler and bar together and centres the group vertically, so tall screens leave equal space above and below rather than pushing the bar to the bottom.
