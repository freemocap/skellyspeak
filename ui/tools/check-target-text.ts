import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as ts from 'typescript/ast'
import { TypeFlags, type Project, type Symbol } from 'typescript/sync'
import { isQuotedText, withProject, withSource } from '../../tools/read-source.ts'

/** Every word of a language that somebody learns opens: it says what it means and how it is read, and can be heard. There are
 * components for that. Whatever draws such a text by itself draws it flat: nobody finds out more about it. That is found
 *
 *   by the language    an element with `lang` on it, or spread over it, which draws a text of its own
 *   by what it is      a text that the core hands over in the language to learn, whatever has become of it on its way here
 *   by a <bdi>         which is there for a text that is in another language than the one around it
 *
 * What is no text to learn says so where it stands:
 *
 *   a name of somebody, of a place or of a language    <OwnName lang={…}>
 *   what the interface says itself                     lang={tr.browserLocale}, or tr(…)
 *   a picture of a text                                aria-hidden="true" on it or around it
 *   what is shown as it is                             <pre>, <code>
 *   what it means, and how it is read                  is called so: meaning, translation, romanized …
 *   anything else that has no `lang`                   a comment beside it, with the reason
 *
 * Words can also be kept from opening, with `interactive={false}`. That needs its reason in a comment beside it as well. On a key it
 * takes `onKey`, which leaves a press to the key and gives a pointer that rests on a word its card. There is no list of exceptions. */
const INSTEAD = 'Every word of a language opens: draw it with LineRow or LineBlock (features/world/lines), with TargetText, TargetPhrase or TargetMessage (components/reading), or, if it is a name, with OwnName (components/localization).'

export interface Fault { file: string; line: number; text: string; problem: 'flat' | 'shut' }
/** What only the types can tell about something that is drawn. */
interface Types {
  /** It is a text, and not something that has been drawn already. */
  isText: (node: ts.Node) => boolean
  /** It comes from the core, in the language that somebody learns. */
  isSpoken: (node: ts.Node) => boolean
}
const WITHOUT: Types = { isText: () => true, isSpoken: () => false }

const NAME = 'OwnName'
/** Nothing but text can stand in these. */
const TEXT_ONLY = new Set(['option', 'title', 'textarea']), AS_IT_IS = new Set(['pre', 'code'])
/** These are called like that in the contracts of the core, and are lines or words in the language to learn. Some of these names
 * mean nothing else in any type of the interface either. */
const SPOKEN = /^(?:text|transcript|said|says|quotes?|words?|phrase|phraseSeed|firstLine|back|example|sourceText|target)$/, ANYWHERE = /^(?:transcript|said|quotes?|phraseSeed|sourceText)$/
const OWN_LANGUAGE = /(?:meaning|translation|gloss|romani[sz]ed|romanization|pronunciation)$/i

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement

function attribute(node: Opening, name: string, source: ts.SourceFile): ts.JsxAttribute | undefined {
  return node.attributes.properties.find((one): one is ts.JsxAttribute => ts.isJsxAttribute(one) && one.name.getText(source) === name)
}

const isHidden = (node: Opening, source: ts.SourceFile): boolean => {
  const given = attribute(node, 'aria-hidden', source)
  return given !== undefined && (!given.initializer || /^\{?["']?true["']?\}?$/.test(given.initializer.getText(source)))
}

/** Whether something brings a language along when it is spread over an element: `{ lang, dir }`, or a name for that. */
function bringsLanguage(node: ts.Node, known: ReadonlySet<string>, source: ts.SourceFile): boolean {
  const either = (...nodes: ts.Node[]) => nodes.some(one => bringsLanguage(one, known, source))
  if (ts.isObjectLiteralExpression(node)) return node.properties.some(one => ts.isSpreadAssignment(one) ? either(one.expression) : one.name?.getText(source) === 'lang')
  if (ts.isTypeLiteralNode(node)) return node.members.some(one => ts.isPropertySignatureDeclaration(one) && one.name.getText(source) === 'lang')
  if (ts.isConditionalExpression(node)) return either(node.whenTrue, node.whenFalse)
  if (ts.isBinaryExpression(node)) return either(node.left, node.right)
  if (ts.isParenthesizedExpression(node)) return either(node.expression)
  return ts.isIdentifier(node) && known.has(node.text)
}

/** What such a thing is called in this file, whether it is made there or handed in. */
function languagesByName(source: ts.SourceFile): Set<string> {
  const known = new Set<string>()
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) || ts.isParameterDeclaration(node) || ts.isPropertySignatureDeclaration(node))
      if ([node.initializer, node.type].some(one => one && bringsLanguage(one, known, source))) known.add(node.name.getText(source))
    node.forEachChild(visit)
  }
  visit(source)
  return known
}

/** What the elements around a text tell about it. */
interface Around { language: boolean; foreign: boolean; asItIs: boolean }
const NOWHERE: Around = { language: false, foreign: false, asItIs: false }

/** What an element tells itself, instead of those around it. */
function tells(node: Opening, tag: string, known: ReadonlySet<string>, source: ts.SourceFile): Partial<Around> {
  const own: Partial<Around> = { ...(tag === 'bdi' ? { foreign: true } : {}), ...(AS_IT_IS.has(tag) ? { asItIs: true } : {}) }
  const given = attribute(node, 'lang', source)?.initializer
  if (given) return { ...own, language: ts.isJsxExpression(given) && given.expression?.getText(source) !== 'tr.browserLocale' }
  return node.attributes.properties.some(one => ts.isJsxSpreadAttribute(one) && bringsLanguage(one.expression, known, source)) ? { ...own, language: true } : own
}

/** Every text that comes out of an expression right here. The elements in it are looked at by themselves. */
function drawnBy(node: ts.Node, source: ts.SourceFile): ts.Node[] {
  const all = (...nodes: (ts.Node | undefined)[]): ts.Node[] => nodes.flatMap(one => one ? drawnBy(one, source) : [])
  if (ts.isJsxFragment(node)) return all(...node.children)
  if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node)) return all(node.expression)
  if (ts.isConditionalExpression(node)) return all(node.whenTrue, node.whenFalse)
  if (ts.isArrayLiteralExpression(node)) return all(...node.elements)
  if (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) return all(...comesTo(node))
  if (ts.isBinaryExpression(node)) switch (node.operatorToken.kind) {
    case ts.SyntaxKind.AmpersandAmpersandToken: return all(node.right)
    case ts.SyntaxKind.BarBarToken: case ts.SyntaxKind.QuestionQuestionToken: return all(node.left, node.right)
  }
  if (ts.isCallExpression(node)) {
    // What the interface says is no language to learn, and a list comes to what is made of each of its parts.
    if (/^tr\b/.test(node.expression.getText(source))) return []
    const made = node.arguments.filter(one => ts.isArrowFunction(one) || ts.isFunctionExpression(one))
    if (made.length > 0) return all(...made)
  }
  // `children` were drawn somewhere else, and are looked at there.
  const nothing = ts.isJsxText(node) || ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || isQuotedText(node) || ts.isNumericLiteral(node) || ['null', 'undefined', 'true', 'false', 'children'].includes(node.getText(source))
  return nothing ? [] : [node]
}

function comesTo(made: ts.ArrowFunction | ts.FunctionExpression): ts.Node[] {
  if (!ts.isBlock(made.body)) return [made.body]
  const found: ts.Node[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isReturnStatement(node) && node.expression) found.push(node.expression)
    else if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) node.forEachChild(visit)
  }
  visit(made.body)
  return found
}

/** There is a comment in this row, or in the one over it. */
const hasReason = (rows: readonly string[], row: number) => rows.slice(Math.max(0, row - 1), row + 1).some(one => /(?:^|[\s{>])\/[/*]+\s*\S+\s+\S/.test(one))

/** Everything in a file that nobody can open. */
function closedIn(source: ts.SourceFile, file: string, { isText, isSpoken }: Types): Fault[] {
  const faults: Fault[] = [], known = languagesByName(source), rows = source.text.split('\n')
  const rowOf = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart(source)).line
  const note = (node: ts.Node, problem: Fault['problem']) => faults.push({ file, line: rowOf(node) + 1, text: node.getText(source).replace(/\s+/g, ' ').slice(0, 60), problem })
  const isFlat = (text: ts.Node, { language, foreign, asItIs }: Around) => isText(text)
    && (language || !asItIs && (foreign && !OWN_LANGUAGE.test(text.getText(source)) || isSpoken(text)) && !hasReason(rows, rowOf(text)))
  const visit = (node: ts.Node, around: Around): void => {
    if (!ts.isJsxElement(node) && !ts.isJsxSelfClosingElement(node)) { node.forEachChild(child => visit(child, around)); return }
    const opening = ts.isJsxElement(node) ? node.openingElement : node, tag = opening.tagName.getText(source)
    const shut = attribute(opening, 'interactive', source)
    if (shut?.initializer?.getText(source) === '{false}' && !hasReason(rows, rowOf(shut))) note(shut, 'shut')
    if (tag === NAME || isHidden(opening, source)) return
    // What is handed over to an element besides its content is drawn somewhere else.
    for (const one of opening.attributes.properties) visit(one, NOWHERE)
    if (!ts.isJsxElement(node) || TEXT_ONLY.has(tag)) return
    const inside = /^[a-z]/.test(tag) ? { ...around, ...tells(opening, tag, known, source) } : around
    for (const child of node.children) {
      for (const text of drawnBy(child, source)) if (isFlat(text, inside)) note(text, 'flat')
      visit(child, inside)
    }
  }
  visit(source, NOWHERE)
  return faults
}

/** The names that a text is made of. */
function madeOf(node: ts.Node, source: ts.SourceFile, arguments_ = true): ts.Node[] {
  const all = (...nodes: (ts.Node | undefined)[]): ts.Node[] => nodes.flatMap(one => one ? madeOf(one, source, arguments_) : [])
  if (ts.isPropertyAccessExpression(node) || ts.isIdentifier(node)) return [node]
  if (ts.isParenthesizedExpression(node) || ts.isNonNullExpression(node) || ts.isAsExpression(node) || ts.isSpreadElement(node)) return all(node.expression)
  if (ts.isConditionalExpression(node)) return all(node.whenTrue, node.whenFalse)
  if (ts.isTemplateExpression(node)) return all(...node.templateSpans.map(span => span.expression))
  if (ts.isArrayLiteralExpression(node)) return all(...node.elements)
  if (ts.isBinaryExpression(node)) return node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ? all(node.right) : all(node.left, node.right)
  // `told.said.trim()`, and `quote(told.said)`.
  if (ts.isCallExpression(node)) return [...ts.isPropertyAccessExpression(node.expression) ? all(node.expression.expression) : [], ...arguments_ ? all(...node.arguments) : []]
  return []
}

/** The types of a program. Where a text comes from is found through every name that it was given on its way. */
function typesOf({ checker }: Project): Types {
  const declared = (symbol: Symbol | undefined, steps = 6): boolean => {
    const declaration = symbol?.declarations[0]
    if (!symbol || !declaration || steps === 0) return false
    const from = (nodes: ts.Node[]) => nodes.some(node => declared(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(node) ? node.name : node), steps - 1))
    if (declaration.kind === ts.SyntaxKind.PropertySignature) {
      const node = (/\/generated\/contracts\.ts$/i.test(declaration.path) ? SPOKEN : ANYWHERE).test(symbol.name) ? declaration.resolve() : undefined
      return node !== undefined && ts.isPropertySignatureDeclaration(node) && /^(?:string|(?:Array|ReadonlyArray)<string>|(?:readonly )?string\[\])(?: \| (?:null|undefined))*$/.test(node.type?.getText() ?? '')
    }
    if (declaration.kind !== ts.SyntaxKind.BindingElement && declaration.kind !== ts.SyntaxKind.VariableDeclaration) return false
    const node = declaration.resolve()
    if (node && ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) return declared(checker.getPropertyOfType(checker.getTypeAtLocation(node.parent), (node.propertyName ?? node.name)?.getText() ?? ''), steps - 1)
    return node !== undefined && ts.isVariableDeclaration(node) && node.initializer !== undefined && from(madeOf(node.initializer, node.getSourceFile(), false))
  }
  return {
    isText: node => { const type = checker.getTypeAtLocation(node); return !(type.isUnionType() ? type.getTypes() : [type]).some(({ flags }) => flags & TypeFlags.Object) },
    isSpoken: node => madeOf(node, node.getSourceFile()).some(name => declared(checker.getSymbolAtLocation(ts.isPropertyAccessExpression(name) ? name.name : name))),
  }
}

/** What can be found in a file by itself. */
export function closedText(file: string, text: string): Fault[] {
  return withSource(file, text, source => closedIn(source, file, WITHOUT))
}

/** And what it takes the types of the whole program for. `files` are below `root`. */
export function closedTexts(root: string, config: string, files: readonly string[]): Fault[] {
  return withProject(`${root}/${config}`, project => {
    const types = typesOf(project)
    return files.flatMap(file => {
      const source = project.program.getSourceFile(`${root}/${file}`)
      if (!source) throw new Error(`${file} is no part of ${config}.`)
      return closedIn(source, file, types)
    })
  })
}

/** Everything that draws something, besides the parts that draw the words themselves. */
function files(root: string, directory: string): string[] {
  return directory === 'ui/src/components/reading' ? [] : readdirSync(`${root}/${directory}`, { withFileTypes: true }).flatMap(entry => {
    const path = `${directory}/${entry.name}`
    return entry.isDirectory() ? files(root, path) : /(?<!\.test)\.tsx$/.test(entry.name) ? [path] : []
  })
}

if (import.meta.main) {
  const root = join(import.meta.dirname, '../..').replaceAll('\\', '/'), all = files(root, 'ui/src'), faults = closedTexts(root, 'ui/tsconfig.json', all)
  for (const { file, line, text, problem } of faults) console.error(`${file}:${line}: ${problem === 'flat' ? 'flat text of a language' : 'words that do not open, without a reason in a comment beside them'}: ${text}`)
  if (faults.length) { console.error(INSTEAD); process.exitCode = 1 }
  else console.log(`Words that open: no flat text of a language in ${all.length} files.`)
}
