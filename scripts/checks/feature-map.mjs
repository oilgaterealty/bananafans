import ts from "typescript";
import { parse, visit } from "./codebase-rules.mjs";

export const expectedTabs = ["/", "intake", "admin", "node-server", "worker", "counter-store"];

export function testTitles(file, source) {
  const titles = new Set();
  const ast = parse(file, source);
  if (ast.parseDiagnostics.length || !ast.statements.some((node) => {
    if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== "node:test") return false;
    const clause = node.importClause;
    const bindings = clause?.namedBindings;
    return !clause?.isTypeOnly && (clause?.name?.text === "test" ||
      bindings && ts.isNamedImports(bindings) && bindings.elements.some((element) =>
        !element.isTypeOnly && element.name.text === "test" &&
        (element.propertyName ?? element.name).text === "test"));
  })) return titles;
  const duplicates = new Set();
  visit(ast, (node) => {
    if (!ts.isCallExpression(node)) return;
    const [title, ...args] = node.arguments;
    if (node.expression.getText() !== "test" || node.parent.parent !== ast ||
        !title || !ts.isStringLiteralLike(title)) return;
    if (!args.some((arg) => ts.isArrowFunction(arg) || ts.isFunctionExpression(arg))) return;
    // Accept the app suites' direct test(title, callback) form only.
    if (args.length !== 1) return;
    if (titles.has(title.text)) duplicates.add(title.text);
    titles.add(title.text);
  });
  for (const title of duplicates) titles.delete(title);
  return titles;
}

export function checkMap(map, tabs, readTitles, previous) {
  const problems = [];
  const mapped = new Set();
  const featureIds = new Set();
  const gaps = new Set();
  let proven = 0;
  for (const { path, features } of map.tabs) {
    if (mapped.has(path) || !tabs.includes(path)) problems.push("Duplicate or unknown tab: " + path);
    mapped.add(path);
    if (!features.length) problems.push("No features for " + path);
    for (const { id, feature, test, gap } of features) {
      const key = path + " / " + id;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id ?? "") || typeof feature !== "string" ||
          !feature.trim() || featureIds.has(key)) problems.push("Invalid or duplicate feature: " + key);
      featureIds.add(key);
      if (test === null) {
        gaps.add(key);
        if (typeof gap !== "string" || !gap.trim()) problems.push("Missing gap description: " + key);
        continue;
      }
      const [file, title, extra] = (typeof test === "string" ? test : "").split("::");
      if (extra !== undefined || !/^tests\/(?:[\w-]+\/)*[\w-]+\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file) ||
          !title || gap !== undefined || !readTitles(file).has(title)) {
        problems.push("Missing named test for " + key + ": " + test);
      } else {
        proven++;
      }
    }
  }
  for (const path of tabs) if (!mapped.has(path)) problems.push("Missing feature map entry: " + path);
  if (map.gapsAllowed !== gaps.size) problems.push("Set gapsAllowed to the current explicit gap count: " + gaps.size);
  if (previous) {
    for (const { path, features } of previous.tabs) {
      for (const { id } of features) {
        const key = path + " / " + id;
        if (!featureIds.has(key)) problems.push("Removed feature: " + key);
      }
    }
    const allowed = new Set(previous.tabs.flatMap(({ path, features }) =>
      features.filter((feature) => feature.test === null).map(({ id }) => path + " / " + id)));
    for (const gap of gaps) if (!allowed.has(gap)) problems.push("New coverage gap: " + gap);
  }
  return { problems, proven, gaps: gaps.size };
}
