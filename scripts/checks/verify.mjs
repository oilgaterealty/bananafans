import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { measure, ruleNames } from "./codebase-rules.mjs";
import { checkMap, expectedTabs, testTitles } from "./feature-map.mjs";

const baselineFile = "scripts/checks/codebase-rules.baseline.json";
const mapFile = "features/feature-map.json";

export function checkRatchet(current, baseline, previous) {
  const problems = [];
  if (Object.keys(baseline).length !== ruleNames.length || ruleNames.some((name) =>
    !Object.hasOwn(baseline, name) || !baseline[name] || Array.isArray(baseline[name]) ||
    typeof baseline[name] !== "object")) {
    return ["Baseline must have exactly the five rule entries."];
  }
  for (const name of ruleNames) {
    const files = new Set([...Object.keys(current[name]), ...Object.keys(baseline[name])]);
    for (const file of files) {
      const actual = current[name][file] ?? 0;
      const limit = baseline[name][file] ?? 0;
      const before = previous?.[name]?.[file] ?? 0;
      const label = name + " / " + file;
      if (Object.hasOwn(baseline[name], file) && (!Number.isSafeInteger(limit) || limit < 1)) {
        problems.push(label + ": remove invalid baseline count.");
      } else if (actual > limit) {
        problems.push(label + ": " + actual + " violations (allowed " + limit + ").");
      } else if (actual < limit) {
        problems.push(label + ": lower the baseline from " + limit + " to " + actual + ".");
      }
      if (previous && limit > before) problems.push(label + ": baseline grew from " + before + " to " + limit + ".");
    }
  }
  return problems;
}

const strictFlags = [
  "alwaysStrict", "noImplicitAny", "noImplicitThis", "strictBindCallApply",
  "strictBuiltinIteratorReturn", "strictFunctionTypes", "strictNullChecks",
  "strictPropertyInitialization", "useUnknownInCatchVariables",
];

export function strictProblems(options) {
  return ["strict", ...strictFlags].filter((flag) =>
    flag === "strict" ? options.strict !== true : options[flag] === false)
    .map((flag) => "tsconfig.json: keep " + flag + " enabled.");
}

function main() {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const read = (file) => readFileSync(join(root, file), "utf8");
  const base = process.env.CHECK_BASE;
  if ((base || process.env.GITHUB_ACTIONS === "true") && !/^[a-f0-9]{40}$/i.test(base ?? "")) {
    throw new Error("CHECK_BASE must contain the Git base commit SHA.");
  }
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
  function previous(file) {
    if (!base || /^0+$/.test(base)) return undefined;
    if (!git("ls-tree", base, "--", file).trim()) return undefined;
    return JSON.parse(git("show", base + ":" + file));
  }

  const config = ts.getParsedCommandLineOfConfigFile(join(root, "tsconfig.json"), {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (error) => {
      throw new Error(ts.flattenDiagnosticMessageText(error.messageText, "\n"));
    },
  });
  const current = measure(root);
  const errors = [
    ...config.errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, "\n")),
    ...strictProblems(config.options),
    ...checkRatchet(current, JSON.parse(read(baselineFile)), previous(baselineFile)),
  ];
  const titlesByFile = new Map();
  const testScript = JSON.parse(read("package.json")).scripts.test;
  const suite = new Set(testScript.split(/\s+/).slice(4));
  if (!testScript.startsWith("node --import tsx --test ") ||
      [...suite].some((file) => !/^tests\/[\w/-]+\.test\.ts$/.test(file))) {
    errors.push("npm test must directly execute the named app test files.");
  }
  const coverage = checkMap(JSON.parse(read(mapFile)), expectedTabs, (file) => {
    if (!titlesByFile.has(file)) {
      titlesByFile.set(file, suite.has(file) && existsSync(join(root, file)) ?
        testTitles(file, read(file)) : new Set());
    }
    return titlesByFile.get(file);
  }, previous(mapFile));

  const totals = Object.fromEntries(ruleNames.map((name) => [
    name, Object.values(current[name]).reduce((sum, count) => sum + count, 0),
  ]));
  console.log("Rule debt: " + JSON.stringify(totals));
  console.log("Feature map: " + coverage.proven + " linked features, " + coverage.gaps + " explicit gaps.");
  for (const error of [...errors, ...coverage.problems]) console.error("- " + error);
  if (errors.length || coverage.problems.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
