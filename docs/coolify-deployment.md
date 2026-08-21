# BananaFans Coolify deployment runbook

## Immutable source and build inputs

- Repository: `oilgaterealty/bananafans`
- Branch: `main`
- Build pack: Dockerfile
- Dockerfile path: `/Dockerfile`
- Container port: `3000`
- Health path: `/healthz`
- Liveness path: `/live`
- Required persistent mount: `/app/data`
- Replica count: `1`
- Secrets: none required by the current application
- Paid infrastructure: no new paid service is authorized or required

Pin the Coolify resource to the exact accepted Git commit. Do not deploy from an
unpushed worktree or a floating artifact.

## Netlify-to-Express parity

Netlify currently redirects `/api/visit` and `/api/visit-count` to two
functions using the strongly consistent `bananafans-visitor-counter` Blob
store. The Coolify runtime preserves the same baseline (`-1`), JSON response
shape, increment behavior, read-only count behavior, and legacy reset query.
It replaces Blob storage with one atomic file on the persistent volume.

The file store serializes writes in-process and acknowledges an increment only
after the atomic rename succeeds. It intentionally supports one application
replica. Horizontal replicas require moving the counter to a transactional
shared store before scaling.

## Staging deployment

1. Create a Git-backed Coolify Application from the exact accepted `main` SHA.
2. Select the repository Dockerfile and expose container port `3000`.
3. Attach a persistent volume to `/app/data`; do not use ephemeral storage.
4. Configure health checks against `/healthz`: expected `200`, interval `10s`,
   timeout `3s`, three retries, and a `10s` start period.
5. Keep one replica and enable restart `unless-stopped` behavior.
6. Use a candidate hostname until every acceptance check passes.
7. Record the application UUID, deployment UUID, exact commit, built image
   digest, running container, route, and candidate hostname.

The included `compose.coolify.yaml` is the equivalent hardened Compose contract
for local acceptance or a Coolify Compose resource. It adds read-only root
filesystem, dropped capabilities, no-new-privileges, PID/CPU/memory limits, and
the named counter volume.

## Staging acceptance

Verify all of the following before a DNS change:

1. `GET /live`, `GET /healthz`, and `GET /ready` return `200` with `Cache-Control: no-store`.
2. `GET /api/visit-count` returns a finite integer and does not mutate it.
3. One `POST /api/visit` changes the value by exactly one and the response is
   not sent before persistence succeeds.
4. Restart or redeploy the same image and prove the counter value survives.
5. `/admin?key=oilgate-private-count` renders the same read-only value without
   incrementing it.
6. `/api/dev-upload` is unavailable in production.
7. SPA routes, logo assets, MP4 playback, fonts, animation, audio, and the intake
   flow match the current Netlify site visually and functionally.
8. CSP, HSTS, `nosniff`, frame denial, permissions policy, and referrer policy
   are present; `X-Powered-By` is absent.
9. Container runs as non-root, only port `3000` is routed, and no debug,
   database, Docker socket, or administration port is public.
10. Logs contain no credentials, request bodies, visitor-identifying data, or
    internal error payloads.

## Counter migration and backup

Before production DNS cutover, read the current Netlify Blob count through the
existing read-only endpoint. Seed `/app/data/visitor-count.json` with that exact
integer through a controlled one-time process, then re-run readiness and count
checks. Do not guess or reset the production count.

Backup classification is low-volume mutable application state. Snapshot the
single JSON file before every image rollback or counter migration. A restore
test must copy the snapshot into an isolated volume, start the accepted image,
and verify `/healthz` plus `/api/visit-count` before production acceptance.

## DNS and TLS cutover

1. Read the current Spaceship record for `bananafans.oilgateai.com` before any
   write and preserve it as the rollback target.
2. Reduce TTL only if current authoritative state and change timing justify it.
3. Configure the production hostname in Coolify and let the candidate route
   remain available for comparison.
4. Change only the intended Spaceship A/CNAME record to the Coolify ingress.
5. Verify authoritative nameservers, then public propagation from independent
   resolvers.
6. Verify a valid HTTPS certificate, hostname coverage, redirect behavior,
   security headers, `/live`, `/healthz`, `/ready`, counter persistence, and the full page.
7. Keep Netlify running for the bounded rollback window. Do not revoke its
   credential or delete its site until all four campaign migrations no longer
   depend on Netlify.

## Rollback

Rollback is a DNS and immutable-release selection, never a force push.

1. If the failure is application-only, redeploy the last accepted immutable
   Coolify commit/image and retain the counter volume.
2. If Coolify routing or persistence cannot be recovered inside the acceptance
   window, restore the preserved Spaceship record to the still-live Netlify
   site.
3. Verify authoritative/public DNS, Netlify HTTPS, page behavior, and the
   Netlify counter endpoint.
4. Preserve the Coolify volume and logs for diagnosis; do not delete mutable
   state during rollback.
5. Record the reason, timestamps, exact image/commit, DNS values by reference,
   and final health without recording credentials.
