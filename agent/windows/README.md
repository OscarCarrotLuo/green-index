# Windows hosting for Ask Atlas

Run the Node service on the Windows host and expose only that local API with Tailscale Funnel. The static atlas remains on GitHub Pages.

## Runtime layout
- agent/server.mjs, agent/query.mjs and agent/budget.mjs
- agent/windows/supervisor.mjs and smoke.mjs
- public/data/agent/knowledge.json
- Private .env.agent.local at the runtime root

Node 24+ is sufficient. No npm installation or GPU is required. Copy the files in runtime-files.json and verify their SHA-256 before starting.

## Run and check
From the runtime root in PowerShell:

    node agent/windows/smoke.mjs
    node agent/windows/supervisor.mjs
    Invoke-RestMethod http://127.0.0.1:8769/api/atlas/health

The supervisor keeps the API process running and writes local logs under .atlas-state. The model-attempt count is persisted there and resets on the next UTC day. Local/preset answers do not consume the model limit.

Keep ATLAS_HOST=127.0.0.1 when using Funnel. Set ATLAS_ALLOWED_ORIGINS=https://oscarcarrotluo.github.io and ATLAS_RELEASE to the deployment release ID. The default model limit is 1000 attempts per UTC day.

## Public HTTPS
Use an available Funnel HTTPS port on this machine, preserving any existing service:

    tailscale funnel --bg --https=443 http://127.0.0.1:8769

Confirm the exact URL returned by Tailscale and test /api/atlas/health from outside the Windows host. Enable unattended operation if this Windows installation is intended to serve while the user is signed out.

Register the supervisor with Windows Task Scheduler for startup or sign-in according to the account's privileges. Record which trigger is actually installed. A machine shutdown or sleep interrupts the API; the GitHub Pages data answers remain available.

## Frontend
Set VITE_ATLAS_AGENT_URL to the verified HTTPS URL plus /api/atlas in the publishing build. This is a public endpoint URL, never an API key.

Keep credentials in Windows private configuration. Transfer a configuration only through a private channel; a one-time RSA-OAEP-SHA256 and AES-256-GCM envelope is supported by the deployment workflow.

## References
- https://tailscale.com/docs/features/tailscale-funnel
- https://tailscale.com/docs/reference/tailscale-cli/funnel
- https://tailscale.com/docs/how-to/run-unattended

