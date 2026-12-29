import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { FIGURES_BY, SERVICES, FOUNDATION, FREE_SOFTWARE, FUND, REPOSITORY, SEEN_BY, sourceOf, WIKIPEDIAS } from './links'
import { LOCALES } from './localization'
import support from '../generated/language-support.json'

const ROOT = resolve(import.meta.dirname, '../../..')
const { permissions } = JSON.parse(readFileSync(join(ROOT, 'native/capabilities/main.json'), 'utf8')) as { permissions: (string | { identifier: string; allow: { url: string }[] })[] }
const allowed = permissions.flatMap(one => typeof one === 'string' ? [] : one.allow.map(({ url }) => url))
/** As the native side reads it: a star stands for anything, slashes as well. */
const opens = (url: string) => allowed.some(pattern => new RegExp(`^${pattern.split('*').map(part => part.replace(/[.\\+?^$()[\]{}|]/g, '\\$&')).join('.*')}$`).test(url))

function* sources(folder: string): Generator<string> {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) yield* sources(path)
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) yield readFileSync(path, 'utf8')
  }
}
const all = [...sources(join(ROOT, 'ui/src'))]

it('opens every address of the app, and nothing that only looks like one', () => {
  for (const url of [REPOSITORY, `${REPOSITORY}/releases/tag/v5.2.0`, sourceOf('content/languages'), FOUNDATION, FUND, FREE_SOFTWARE, ...Object.values(SEEN_BY).flatMap(who => Object.values(who)), ...Object.values(FIGURES_BY), ...Object.values(SERVICES).map(one => one.page)]) expect(opens(url), url).toBe(true)
  for (const wiki of Object.values(WIKIPEDIAS)) expect(opens(`https://${wiki}.wikipedia.org/wiki/Swahili_language`), wiki).toBe(true)
  for (const url of ['https://example.org', 'https://example.org/en.wikipedia.org/wiki/x', 'http://freemocap.org', 'https://freemocap.org.example.org', 'https://github.com/somebody/else']) expect(opens(url), url).toBe(false)
})

it('has a Wikipedia for each language that the app can be read in', () => {
  expect(Object.keys(WIKIPEDIAS).sort()).toEqual(Object.keys(LOCALES).sort())
})

it('names whoever measured something as the source of a figure, and never ourselves', () => {
  for (const url of [...Object.values(SEEN_BY).flatMap(who => Object.values(who)), ...Object.values(FIGURES_BY), ...Object.values(SERVICES).map(one => one.page)]) expect(url, url).not.toContain(REPOSITORY)
})

it('has a page for whoever measured something, and for every model that is asked', () => {
  for (const [code, { heard, hearsWith, speaksWith }] of Object.entries(support as Record<string, { heard: { by: string }[]; hearsWith: string | null; speaksWith: string | null }>)) {
    for (const { by } of heard) expect(FIGURES_BY[by], `${code}: ${by}`).toMatch(/^https:/)
    for (const model of [hearsWith, speaksWith]) if (model) expect(SERVICES[model], `${code}: ${model}`).toBeDefined()
  }
})

it('writes addresses down in one place', () => {
  const written = all.flatMap(source => source.match(/openExternalLink\(\s*['"`]https?:[^)]*\)/g) ?? [])
  expect(written).toEqual([])
})

it('points to files and folders that are in the repository', () => {
  const paths = all.flatMap(source => [...source.matchAll(/<SourceLink path="([^"]+)"/g)].map(([, path]) => path))
  expect(paths.length).toBeGreaterThan(5)
  for (const path of paths) expect(existsSync(join(ROOT, path)), path).toBe(true)
  // The one that is put together out of the language it stands beside.
  expect(all.some(source => source.includes('path={`content/languages/${id}`}'))).toBe(true)
})
