# BananaFans Cloudflare Worker

Status: current production deployment path for `oilgaterealty/bananafans`.

## Build and resources

- Worker: `bananafans`, entry point `src/worker.ts`.
- Static files: `dist/`, with `/admin` handled by the SPA fallback.
- Counter: KV namespace bound as `VISITOR_COUNTER`, key `count`.
- Public hostname: `bananafans.oilgateai.com`.
- `netlify.toml` and both Netlify function files have been removed after their
  behavior was ported to `src/worker.ts`.

The migration baseline read from the live site on 2026-12-09 was `26`. Seed
that exact value before deploying the Worker. Do not seed `-1` during cutover;
`-1` remains the legacy empty-store and admin-reset baseline only.

## Counter limits

Workers KV is eventually consistent. Reads from other locations can briefly
return an older value, and concurrent read-modify-write increments can lose an
update. Cloudflare also limits writes to the same key to one per second. The
free plan includes 1,000 writes per day. Do not enable a paid plan or billing
for this migration. A strongly consistent, atomic counter would require a
separate storage decision.

## Deploy and verify

1. Build and check the source with `npm ci` and `npm run check`.
2. Create the `VISITOR_COUNTER` KV namespace and set its returned ID in
   `wrangler.toml`.
3. Seed the namespace with the previously read value using Wrangler's KV key
   `put` command before the first Worker deployment.
4. Deploy the committed source with `npm run worker:deploy` and verify the
   `workers.dev` URL, page title, `/live`, and read-only
   `/api/visit-count`. Do not use a counter increment as a health check.
5. Before touching DNS, save the current `bananafans.oilgateai.com` record as a
   JSON snapshot under `C:\Users\vtae4\OilgateLocalTools\dns-snapshots\`.
6. Attach `bananafans.oilgateai.com` as a Workers custom domain and verify the
   DNS target, TLS, page title, and read-only counter through the custom domain.

The existing Netlify project is retained but is not a rollback target. If the
Worker route fails, restore the recorded DNS snapshot, then investigate before
repeating the cutover. Do not delete the Netlify project as part of this move.
