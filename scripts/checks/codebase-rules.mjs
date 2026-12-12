import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

export const ruleNames = [
  "real-data-only",
  "colors-from-theme",
  "typescript-strict",
  "shell-scrollbars",
  "free-text-needs-dictation",
];

export function* filesUnder(root, directory) {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const file = directory + "/" + entry.name;
    if (entry.isDirectory()) yield* filesUnder(root, file);
    else if (entry.isFile()) yield file;
  }
}

export const parse = (file, source) =>
  ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);

export function visit(node, inspect) {
  inspect(node);
  ts.forEachChild(node, (child) => visit(child, inspect));
}

export function unwrap(node) {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) ||
         ts.isSatisfiesExpression(node) || ts.isTypeAssertionExpression(node)) {
    node = node.expression;
  }
  return node;
}

const fixture = /(?:^|[^a-z])(?:mocks?|fixtures?|samples?|synthetic|fakes?|dumm(?:y|ies)|demos?|examples?|seed(?:ed|s)?)(?:$|[^a-z])/i;
const isFixture = (value) => fixture.test(value.replace(/([a-z])([A-Z])/g, "$1 $2"));
const fact = /^(?:address|streetAddress|email|phone|latitude|longitude|lat|lng|price|rent|revenue|rating|review(?:Count|Text)?|totalBookings|bookingId|guest(?:Name|Email)?|customer(?:Name|Email)?)$/i;
const identity = /^(?:id|name|title|slug|company|author|tenant|property|business)$/i;
const recordData = /^(?:records|rows|listings?|properties|customers?|contacts?|reviews?|testimonials?|bookings?|metrics|portfolio|businesses|submissions?|intakes?|projects?|visitors?|visitorCount)$/i;

function textOf(node) {
  return node && (ts.isStringLiteralLike(node) || ts.isIdentifier(node)) ? node.text : "";
}

function literal(node) {
  node = unwrap(node);
  return ts.isStringLiteralLike(node) || ts.isNumericLiteral(node) ||
    (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)) ||
    [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword, ts.SyntaxKind.NullKeyword].includes(node.kind);
}

function namedData(node, direct = false) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) {
      const name = textOf(parent.name);
      if (recordData.test(name) || isFixture(name)) return true;
      if (direct) return false;
    }
    if (ts.isFunctionLike(parent) || ts.isStatement(parent)) break;
  }
  return false;
}

function hardCodedRecord(node) {
  const keys = node.properties
    .filter((property) => ts.isPropertyAssignment(property) && literal(property.initializer))
    .map((property) => textOf(property.name));
  if (keys.some((key) => fact.test(key))) return true;
  const inArray = ts.isArrayLiteralExpression(node.parent);
  return keys.length >= 2 && (namedData(node) || (inArray && keys.some((key) => identity.test(key))));
}

function dataSource(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
    const callee = node.expression.getText();
    if (/^(?:import|require|fetch|URL|import\.meta\.glob)$/.test(callee)) return node.arguments?.[0];
  }
}

const colorNames = new Set((
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood " +
  "cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray " +
  "darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen " +
  "darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue " +
  "firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew " +
  "hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan " +
  "lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray " +
  "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid " +
  "mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream " +
  "mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen " +
  "paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue " +
  "saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen " +
  "steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen"
).split(" "));

function countColors(value, names = false) {
  const tokens = value.replace(/url\([^)]*\)/gi, "").match(
    /#[\da-f]+(?=$|[^\w-])|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\s*\(|[a-z_-][\w-]*/gi,
  ) ?? [];
  return tokens.filter((token) => (
    /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(token) ||
    token.endsWith("(") ||
    (names && colorNames.has(token.toLowerCase()))
  )).length;
}

function colorContext(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isPropertyAssignment(parent) || ts.isJsxAttribute(parent) || ts.isVariableDeclaration(parent)) {
      return /color|background|emissive|border|outline|shadow|fill|stroke|palette/i.test(textOf(parent.name));
    }
    if (ts.isNewExpression(parent)) return /(?:^|\.)Color$/.test(parent.expression.getText());
    if (ts.isStatement(parent) || ts.isJsxElement(parent)) break;
  }
  return false;
}

function countScrollDeclarations(declarations) {
  const visible = /^(?:auto|scroll)$/i;
  const overflowX = declarations.get("overflow-x") ?? declarations.get("overflow")?.split(/\s+/)[0] ?? "";
  return Number(visible.test(overflowX)) + Number(declarations.has("scrollbar-color")) +
    Number(declarations.has("scrollbar-width") && declarations.get("scrollbar-width") !== "none") +
    Number(/scrollbar/i.test(declarations.get("scrollbar-gutter") ?? "") ||
      /^stable\b/i.test(declarations.get("scrollbar-gutter") ?? ""));
}

// Delimit CSS declarations without treating semicolons inside CSS functions or strings as separators.
function inspectCss(file, source, counts) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const blocks = [];
  let start = 0;
  let depth = 0;
  for (const token of css.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[()[\]{};]/g)) {
    const char = token[0];
    if (char === "(" || char === "[") depth++;
    if (char === ")" || char === "]") depth--;
    if (depth || !/[{};]/.test(char) || char.length !== 1) continue;
    const text = css.slice(start, token.index).trim();
    start = token.index + 1;
    if (char === "{") {
      counts["shell-scrollbars"] += (text.match(/::-webkit-scrollbar[\w-]*/gi) ?? []).length;
      blocks.push({ theme: file === "src/index.css" && /^(?::root|@theme(?:\s+inline)?)$/.test(text), declarations: new Map() });
      continue;
    }
    const block = blocks.at(-1);
    if (!block) continue;
    const declaration = /^([\w-]+)\s*:\s*([\s\S]+)$/.exec(text);
    if (declaration) {
      const [, property, value] = declaration;
      block.declarations.set(property.toLowerCase(), value.replace(/\s*!important\s*$/i, "").trim());
      if (!block.theme || !property.startsWith("--")) {
        counts["colors-from-theme"] += countColors(value, !/^(?:content|font-family)$/i.test(property));
      }
    }
    if (char === "}") counts["shell-scrollbars"] += countScrollDeclarations(blocks.pop().declarations);
  }
}

function attribute(element, name) {
  const found = element.attributes.properties.find((prop) =>
    ts.isJsxAttribute(prop) && textOf(prop.name).toLowerCase() === name);
  if (!found) return undefined;
  if (!found.initializer) return true;
  const value = ts.isJsxExpression(found.initializer) ? found.initializer.expression : found.initializer;
  if (value?.kind === ts.SyntaxKind.FalseKeyword) return false;
  return value && ts.isStringLiteralLike(value) ? value.text.toLowerCase() : true;
}

function needsDictation(node) {
  const tag = node.tagName.getText();
  const editable = attribute(node, "contenteditable");
  if (editable !== undefined && editable !== false && editable !== "false") return true;
  if (tag === "textarea") return true;
  if (tag !== "input") return false;
  const type = attribute(node, "type");
  const inputMode = attribute(node, "inputmode");
  if (typeof inputMode === "string" && /^(?:numeric|decimal|tel)$/.test(inputMode)) return false;
  return typeof type !== "string" ||
    !/^(?:button|checkbox|color|date|datetime-local|email|file|hidden|image|month|number|password|radio|range|reset|submit|tel|time|url|week)$/.test(type);
}

function inspectCode(file, source, counts) {
  const ast = parse(file, source);
  const literalSpans = [];
  visit(ast, (node) => {
    if (node.kind === ts.SyntaxKind.AnyKeyword) counts["typescript-strict"]++;
    const specifier = dataSource(node);
    if (specifier) {
      const parts = ts.isTemplateExpression(specifier)
        ? [specifier.head, ...specifier.templateSpans.map((span) => span.literal)]
        : [specifier];
      if (parts.some((part) => ts.isTemplateLiteralToken(part) && isFixture(part.text) ||
        ts.isStringLiteralLike(part) && isFixture(part.text))) counts["real-data-only"]++;
    }
    if (ts.isArrayLiteralExpression(node) && namedData(node, true) && node.elements.some(literal)) {
      counts["real-data-only"]++;
    }
    if (ts.isObjectLiteralExpression(node)) {
      if (hardCodedRecord(node)) counts["real-data-only"]++;
      const styles = new Map();
      for (const prop of node.properties) {
        if (!ts.isPropertyAssignment(prop) || !ts.isStringLiteralLike(prop.initializer)) continue;
        const key = textOf(prop.name).replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());
        styles.set(key, prop.initializer.text.toLowerCase().trim());
      }
      counts["shell-scrollbars"] += countScrollDeclarations(styles);
    }
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && needsDictation(node)) {
      counts["free-text-needs-dictation"]++;
    }
    if (colorContext(node) && ts.isNumericLiteral(node) && /^0x[\da-f]+$/i.test(node.getText())) {
      counts["colors-from-theme"]++;
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) ||
        ts.isRegularExpressionLiteral(node) || ts.isJsxText(node)) {
      if (!ts.isRegularExpressionLiteral(node) && !ts.isJsxText(node)) {
        counts["colors-from-theme"] += countColors(node.text, colorContext(node));
        counts["shell-scrollbars"] += (node.text.match(
          /(?:^|\s)(?:(?:[\w-]+):)*(?:overflow(?:-x)?-(?:auto|scroll)|\[scrollbar-(?!width:none)[^\]]+\])(?=\s|$)/g,
        ) ?? []).length;
      }
      literalSpans.push([node.getStart(ast), node.end]);
    }
  });
  let cursor = 0;
  const segments = literalSpans.map(([start, end]) => {
    const segment = source.slice(cursor, start);
    cursor = end;
    return segment + " ";
  });
  segments.push(source.slice(cursor));
  for (const [comment] of segments.join("").matchAll(/\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g)) {
    counts["typescript-strict"] += (comment.match(/@ts-(?:ignore|nocheck|expect-error)\b/g) ?? []).length;
  }
}

export function inspectFile(file, source) {
  const counts = Object.fromEntries(ruleNames.map((name) => [name, 0]));
  if (file.endsWith(".html")) {
    const markup = source.replace(/<!--[\s\S]*?-->/g, "");
    for (const [, css] of markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
      inspectCss(file, css, counts);
    }
    for (const [tag] of markup.matchAll(/<[a-z](?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)) {
      const attrs = new Map(Array.from(tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g),
        ([, name, double, single, bare]) => [name.toLowerCase(), double ?? single ?? bare]));
      if (attrs.has("style")) inspectCss(file, "element {" + attrs.get("style") + "}", counts);
      for (const name of ["fill", "stroke", "color", "bgcolor"]) {
        counts["colors-from-theme"] += countColors(attrs.get(name) ?? "");
      }
      if (attrs.get("name")?.toLowerCase() === "theme-color") {
        counts["colors-from-theme"] += countColors(attrs.get("content") ?? "", true);
      }
      if (attrs.has("src") && isFixture(attrs.get("src"))) counts["real-data-only"]++;
    }
  } else if (file.endsWith(".css")) inspectCss(file, source, counts);
  else inspectCode(file, source, counts);
  return counts;
}

export function measure(root) {
  const result = Object.fromEntries(ruleNames.map((name) => [name, {}]));
  const files = ["index.html", "server.ts", "vite.config.ts",
    ...filesUnder(root, "src"), ...filesUnder(root, "public")].sort();
  for (const file of files) {
    if (/(?:^|\/)(?:__tests__|tests?)\/|\.(?:test|spec)\.[^.]+$/i.test(file)) continue;
    if (!/\.(?:[cm]?[jt]sx?|json|css|html)$/i.test(file)) continue;
    const counts = inspectFile(file, readFileSync(join(root, file), "utf8"));
    for (const name of ruleNames) if (counts[name]) result[name][file] = counts[name];
  }
  return result;
}
