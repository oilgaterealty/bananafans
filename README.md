# BananaFans

BananaFans is the Oilgate AI marketing page. Production runs as a Cloudflare
Worker with static assets from `dist/`. The Worker serves the same-origin API
and stores the visitor count in Cloudflare KV.

## Production contract

- Static page and `/admin` SPA fallback: Cloudflare Workers Static Assets.
- Read-only counter: `GET /api/visit-count` returns `{ "count": number }`.
- Counter increment: `POST /api/visit` returns the new count.
- Legacy reset behavior: `POST /api/visit?reset=oilgate-private-count` resets
  to `-1` and returns `{ "count": -1, "reset": true }`.
- KV binding: `VISITOR_COUNTER`, key `count`; seed the existing live value
  before cutover.
- `/api/dev-upload` is not exposed in production.
- Health: `/live`, `/ready`, and `/healthz`.

The KV counter preserves its value, but KV is eventually consistent and allows
at most one write per second to the same key. Concurrent increments can be
delayed or lost; see the cutover runbook for the known constraint.

## Local development

Requirements: Node.js 20.19.x and npm.

```powershell
npm ci
npm run dev
```

`npm run dev` starts the existing Express implementation for local development
and regression checks. `npm run worker:dev` starts the Worker locally with
Wrangler. No application secret is required.

Run `npm run check` for typecheck, existing Express tests, and the local build.
See [docs/cloudflare-worker.md](docs/cloudflare-worker.md) for the production
build, counter seed, deployment, custom-domain route, and verification steps.
