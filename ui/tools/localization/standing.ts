import * as ts from 'typescript/ast'
import { isQuotedText, withSource } from '../../../tools/read-source.ts'

/** Where a text of the interface stands, which says how long it may be. */
export type Role = 'label' | 'tip' | 'spoken' | 'note' | 'text'
export interface Standing { key: string; role: Role; file: string; line: number }

/** Something to press, a title, a heading or the name of a value: read at a glance. */
const LABELS = new Set(['button', 'summary', 'h1', 'h2', 'h3', 'h4', 'label', 'legend', 'th', 'option', 'dt', 'strong', 'SourceLink'])
/** Wrappers that say nothing about what is in them. */
const INLINE = new Set(['span', 'b', 'bdi', 'i', 'em', 'a', 'Fragment', 'mark'])
const NOTE = /note|hint|sub\b|lead|about/

const nameOf = (node: ts.Node, source: ts.SourceFile): string => node.getText(source)

function roleOf(node: ts.Node, source: ts.SourceFile): Role {
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (ts.isJsxAttribute(at)) {
      const name = nameOf(at.name, source)
      if (name === 'title') return 'tip'
      if (name.startsWith('aria-') || name === 'alt') return 'spoken'
      if (name === 'label' || name === 'heading' || name === 'placeholder') return 'label'
      return 'text'
    }
    if (ts.isJsxElement(at)) {
      const { tagName, attributes } = at.openingElement
      const tag = nameOf(tagName, source)
      const styled = attributes.properties.find(one => ts.isJsxAttribute(one) && nameOf(one.name, source) === 'className')
      if (styled && NOTE.test(nameOf(styled, source))) return 'note'
      if (LABELS.has(tag)) return 'label'
      if (INLINE.has(tag)) continue
      return tag === 'p' || tag === 'small' || tag === 'li' || tag === 'figcaption' ? 'note' : 'text'
    }
    if (ts.isPropertyAssignment(at)) return /label|name|title|heading/i.test(nameOf(at.name, source)) ? 'label' : 'text'
  }
  return 'text'
}

/** Every text that a file asks for, with where it stands there. A text that waits in a table of the file, such as
 * `{ label: 'Skills' }`, counts too when `known` has it. */
export function standings(file: string, text: string, known: ReadonlySet<string> = new Set()): Standing[] {
  return withSource(file, text, source => {
    const found: Standing[] = [], asked = new Set<ts.Node>()
    const add = (key: string, node: ts.Node) => found.push({ key, role: roleOf(node, source), file, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 })
    const literals = (node: ts.Node): string[] => isQuotedText(node) ? (asked.add(node), [node.text])
      : ts.isParenthesizedExpression(node) ? literals(node.expression)
        : ts.isConditionalExpression(node) ? [...literals(node.whenTrue), ...literals(node.whenFalse)] : []
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node)) {
        const name = nameOf(node.expression, source)
        if (['tr', 'tr.rich', 't', 'messageKey'].includes(name)) {
          const argument = node.arguments[name === 't' ? 1 : 0]
          if (argument) for (const key of literals(argument)) add(key, node)
        }
      } else if (isQuotedText(node) && !asked.has(node) && known.has(node.text)) add(node.text, node)
      node.forEachChild(visit)
    }
    visit(source)
    return found
  })
}

/** Words as somebody reads them. What is filled in counts as one. */
export const wordsIn = (text: string): number => (text.replace(/\{\w+\}/g, 'one').match(/[\p{L}\p{N}][\p{L}\p{N}’'.,:×%-]*/gu) ?? []).length
