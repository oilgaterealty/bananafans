import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import type { Server } from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { createApplication } from "../src/server/app";
import { FileCounterStore } from "../src/server/counter-store";

let server: Server;
let baseUrl: string;
let temporaryDirectory: string;

before(async () => {
  temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "bananafans-server-"),
  );
  const distDir = path.join(temporaryDirectory, "dist");
  await mkdir(path.join(distDir, "assets"), { recursive: true });
  await writeFile(
    path.join(distDir, "index.html"),
    "<!doctype html><title>BananaFans</title>",
    "utf8",
  );
  await writeFile(
    path.join(distDir, "assets", "app.js"),
    'console.log("ok")',
    "utf8",
  );

  const store = new FileCounterStore(
    path.join(temporaryDirectory, "data", "visitor-count.json"),
  );
  await store.initialize();
  const app = createApplication({ counterStore: store, distDir });
  server = await new Promise((resolve, reject) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
    listening.once("error", reject);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Expected a TCP listener");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  await rm(temporaryDirectory, { recursive: true, force: true });
});

test("exposes deterministic liveness and readiness with security headers", async () => {
  const live = await fetch(`${baseUrl}/live`);
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), {
    service: "bananafans",
    status: "live",
  });
  assert.equal(live.headers.get("cache-control"), "no-store");
  assert.equal(live.headers.get("x-content-type-options"), "nosniff");
  assert.equal(live.headers.get("x-frame-options"), "DENY");
  assert.equal(live.headers.has("x-powered-by"), false);
  assert.match(
    live.headers.get("content-security-policy") ?? "",
    /frame-ancestors 'none'/,
  );

  const ready = await fetch(`${baseUrl}/ready`);
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), {
    service: "bananafans",
    status: "ready",
  });

  const health = await fetch(`${baseUrl}/healthz`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {
    service: "bananafans",
    status: "ready",
  });
});

test("preserves Netlify counter and reset behavior on file-backed storage", async () => {
  const initial = await fetch(`${baseUrl}/api/visit-count`);
  assert.deepEqual(await initial.json(), { count: -1 });

  const increment = await fetch(`${baseUrl}/api/visit`, { method: "POST" });
  assert.equal(increment.status, 200);
  assert.deepEqual(await increment.json(), { count: 0 });

  const reset = await fetch(
    `${baseUrl}/api/visit?reset=oilgate-private-count`,
    { method: "POST" },
  );
  assert.equal(reset.status, 200);
  assert.deepEqual(await reset.json(), { count: -1, reset: true });
});

test("keeps the development upload endpoint unavailable in production", async () => {
  const response = await fetch(`${baseUrl}/api/dev-upload`, {
    method: "POST",
    headers: { "content-type": "application/octet-stream" },
    body: new Uint8Array([0, 0, 0, 0]),
  });
  assert.equal(response.status, 404);
});

test("serves immutable assets and SPA fallback with explicit cache rules", async () => {
  const asset = await fetch(`${baseUrl}/assets/app.js`);
  assert.equal(asset.status, 200);
  assert.equal(
    asset.headers.get("cache-control"),
    "public, max-age=31536000, immutable",
  );

  const admin = await fetch(`${baseUrl}/admin?key=oilgate-private-count`);
  assert.equal(admin.status, 200);
  assert.equal(admin.headers.get("cache-control"), "no-cache");
  assert.match(await admin.text(), /BananaFans/);

  const serverBundleProbe = await fetch(`${baseUrl}/server-dist/server.cjs`);
  assert.equal(
    serverBundleProbe.headers.get("content-type")?.startsWith("text/html"),
    true,
  );
  assert.doesNotMatch(await serverBundleProbe.text(), /startup failed/);
});
