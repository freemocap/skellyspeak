/** Reads the structure of source text with TypeScript's own parser. The parser is
 *  a program of its own: one starts on first use and ends with this process. */
import { API, ModuleKind, ScriptTarget } from 'typescript/sync'
import type { Project } from 'typescript/sync'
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

/** Hands over a whole program with its types, as a `tsconfig.json` has it. It is only there until `look` returns. */
export function withProject<T>(config: string, look: (project: Project) => T): T {
  const snapshot = typescript().createSnapshot({ openProjects: [config] })
  try {
    const project = snapshot.getConfiguredProject(config)
    if (!project) throw new Error(`${config} could not be opened.`)
    return look(project)
  } finally { snapshot.dispose() }
}

/** Text in quotes, or in backticks with nothing filled in. */
export function isQuotedText(node: Node): node is StringLiteral | NoSubstitutionTemplateLiteral {
  return isStringLiteral(node) || isNoSubstitutionTemplateLiteral(node)
}

export function withoutTypes(text: string): string {
  return typescript().transpileModule(text, { compilerOptions: { target: ScriptTarget.ES2022, module: ModuleKind.ES2022 } }).outputText
}
