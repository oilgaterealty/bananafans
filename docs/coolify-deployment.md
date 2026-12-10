# Archived Coolify Deployment Notes

This runbook is superseded. BananaFans production now runs as a Cloudflare
Worker with Workers Static Assets and a KV counter. Netlify and the former
Coolify target are retained only as historical deployment records; neither is
a rollback target. Do not use the former rollback procedure.

See [cloudflare-worker.md](cloudflare-worker.md) for the current deployment and
DNS recovery procedure. The Netlify project is retained and must not be deleted
as part of this move.
