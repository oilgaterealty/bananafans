import assert from "node:assert/strict";
import test from "node:test";
import { inspectFile, ruleNames } from "./codebase-rules.mjs";
import { checkMap, testTitles } from "./feature-map.mjs";
import { checkRatchet, strictProblems } from "./verify.mjs";

test("real-data-only catches import, re-export, lazy load and fixture fetch", () => {
  const source = [
    'import "./fixtures/demo.json";',
    'export { sample } from "@/src/demoProperties";',
    'const a = import("./booking-fixture");',
    'const b = require("./demo-data");',
    'const c = fetch("/assets/dummy.json");',
    'const live = import("./services/provider");',
  ].join("\n");
  assert.equal(inspectFile("app/page.tsx", source)["real-data-only"], 5);
});

test("real-data-only catches inline and JSON records without sweeping in scene geometry", () => {
  const source = [
    'const listings = [{ name: "Unit A", price: 999 }];',
    'const demoData = ["Example entry"];',
    'const feed = live ?? [{ id: "a", name: "Unverified vendor" }];',
    'const coords = [[0, 16, 9], [1, 1, 2]];',
    'const nav = [{ action: "crew", label: "Crew" }];',
  ].join("\n");
  assert.equal(inspectFile("src/component.tsx", source)["real-data-only"], 3);
  assert.equal(inspectFile("src/stock.json", '[{"id":"x","price":0}]')["real-data-only"], 1);
});

test("colors-from-theme allows root tokens and catches direct CSS values elsewhere", () => {
  const css = [
    ':root { --gold: #abc; --ink: rgb(0 0 0); color: red }',
    '@media (width > 450px) { .card { --local: #deadbeef; background: linear-gradient(var(--gold), #abc8); } }',
    '#abc { color: var(--ink); background: url("data:image/svg+xml;test:#f00"); }',
    '/* .example { color: blue } */',
  ].join("\n");
  assert.equal(inspectFile("src/index.css", css)["colors-from-theme"], 3);
  assert.equal(inspectFile("src/extra.css", ":root { --ink: #fff }")["colors-from-theme"], 1);
});

test("colors-from-theme catches JS, JSX and Three.js literals", () => {
  const source = 'const color = 0xff0000; const bg = "hsl(0 0% 0%)"; const el = <mesh color="red" emissive="#1234" />;';
  assert.equal(inspectFile("src/scene.tsx", source)["colors-from-theme"], 4);
});

test("Bananafans theme tokens are allowed and HTML color regressions are caught", () => {
  assert.equal(inspectFile("src/index.css", "@theme { --color-ink: #123456 }")["colors-from-theme"], 0);
  const html = '<meta name="theme-color" content="#123456"><main style="color:#abc"></main>';
  assert.equal(inspectFile("index.html", html)["colors-from-theme"], 2);
});

test("typescript-strict catches nested explicit any and all TS suppression comments", () => {
  const source = [
    "// @ts-nocheck", "/* @ts-ignore */", "// @ts-expect-error: test",
    "type Bad = Promise<Record<string, any>>;", "const x = {} as any;", "const y: any[] = [];",
    'const message = "@ts-ignore";', 'const data = { any: 42, url: "https://example.com" };',
  ].join("\n");
  assert.equal(inspectFile("src/bad.ts", source)["typescript-strict"], 6);
  assert.equal(inspectFile("app/page.tsx", 'const x = <div>{/* @ts-ignore */}</div>;')["typescript-strict"], 1);
});

test("typescript-strict rejects weakened compiler options", () => {
  assert.deepEqual(strictProblems({ strict: true }), []);
  assert.match(strictProblems({ strict: true, noImplicitAny: false })[0], /noImplicitAny/);
  assert.match(strictProblems({ strict: false })[0], /strict enabled/);
});

test("shell-scrollbars catches horizontal scrolling and local scrollbar skins", () => {
  const css = [
    '.shell { overflow: auto }',
    '.shell::-webkit-scrollbar { width: 24px }',
    '.panel { scrollbar-width: auto; scrollbar-color: var(--ink) transparent; scrollbar-gutter: stable }',
    '.allowed { overflow: auto; overflow-x: hidden; scrollbar-width: none }',
  ].join("\n");
  assert.equal(inspectFile("src/index.css", css)["shell-scrollbars"], 5);
  const jsx = '<div style={{ overflowX: "scroll" }} className="md:overflow-x-auto" />';
  assert.equal(inspectFile("app/page.tsx", jsx)["shell-scrollbars"], 2);
});

test("free-text-needs-dictation catches raw inputs, textareas and editable areas", () => {
  const source = [
    '<input />', '<input type={"search"} />', '<input type={dynamicType} />',
    '<input type="text" maxLength={4} data-no-dictation />',
    '<textarea />', '<div contentEditable />', '<div contentEditable={enabled} />',
    '<input type="number" />', '<input inputMode="numeric" />',
    '<input type="email" />', '<div contentEditable={false} />', '<TextField />',
  ].join(",\n");
  assert.equal(inspectFile("app/page.tsx", source)["free-text-needs-dictation"], 7);
});

const baseline = (files) => Object.fromEntries(ruleNames.map((name) => [
  name, name === "colors-from-theme" ? files : {},
]));

test("ratchet rejects an increase and debt moved to a different file", () => {
  const before = baseline({ "app/a.css": 2 });
  assert.match(checkRatchet(baseline({ "app/a.css": 3 }), before)[0], /allowed 2/);
  assert.match(checkRatchet(baseline({ "app/b.css": 1 }), before).join("\n"), /allowed 0/);
});

test("ratchet rejects a raised allowance even if it matches the new debt", () => {
  const before = baseline({ "app/a.css": 2 });
  const after = baseline({ "app/a.css": 3 });
  assert.match(checkRatchet(after, after, before)[0], /grew from 2 to 3/);
  const moved = baseline({ "app/b.css": 2 });
  assert.match(checkRatchet(moved, moved, before)[0], /grew from 0 to 2/);
});

test("ratchet requires decreases to be locked in and rejects padded entries", () => {
  const before = baseline({ "app/a.css": 2 });
  const after = baseline({ "app/a.css": 1 });
  assert.match(checkRatchet(after, before, before)[0], /lower the baseline/);
  assert.deepEqual(checkRatchet(after, after, before), []);
  assert.match(checkRatchet(baseline({}), baseline({ "app/a.css": 0 }))[0], /invalid baseline/);
});

const file = "tests/server.test.ts";
const makeMap = (features, gapsAllowed = 0) => ({ tabs: [{ path: "/", features }], gapsAllowed });
const linked = { id: "shell", feature: "App shell", test: file + "::renders shell" };
const gap = { id: "health", feature: "Health", test: null, gap: "Missing response assertion." };
const titles = (source) => () => testTitles(file, 'import test from "node:test";\n' + source);

test("feature map accepts an exact runnable test and rejects missing tabs", () => {
  const load = titles('test("renders shell", () => assert.ok(true));');
  assert.deepEqual(checkMap(makeMap([linked]), ["/"], load), { problems: [], proven: 1, gaps: 0 });
  assert.match(checkMap(makeMap([linked]), ["/", "nav:crew"], load).problems[0], /Missing feature map entry/);
});

test("feature map rejects substrings, skipped tests, and paths outside the test suite", () => {
  for (const source of [
    '// test("renders shell", () => {});',
    'test("renders shell and index", () => {});',
    'test.skip("renders shell", () => {});',
    'test("renders shell", { skip: true }, () => {});',
    'test("renders shell", { todo: true }, () => {});',
    'function neverCalled() { test("renders shell", () => {}); }',
    'test("renders shell", () => {}); test("renders shell", () => {});',
    'describe.skip("suite", () => { it("renders shell", () => {}); });',
  ]) {
    assert.match(checkMap(makeMap([linked]), ["/"], titles(source)).problems[0], /Missing named test/);
  }
  const outside = { ...linked, test: "src/test.ts::renders shell" };
  assert.match(checkMap(makeMap([outside]), ["/"], titles("")).problems[0], /Missing named test/);
});

test("feature map rejects undocumented, padded and newly substituted gaps", () => {
  const previous = makeMap([gap], 1);
  const read = titles('test("renders shell", () => assert.ok(true));');
  assert.match(checkMap(makeMap([{ ...gap, gap: "" }], 1), ["/"], read).problems[0], /Missing gap description/);
  assert.match(checkMap(makeMap([gap], 2), ["/"], read).problems[0], /current explicit gap count/);
  assert.match(checkMap(makeMap([{ ...gap, id: "another" }], 1), ["/"], read, previous).problems.join("\n"), /New coverage gap/);
  assert.match(checkMap(makeMap([linked]), ["/"], read, previous).problems[0], /Removed feature/);
  assert.deepEqual(checkMap(makeMap([{ ...linked, id: gap.id }]), ["/"], read, previous).problems, []);
});
