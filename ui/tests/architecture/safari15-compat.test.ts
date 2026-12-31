import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { expect, it, vi } from 'vitest'
import { target } from '../../vite.config'

vi.setConfig({ testTimeout: 30_000 })

const uiRoot = fileURLToPath(new URL('../../', import.meta.url))
const srcRoot = join(uiRoot, 'src')

function walkSourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) files.push(...walkSourceFiles(full))
    else if (/\.(ts|tsx|js|jsx)$/.test(entry) && !/\.(test|spec|fixtures)\./.test(entry)) files.push(full)
  }
  return files
}

it('targets Safari 15 for both JavaScript and CSS production builds', async () => {
  expect(target).toContain('safari15')

  const ENTRY = 'virtual-compat.ts'
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [{
      name: 'compat-probe',
      resolveId: id => id === ENTRY ? id : null,
      load: id => id === ENTRY ? 'export class Probe { static value = 0; static { this.value = 42 } }' : null,
    }],
    build: { write: false, target, rolldownOptions: { input: ENTRY } },
  })
  const { output } = [result].flat()[0] as { output: { type: string; code?: string }[] }
  const code = output.map(chunk => chunk.type === 'chunk' ? chunk.code ?? '' : '').join('\n')
  expect(code).not.toMatch(/\bstatic\s*\{/)
})

it('contains no RegExp lookbehind or post-Safari-15 runtime APIs in shipped UI source', () => {
  const forbidden: [string, RegExp][] = [
    ['RegExp lookbehind (?<= or (?<!) — SyntaxError before Safari 16.4 / macOS 13.3', /\(\?<[=!]/],
    ['ES2023 Array copy/search methods — unsupported before Safari 16', /\.(toSorted|toReversed|toSpliced|findLast|findLastIndex)\s*\(/],
    ['ES2024 grouping or Promise.withResolvers — unsupported before Safari 17.4', /\b((?:Object|Map)\.groupBy|Promise\.withResolvers|AbortSignal\.any|URL\.canParse)\b/],
    ['AbortSignal.timeout — unsupported before Safari 16', /\bAbortSignal\.timeout\b/],
  ]
  const violations: string[] = []
  for (const file of walkSourceFiles(srcRoot)) {
    const rel = relative(uiRoot, file).replace(/\\/g, '/')
    const text = readFileSync(file, 'utf8')
    for (const [reason, pattern] of forbidden) {
      if (pattern.test(text)) violations.push(`${rel}: ${reason}`)
    }
  }
  expect(violations, 'Safari 15 / macOS 12 Monterey compatibility violations').toEqual([])
})
