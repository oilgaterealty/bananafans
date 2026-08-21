# BananaFans

BananaFans is the Oilgate AI marketing page served by a Vite frontend and a
small Express runtime. The Express runtime owns the shared visitor counter.

## Local development

Requirements: Node.js 20.19.x and npm.

```powershell
npm ci
npm run dev
```

No application secret is required. The legacy AI Studio `GEMINI_API_KEY`
instruction was removed because the current source does not call Gemini.

Validation:

```powershell
npm run check
npm audit --audit-level=high
docker build -t bananafans:local .
docker compose -f compose.coolify.yaml config
```

## Runtime contract

- Port: `3000`
- Liveness: `GET /live`
- Health: `GET /healthz`
- Compatibility readiness: `GET /ready`
- Counter read: `GET /api/visit-count`
- Counter increment: `POST /api/visit`
- Persistent path: `/app/data/visitor-count.json`
- Required volume: mount durable storage at `/app/data`
- Replica count: exactly `1` while using the file-backed counter
- Runtime user: the non-root `node` user

`POST /api/visit?reset=oilgate-private-count` retains the pre-migration reset
behavior. The query value is a legacy compatibility control, not a reusable
provider credential. The old unauthenticated `/api/dev-upload` route is
development-only because Netlify never exposed it in production.

The two Netlify functions and `netlify.toml` remain only as rollback material
until the Coolify production cutover and rollback window are complete.

See [docs/coolify-deployment.md](docs/coolify-deployment.md) for exact staging,
volume, DNS, TLS, acceptance, backup, and rollback steps.
