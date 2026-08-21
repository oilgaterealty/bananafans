#!/bin/sh
set -eu

# Coolify bind mounts are created root-owned. Prepare the persistent directory
# before dropping privileges so the application remains non-root at runtime.
mkdir -p /app/data
chown node:node /app/data

exec su -s /bin/sh node -c 'exec node /app/server-dist/server.cjs'
