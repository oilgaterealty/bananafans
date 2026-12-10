import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/worker.ts";

type WorkerEnv = Parameters<typeof worker.fetch>[1];

function fixture(initial: string | null = "26") {
  const values = new Map<string, string>();
  if (initial !== null) values.set("count", initial);
  let writes = 0;
  const env = {
    VISITOR_COUNTER: {
      async get(key: string) {
        return values.get(key) ?? null;
      },
      async put(key: string, value: string) {
        writes += 1;
        values.set(key, value);
      },
    },
    ASSETS: {
      async fetch() {
        return new Response("static asset");
      },
    },
  } as WorkerEnv;

  return {
    env,
    getCount: () => values.get("count") ?? null,
    getWrites: () => writes,
  };
}

test("read-only visitor count preserves the seeded value", async () => {
  const state = fixture();
  const response = await worker.fetch(
    new Request("https://bananafans.example/api/visit-count"),
    state.env,
  );

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { count: 26 });
  assert.equal(state.getCount(), "26");
  assert.equal(state.getWrites(), 0);
});

test("visitor increment and legacy reset preserve the Netlify response shape", async () => {
  const state = fixture();
  const increment = await worker.fetch(
    new Request("https://bananafans.example/api/visit", { method: "POST" }),
    state.env,
  );
  assert.deepEqual(await increment.json(), { count: 27 });
  assert.equal(state.getCount(), "27");

  const reset = await worker.fetch(
    new Request(
      "https://bananafans.example/api/visit?reset=oilgate-private-count",
      { method: "POST" },
    ),
    state.env,
  );
  assert.deepEqual(await reset.json(), { count: -1, reset: true });
  assert.equal(state.getCount(), "-1");
  assert.equal(state.getWrites(), 2);
});

test("non-API paths use Workers Static Assets and keep security headers", async () => {
  const state = fixture();
  const response = await worker.fetch(
    new Request("https://bananafans.example/admin"),
    state.env,
  );

  assert.equal(await response.text(), "static asset");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(
    response.headers.get("content-security-policy")?.includes("default-src 'self'"),
    true,
  );
});
