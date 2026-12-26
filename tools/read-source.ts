/** Reads the structure of source text with TypeScript's own parser. The parser is
 *  a program of its own: one starts on first use and ends with this process. */
import { API, ModuleKind, ScriptTarget } from 'typescript/sync'
import { isNoSubstitutionTemplateLiteral, isStringLiteral } from 'typescript/ast'
import type { Node, NoSubstitutionTemplateLiteral, SourceFile, StringLiteral } from 'typescript/ast'

let parser: API | undefined
const typescript = () => parser ??= new API()

/** Hands over the parsed file. It is only there until `look` returns. The name
 *  says what is in it: `.ts`, `.tsx` or `.json`. */
export function withSource<T>(name: string, text: string, look: (source: SourceFile) => T): T {
  const parsed = typescript().createSourceFile(name, text)
  try { return look(parsed.sourceFile) } finally { parsed.dispose() }
}

/** Text in quotes, or in backticks with nothing filled in. */
export function isQuotedText(node: Node): node is StringLiteral | NoSubstitutionTemplateLiteral {
  return isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node)
}

export function withoutTypes(text: string): string {
  return typescript().transpileModule(text, { compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ES2022 } }).outputText
}
