import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { FileCounterStore } from "../src/server/counter-store";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

test("initializes at the Netlify-compatible baseline and persists increments", async () => {
  const filePath = await counterFile();
  const store = new FileCounterStore(filePath);

  await store.initialize();
  assert.equal(await store.read(), -1);
  assert.equal(await store.increment(), 0);

  const persisted = JSON.parse(await readFile(filePath, "utf8")) as {
    count: number;
  };
  assert.equal(persisted.count, 0);

  const restarted = new FileCounterStore(filePath);
  await restarted.initialize();
  assert.equal(await restarted.read(), 0);
  await restarted.checkReady();
});

test("serializes concurrent increments without losing updates", async () => {
  const store = new FileCounterStore(await counterFile());
  await store.initialize();

  const results = await Promise.all(
    Array.from({ length: 50 }, () => store.increment()),
  );
  assert.equal(new Set(results).size, 50);
  assert.equal(await store.read(), 49);
});

test("reset restores the legacy baseline durably", async () => {
  const filePath = await counterFile();
  const store = new FileCounterStore(filePath);
  await store.initialize();
  await store.increment();
  await store.increment();

  assert.equal(await store.reset(), -1);
  assert.equal(await store.read(), -1);
  const persisted = JSON.parse(await readFile(filePath, "utf8")) as {
    count: number;
  };
  assert.equal(persisted.count, -1);
});

test("fails closed when an existing counter file is corrupt", async () => {
  const filePath = await counterFile();
  await writeFile(filePath, "{not-json", "utf8");
  const store = new FileCounterStore(filePath);

  await assert.rejects(store.initialize(), /valid JSON/);
});

test("readiness detects external counter changes", async () => {
  const filePath = await counterFile();
  const store = new FileCounterStore(filePath);
  await store.initialize();
  await writeFile(
    filePath,
    JSON.stringify({ count: 42, updatedAt: new Date().toISOString() }),
    "utf8",
  );

  await assert.rejects(store.checkReady(), /changed outside/);
});

async function counterFile(): Promise<string> {
  const directory = await mkdtemp(
    path.join(os.tmpdir(), "bananafans-counter-"),
  );
  temporaryDirectories.push(directory);
  return path.join(directory, "visitor-count.json");
}
