import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import postcss from 'postcss'
import * as ts from 'typescript/ast'
import { isQuotedText, withSource } from '../../tools/read-source.ts'

/** Heads that are no thin row, each with its reason. An entry that nothing needs any more fails the check, so the list
 * can only get shorter. The first answer to a new head is never a line here: take something out of the head. */
const ALLOWED: Record<string, string> = {
  'exp-top': 'The coach writes the title of an explanation, and it has to be read whole.',
  'talk-head': 'Holds .talk-top, which is the row.',
  'ai-node-head': 'A step of the graph is drawn to the measures of the graph.',
}

export interface Head { name: string; file: string; line: number }
export interface Fault { at: string; problem: string }

const HEAD = /-(?:head|heading|toolbar)$/
/** Names and running text may be called a heading; they stand in a head and are none. */
const NAMES = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'strong', 'p'])

/** The classes that an element can have, out of a text, a template or a choice between them. */
function classesOf(node: ts.JsxOpeningLikeElement, source: ts.SourceFile): string[] {
  const given = node.attributes.properties.find(one => ts.isJsxAttribute(one) && one.name.getText(source) === 'className')
  if (!given || !ts.isJsxAttribute(given) || !given.initializer) return []
  const found: string[] = []
  const visit = (at: ts.Node): void => {
    if (isQuotedText(at) || ts.isTemplateHead(at) || ts.isTemplateMiddle(at) || ts.isTemplateTail(at)) found.push(...at.text.split(/\s+/).filter(Boolean))
    at.forEachChild(visit)
  }
  visit(given.initializer)
  return found
}

function elements(file: string, text: string, each: (tag: string, classes: string[], line: number) => void): void {
  withSource(file, text, source => {
    const visit = (node: ts.Node): void => {
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
        each(node.tagName.getText(source), classesOf(node, source), source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1)
      node.forEachChild(visit)
    }
    visit(source)
  })
}

/** Every header and every element called a head or a toolbar that does not stand on `one-row`. */
export function thickHeads(file: string, text: string): Head[] {
  const found: Head[] = []
  elements(file, text, (tag, classes, line) => {
    const named = NAMES.has(tag) ? undefined : classes.find(name => HEAD.test(name))
    if ((tag === 'header' || named) && !classes.includes('one-row')) found.push({ name: named ?? classes[0] ?? tag, file, line })
  })
  return found
}

/** The classes that stand on a thin row together with `one-row`. */
export function rowClasses(file: string, text: string): Set<string> {
  const found = new Set<string>()
  elements(file, text, (_tag, classes) => { if (classes.includes('one-row')) for (const name of classes) if (name !== 'one-row') found.add(name) })
  return found
}

function breaksRow(prop: string, value: string): boolean {
  if (prop === 'flex-wrap') return value !== 'nowrap'
  if (prop === 'flex-flow') return /wrap(?!-)|column/.test(value.replace('nowrap', ''))
  if (prop === 'flex-direction') return value.startsWith('column')
  if (prop === 'display') return !['flex', 'none'].includes(value)
  return prop === 'white-space' && value !== 'nowrap'
}

/** Styles that put a thin row into several lines after all. */
export function takenApart(file: string, css: string, rows: ReadonlySet<string>): Fault[] {
  const faults: Fault[] = []
  postcss.parse(css, { from: file }).walkDecls(decl => {
    const rule = decl.parent
    if (rule?.type !== 'rule' || !breaksRow(decl.prop, decl.value)) return
    for (const selector of (rule as unknown as { selectors: string[] }).selectors) {
      // Only the element that the selector ends on: what stands in the row is its own matter.
      const last = selector.trim().split(/[\s>+~]+(?![^(]*\))/).at(-1) ?? ''
      if ([...last.matchAll(/\.([\w-]+)/g)].some(([, name]) => rows.has(name)))
        faults.push({ at: `${file}:${decl.source?.start?.line ?? 0}`, problem: `${selector}: ${decl.prop}: ${decl.value}` })
    }
  })
  return faults
}

function files(directory: string, ending: RegExp): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = `${directory}/${entry.name}`
    return entry.isDirectory() ? files(path, ending) : ending.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : []
  })
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '../..').replaceAll('\\', '/')
  const errors: string[] = [], needed = new Set<string>(), rows = new Set<string>()
  let heads = 0
  for (const path of files(`${root}/ui/src`, /\.tsx$/)) {
    const file = path.slice(root.length + 1), text = readFileSync(path, 'utf8')
    for (const name of rowClasses(file, text)) { rows.add(name); heads += 1 }
    for (const { name, line } of thickHeads(file, text)) {
      if (name in ALLOWED) needed.add(name)
      else errors.push(`${file}:${line}: the head ${name} needs the class one-row (styles/components/rows.css)`)
    }
  }
  for (const path of files(`${root}/ui/src/styles`, /\.css$/)) for (const { at, problem } of takenApart(path.slice(root.length + 1), readFileSync(path, 'utf8'), rows)) errors.push(`${at}: a thin row stays one row: ${problem}`)
  for (const name of Object.keys(ALLOWED)) if (!needed.has(name)) errors.push(`ui/tools/check-rows.ts: ${name} needs no exception any more; take it out`)
  if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1 }
  else console.log(`Rows: ${heads} heads and bars stand on one thin row, ${needed.size} exceptions.`)
}
