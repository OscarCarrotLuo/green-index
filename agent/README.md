# Ask Atlas

A small data assistant for American Green Index. The shared query layer reads the published results for 16 municipal study areas and 254 districts. It never changes the research files.

## Answer flow
1. Suggested questions return their generated answers immediately.
2. Common typed questions and follow-ups run the same query logic in the browser.
3. Other wording goes to the local API. OpenAI selects one read-only data query; the application calculates and formats the answer from the published numbers.

The model routes the question. Measurements, rankings, units, sources and map links are produced by application code.

## Local run

Use Node 24 or newer. From the green-index repository:

    pnpm agent:dev
    pnpm dev

The API listens on 127.0.0.1:8769. Vite forwards /api/atlas to it.
The existing .env.agent.local file contains OPENAI_API_KEY, OPENAI_MODEL and ATLAS_PORT.
It is ignored by Git and is read only by the server. Never use a VITE_ prefix for the API key.

    GET /api/atlas/health
    POST /api/atlas/ask

Request fields: question or presetId; language; context; optional previous user/assistant turns.
The response contains a short answer, comparison rows, source/year links, map actions, follow-ups and updated context.
The health endpoint reports only whether a model key is configured, not the key or its value.

## Refresh after research data changes

    pnpm agent:data
    pnpm agent:test

scripts/build-agent-data.py reads municipal_scores.json, each city's district CSV and display geometry, and the published vegetation/solar story records.
agent/build-presets.mjs calculates all 12 preset answers in English and Chinese. The current website uses the English versions.

The source digest in knowledge.json records the city-score feed used. Source data remain the authority; no numbers are manually pasted into the preset responses.

## Geography and measures

City rankings compare the 16 study areas; Dallas and Fort Worth form one study area.
The four greenery indicators retain the project's equal-weight percentile score.
City per-capita greenery is available. District per-capita figures are not inferred without district population.
North/South Philadelphia uses explicit district groups:
- South: South and Lower South
- North: Lower North, North and Upper North

Group vegetation and tree coverage are weighted by observed land area. Northwest and Northeast are separate districts.
Solar comparisons use the three completed citywide products; New York, Los Angeles and Chicago remain preliminary.

## Hosting

GitHub Pages serves presets and the browser query logic directly. Those answers work without an API server.
To enable model interpretation online, run agent/server.mjs on an HTTPS-capable Node service, set OPENAI_API_KEY as its server secret, set ATLAS_HOST=0.0.0.0 as required by the host, and permit the website origin with ATLAS_ALLOWED_ORIGINS.
Build the frontend with VITE_ATLAS_AGENT_URL pointing to that service's /api/atlas endpoint. This variable is a public URL only.
The API has bounded request sizes, timeouts, concurrency and per-address request limits. A persisted daily limit defaults to 1000 model attempts per UTC day; presets and local queries do not consume it. Windows hosting uses the launcher and checks in windows/README.md. Production deployment is separate from local verification.

## Ownership

Codex: query/data/export/API and backend tests.
Claude: frontend, map navigation, closing presentation page and frontend verification.

