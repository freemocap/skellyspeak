import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postcss, { type AnyNode, type Declaration, type Root } from "postcss";

/// The stylesheet root. `index.css` is the manifest and `tokens.css` is the only
/// sheet that may hold literal values; every other sheet is owned by one surface.
const root = "ui/src/styles";
const manifest = "index.css";
const tokens = "foundations/tokens.css";

/// Media queries cannot read custom properties, so the breakpoint set lives
/// here. A query on any other width or height fails the check. 860 and 400
/// are the width tiers (components/layout/useWidthTier.ts).
const BREAKPOINTS = { width: [380, 400, 480, 600, 860], height: [550] };

/// Runtime color data: the skill-domain palette and Rust-generated appearance
/// defaults. Literal stylesheet colors still belong in tokens.css.
const PALETTE_MODULES = new Set(["ui/src/domain/learning/catalog/skill-domains.ts", "ui/src/generated/contracts.ts"]);

const errors: string[] = [];
function sheetNames(directory: string, prefix = ""): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const name = `${prefix}${entry.name}`;
    if (entry.isDirectory()) return sheetNames(join(directory, entry.name), `${name}/`);
    return entry.name.endsWith(".css") ? [name] : [];
  }).sort();
}
const sheets = sheetNames(root);

// ── Manifest ────────────────────────────────────────────────────────────────
const index = readFileSync(join(root, manifest), "utf8");
const imported: string[] = [];
postcss.parse(index, { from: join(root, manifest) }).walkAtRules("import", (rule) => {
  const match = /^['"]\.\/([\w./-]+\.css)['"]$/.exec(rule.params);
  if (!match) errors.push(`${root}/${manifest}: expected a local stylesheet import, got ${rule.params}`);
  else if (imported.includes(match[1])) errors.push(`${root}/${manifest}: imports ${match[1]} more than once`);
  else imported.push(match[1]);
});
for (const name of sheets) {
  if (name !== manifest && !imported.includes(name))
    errors.push(`${root}/${name}: exists but ${manifest} does not import it, so nothing loads it`);
}
for (const name of imported) {
  if (!sheets.includes(name)) errors.push(`${root}/${manifest}: imports ${name}, which does not exist`);
}
if (imported[0] !== tokens)
  errors.push(`${root}/${manifest}: ${tokens} must be the first import, so every later sheet can read the custom properties`);

const parsed: { name: string; path: string; css: Root }[] = sheets.map((name) => {
  const path = `${root}/${name}`;
  return { name, path, css: postcss.parse(readFileSync(path, "utf8"), { from: path }) };
});
const where = (path: string, node: { source?: { start?: { line: number } } }) =>
  `${path}:${node.source?.start?.line ?? 0}`;

// ── Custom properties: declared once, in tokens.css :root ──────────────────
const declared = new Set<string>();
const scoped = new Set<string>();
const overrides: { prop: string; at: string }[] = [];
// Registered animation values may vary in keyframes; their defaults still live
// in tokens.css. Ordinary selectors cannot redefine shared design tokens.
const registered = new Set<string>();
for (const { css } of parsed) css.walkAtRules("property", rule => { registered.add(rule.params); });
for (const { name, path, css } of parsed) {
  css.walkDecls((decl) => {
    if (!decl.prop.startsWith("--")) return;
    const parent = decl.parent;
    if (parent?.parent?.type === "atrule" && parent.parent.name === "keyframes" && registered.has(decl.prop)) {
      overrides.push({ prop: decl.prop, at: where(path, decl) });
      return;
    }
    const selector = parent?.type === "rule" ? (parent as {selector:string}).selector : "";
    const theme = /^:root(?:\[data-(?:theme|palette|density|spacing|depth)='[a-z_]+'\])+$/.test(selector);
    // Script families follow explicit text-language boundaries, and the characters
    // scripts share follow the text's direction; only these font roles may vary
    // here. All other tokens remain root/theme-owned.
    const languageFont = /^:where\((?:\[lang(?:\|="[a-z]{2,3}")?\]|:dir\(rtl\))\)$/.test(selector)
      && ["--font-scripts", "--font-sans", "--font-serif", "--font-mono"].includes(decl.prop);
    if (name !== tokens || (selector !== ":root" && !theme && !languageFont))
      errors.push(`${where(path, decl)}: ${decl.prop} must be a root token or theme override in ${tokens}`);
    const context: string[] = [];
    let ancestor = parent?.parent;
    while (ancestor && ancestor.type !== "root") {
      if (ancestor.type === "atrule") context.unshift(`@${ancestor.name} ${ancestor.params}`);
      ancestor = ancestor.parent;
    }
    const key = `${context.join("/") }:${selector}:${decl.prop}`;
    if (scoped.has(key)) errors.push(`${where(path, decl)}: ${decl.prop} is declared twice in ${selector}`);
    scoped.add(key);
    if (selector === ":root") declared.add(decl.prop);
    else overrides.push({prop:decl.prop,at:where(path,decl)});
  });
}
for (const {prop,at} of overrides) if (!declared.has(prop)) errors.push(`${at}: theme override ${prop} has no root default`);

/// Every var() must name a declared token and carry no fallback: tokens.css
/// gives each one a default, so a fallback can only hide a typo.
function checkReferences(text: string, at: string) {
  for (const [, name, comma] of text.matchAll(/var\(\s*(--[\w-]+)\s*(,)?/g)) {
    if (!declared.has(name)) errors.push(`${at}: ${name} is not declared in ${tokens}`);
    if (comma) errors.push(`${at}: var(${name}, …) has a fallback; ${tokens} already gives it a default`);
  }
}

// ── Literal values outside tokens.css ──────────────────────────────────────
const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}(?![\w-])|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/;
const NAMED_COLOUR = /(^|[\s,(])(white|black)(?=$|[\s,)])/;
const COLOUR_PROPERTY = /^(color|background(-color)?|border(-[a-z-]+)?-color|border(-[a-z]+)*|outline(-color)?|fill|stroke|box-shadow|text-shadow|accent-color|caret-color|text-decoration(-color)?)$/;
const LENGTH = /(?<![\w-])-?\d*\.?\d+(px|rem|%)(?![\w-])/;
const TIME = /(?<![\w-])\d*\.?\d+m?s(?![\w-])/;

function literalProblem(decl: Declaration): string | null {
  const { prop, value } = decl;
  if (COLOUR_LITERAL.test(value)) return "a literal colour; use a semantic colour token";
  if (COLOUR_PROPERTY.test(prop) && NAMED_COLOUR.test(value)) return "a named colour; use a semantic colour token";
  if (value.includes("var(--c-")) return "a palette primitive; primitives are private to tokens.css";
  if (prop === "font-size" && /\d(px|rem)/.test(value)) return "a literal font size; use a --text-* token";
  if (prop === "font" && /\d(px|rem)/.test(value)) return "a literal font size; use a --text-* token";
  if (prop === "font-weight" && /^(\d+|bold|bolder|lighter)$/.test(value)) return "a literal font weight; use a --weight-* token";
  if (prop === "font" && /^(\d{3}|bold|bolder|lighter)\s/.test(value)) return "a literal font weight; use a --weight-* token";
  if (/radius$/.test(prop) && LENGTH.test(value)) return "a literal radius; use a --radius-* token";
  if (prop === "z-index" && !/^(var\(|auto$)/.test(value)) return "a literal layer; use a --z-* token";
  if (prop === "line-height" && /^\d*\.?\d+$/.test(value)) return "a literal line height; use a --leading-* token";
  if (/^(padding|margin|gap|row-gap|column-gap)(-[a-z-]+)?$/.test(prop) && !value.includes("calc(") && LENGTH.test(value.replace(/\b0(px|rem|%)?\b/g, "")))
    return "a literal spacing value; use a --space-* token";
  if (/^border(-(top|right|bottom|left|inline|block)(-start|-end)?)?(-width)?$/.test(prop) && /(?<![\w.-])\d*\.?\d+px(?![\w-])/.test(value))
    return "a literal border width; use a --border-width* token";
  if (/^(transition|animation)(-duration|-delay)?$/.test(prop) && TIME.test(value)) return "a literal duration; use a --dur-* token";
  return null;
}

// ── Sheets ──────────────────────────────────────────────────────────────────
// One selector index shared across every sheet: a selector group owned twice is
// a defect no matter which file holds the second copy.
const seen = new Map<string, string>();
for (const { name, path, css } of parsed) {
  css.walkAtRules("media", (rule) => {
    for (const [, , axis, px] of rule.params.matchAll(/\((min|max)-(width|height)\s*:\s*(\d+)px\)/g)) {
      if (!BREAKPOINTS[axis as "width" | "height"].includes(Number(px)))
        errors.push(`${where(path, rule)}: ${axis} breakpoint ${px}px is not in BREAKPOINTS (${BREAKPOINTS[axis as "width" | "height"].join(", ")})`);
    }
  });
  css.walkRules((rule) => {
    const scope: string[] = [];
    for (let parent: AnyNode | undefined = rule.parent; parent; parent = parent.parent) {
      if (parent.type === "atrule") scope.unshift(`@${parent.name} ${parent.params}`);
    }
    if (scope.some((s) => s.startsWith("@keyframes"))) return;
    const key = `${scope.join(" / ")} | ${rule.selector}`;
    const first = seen.get(key);
    if (first !== undefined)
      errors.push(`${where(path, rule)}: repeated selector ${rule.selector} in the same scope (first at ${first})`);
    seen.set(key, where(path, rule));

    const properties = new Set<string>();
    rule.each((node) => {
      if (node.type !== "decl") return;
      const at = where(path, node);
      if (properties.has(node.prop)) errors.push(`${at}: repeated property ${node.prop}`);
      properties.add(node.prop);
      if (node.important) errors.push(`${at}: !important is not permitted; resolve component ownership or specificity`);
    });
  });
  css.walkDecls((decl) => {
    const at = where(path, decl);
    checkReferences(decl.value, at);
    if (name === tokens) return;
    const problem = literalProblem(decl);
    if (problem) errors.push(`${at}: ${decl.prop}: ${decl.value} is ${problem}`);
  });
}

// ── TypeScript: the same token contract for inline styles and runtime writes ─
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
for (const path of sources("ui/src")) {
  readFileSync(path, "utf8").split("\n").forEach((line, i) => {
    const at = `${path}:${i + 1}`;
    checkReferences(line, at);
    for (const [, name] of line.matchAll(/(?:setProperty\(\s*|['"])(--[\w-]+)['"]?\s*[:,)]/g)) {
      if (!declared.has(name)) errors.push(`${at}: ${name} is written from TypeScript but not declared in ${tokens}`);
    }
    if (line.includes("var(--c-")) errors.push(`${at}: a palette primitive; primitives are private to tokens.css`);
    if (!PALETTE_MODULES.has(path) && /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?)\(/.test(line))
      errors.push(`${at}: a literal colour; reference a token (var(--…) or cssToken) instead`);
  });
}

if (errors.length) throw new Error(errors.join("\n"));
console.log(
  `Styles: ${sheets.length} sheets, manifest complete, every token reference declared, no literal colours, sizes, weights, line heights, spacing, border widths, radii, durations or layers outside ${tokens}, breakpoints within the set, no repeated selectors or properties and no !important.`,
);
