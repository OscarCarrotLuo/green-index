---
version: 1
slug: "src-ask-askpage-tsx"
primary_target: "src/ask/AskPage.tsx"
related_targets: ["src/ask/askModel.ts", "src/ask/agent.ts", "src/ask/store.ts", "src/main.tsx", "src/styles.css", "src/story/ClosingStep.tsx", "src/Home.tsx", "src/Deck.tsx", "src/cityResearch/Workspace.tsx", "src/philadelphia/Workspace.tsx"]
---

# Ask Atlas

Mode: A focused extension of the established atlas. Audience: visitors asking about the published greenery and rooftop-solar results, then opening the supporting data or maps. The user assigned planning and backend work to Codex and frontend implementation to Claude. The user's later instructions to Claude determine the current closing layout and header treatment.

## Direction contract

THESIS: Turn a question about the atlas into a concise answer with the measured comparison, sources and a route into the existing map.

OWN-WORLD: Inherit Urbanist, blue charcoal, silver glass, Harmony Green actions, the shared page gutter and existing focus and motion behavior. This is an ordinary extension, with no new palette, type system or visual world.

STORY: Enter from the compact header field or the final Atlas screen, choose one of the published questions or type a question, read its evidence, and follow a source or map link. Keep the conversation available when returning from a map.

FIRST VIEWPORT: The independent `#/ask` page (`#/agent` is an alias) centres Ask Atlas, one scope line, a large frosted question field with an Ask button, twelve generated suggestion pills, and a quiet city-map link. The page and answers are English; questions may use other languages, including the verified Chinese input flow.

FORM: Code-led extension of the existing full-page pattern. Answers use the quiet research glass, one-measure bars or a multiple-measure table, compact sources with years, mint map actions and follow-up pills. Do not convert this surface to a drawer or replace the site's visual system.

## Finished implementation · December 1, 2026

The header's text-only recessed field shares its draft with the main question field. Focusing it opens Ask Atlas and focuses the page field once; on the Ask page it moves focus without navigating again. Its width is 228px, 190px at 1200px and 160px at 1000px. At 760px and below it becomes a text link; at 480px and below a fixed mint text pill provides entry except on city maps and the Ask page. Atlas, Data and Methodology remain centred in the desktop header. City search remains on Data.

The Ask content has an 880px maximum width, with the main field limited to 720px and suggestions to 780px. The heading uses the incumbent Urbanist display character, scaling to 72px; answers use 24px titles, 16px reading copy, 14px controls and 12px source labels. Below 760px the heading is 44px, body and controls compact, and multiple-measure tables scroll horizontally. The component-specific measurements do not introduce global tokens.

Answers appear newest first. Published suggestions answer directly from `public/data/agent/presets.json`; common typed questions use the browser-safe query module and knowledge export; other wording uses the configured API. A loading status, 20-second API limit, concise connection/error messages and suggested alternatives are present. The shared in-memory conversation, context and draft survive route changes; they are not documented as persistent across a page reload. Engine diagnostics are not presented as a badge.

Source links carry their year where supplied. Data paths open separately; Methodology routes stay within the atlas. Map actions carry the metric and district selection in the address, using the existing city workspace. A single district is selected or a group's bounds are framed; Philadelphia vegetation actions use the U-Net layer to agree with the answer. The interface retains arrow and map-pin action affordances even though the entry fields have no leading icons.

Solar coverage uses three decimal places in answer comparisons: San Francisco **0.713%**, Dallas–Fort Worth **0.047%**, Philadelphia **0.044%**. This is the `solar_cover_pct` display rule in `formatValue`, shared by the bars and table. Ordinary vegetation percentages keep one decimal. The source values and scientific exports are unchanged.

The homepage now has seventeen screens. The new closing screen follows the retained One more thing workflow screen: Keep exploring, then three hairline-separated rows for Data, Methodology and Ask Atlas. Each row contains a name, one explanatory line and an action pill; the Ask action is mint. There are no destination pictograms, cards or enclosing glass box; small directional arrows remain action affordances. A quiet Scroll on to Ask Atlas cue precedes the next wheel gesture, forward key or swipe opening `#/ask`. The transition crossfades and the Ask heading rises, with reduced-motion handling retained. This latest user-directed composition supersedes the earlier three-card handoff description.

## Boundaries

The surface reads the published results for 16 municipal study areas and 254 districts. Twelve suggestions are generated from the query layer. The model interprets a question into a read-only query; application code supplies measurements, comparisons, units, sources and map links. Vegetation and solar retain their existing distinct scopes, including three completed solar citywide products and three preliminary products. No research files are changed by a question.

The verified integration is local. The published presets and browser query path can work on static hosting; a public model endpoint has not been deployed. No commit or push is recorded for this feature. Server configuration and secrets are outside this surface record.

## Finish evidence

The release packet is `../outputs/ask_atlas_2026-12-01/`. `CLAUDE_FRONTEND_RESULT.json`, specifically `revision_2`, records the latest frontend direction; `USER_DIRECTION_OVERRIDE.json` limits the requested correction batch to solar precision and leaves the user's interface instructions authoritative. `BACKEND_RESULT.json` and `ROOT_BUILD_RESULT.json` record local integration and build/test results. `INDEPENDENT_FIX_VERDICT.json` gives a ship verdict for F01 solar precision and F02 metric-specific follow-up copy; it does not claim a new whole-surface review. F03 was superseded by user direction.

`root_qa/desktop_solar_fix.jpg` visibly records the corrected values and the current answer composition; `root_qa/desktop_closing_latest.jpg` records the hairline closing screen. Frontend desktop, tablet and phone evidence is listed in `CLAUDE_FRONTEND_RESULT.json`. `DOCUMENTATION_REPORT.json` records the source-to-system comparisons made for this documentation pass.

The global `DESIGN.md` already describes the current Ask route, entry, English answer flow and closing layout, so it and `.impeccable/design.json` are preserved. The older home surface note and sidecar specimens carry historical drift; this feature record does not repair or promote that drift into new system rules.
