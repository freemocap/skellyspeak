/** Writes `ui/src/domain/world/languages.json`: what the map says about every language on it.
 *
 *   npx tsx ui/tools/survey-languages.ts   (from the repository root)
 *
 * The facts were gathered for `docs/notes/town-game-transition/16-languages-and-their-support.md` and lie
 * beside it. Only what the map shows is taken over, and what is remarkable about how a language is put
 * together becomes a few short names, each of which stands for one sentence that is translated once, with
 * an example from `language-examples.yaml`. How well the services know a language is worked out by the core and
 * written to `ui/src/generated/language-support.json`. */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { parse } from 'yaml'

interface Gathered {
  code: string; name: string; own: string; names: Record<string, string>
  speakers: [number, number | null] | null; family: string[]; kin: string[]; script: string[]
  facts: Record<string, string | number | string[]>; wikipedia: Record<string, string>
  app?: unknown
}

/** By the feature of the World Atlas of Language Structures and its value: the sentence it stands for. */
const REMARKABLE: Record<string, Record<string, string>> = {
  '81A': { SOV: 'verb-last', VSO: 'verb-first', VOS: 'verb-first', OVS: 'object-first', OSV: 'object-first', 'No dominant order': 'any-order' },
  '101A': { 'Subject affixes on verb': 'verb-says-who', 'Optional pronouns in subject position': 'pronouns-left-out' },
  '13A': { 'Simple tone system': 'tones', 'Complex tone system': 'tones' },
  '87A': { 'Noun-Adjective': 'describing-after' },
  '45A': { 'Binary politeness distinction': 'polite-you', 'Multiple politeness distinctions': 'many-yous', 'Pronouns avoided for politeness': 'no-you' },
  '37A': { 'No definite or indefinite article': 'no-articles', 'Definite affix': 'the-is-an-ending', 'No definite, but indefinite article': 'no-the' },
  '116A': { 'Question particle': 'question-word', 'Interrogative intonation only': 'question-by-voice' },
  '55A': { Obligatory: 'counting-words' },
  '85A': { Postpositions: 'in-comes-after' },
  '33A': { 'No plural': 'no-plural', 'Plural complete reduplication': 'said-twice' },
  '39A': { 'Inclusive/exclusive': 'two-wes' },
  '112A': { 'Double negation': 'not-twice', 'Negative affix': 'not-in-the-verb' },
  '131A': { 'Pure vigesimal': 'twenties', 'Hybrid vigesimal-decimal': 'twenties' },
}

/** What is worth knowing before the first word, the most surprising first. */
export function remarkable({ facts }: Pick<Gathered, 'facts'>): string[] {
  const found: string[] = []
  if (facts.poly) found.push('whole-sentence-words')
  for (const [feature, values] of Object.entries(REMARKABLE)) {
    const says = values[String(facts[feature])]
    if (says) found.push(says)
  }
  if (Array.isArray(facts.genders) || ['Two', 'Three', 'Four', 'Five or more'].includes(String(facts['30A']))) found.push('kinds-of-nouns')
  if (/cases?$/.test(String(facts['49A'])) || Number(facts.cases ?? 0) > 2) found.push('nouns-change')
  return found
}

/** One line that shows it: what is said, the same in Latin letters, and what it means. */
type Line = [string, string | null, string | null]
type Examples = Record<string, { not?: string[]; remarks: Record<string, Line[]> }>

/** Interface locales, by the code Wikidata has for each. */
const LOCALES: Record<string, string> = { es: 'spanish', ar: 'arabic', zh: 'mandarin', yue: 'cantonese', fr: 'french', de: 'german', pt: 'portuguese' }
const inLocales = (by: Record<string, string>) => Object.fromEntries(Object.entries(by).flatMap(([code, text]) => LOCALES[code] ? [[LOCALES[code], text]] : []))

export function surveyLanguages(languages: readonly Gathered[], examples: Examples) {
  return languages.map(one => ({
    code: one.code,
    name: one.name,
    own: one.own,
    names: inLocales(one.names),
    speakers: one.speakers?.[0] ?? null,
    family: one.family.length > 1 ? [one.family[0], one.family[one.family.length - 1]] : one.family,
    kin: one.kin.slice(0, 5),
    script: one.script,
    remarkable: [...new Set([...Object.keys(examples[one.code]?.remarks ?? {}), ...remarkable(one)])].filter(name => !examples[one.code]?.not?.includes(name)),
    examples: examples[one.code]?.remarks ?? {},
    wikipedia: { english: one.wikipedia.en, ...inLocales(one.wikipedia) },
  }))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  const { languages } = JSON.parse(readFileSync(resolve(root, 'docs/notes/town-game-transition/languages-and-their-support/languages.json'), 'utf8')) as { languages: Gathered[] }
  const read = <X>(path: string) => parse(readFileSync(resolve(root, path), 'utf8')) as X
  const out = surveyLanguages(languages, read<Examples>('ui/tools/language-examples.yaml'))
  writeFileSync(resolve(root, 'ui/src/domain/world/families.json'), `{\n${languages.map(({ code, family }) => `${JSON.stringify(code)}:${JSON.stringify(family)}`).join(',\n')}\n}\n`)
  writeFileSync(resolve(root, 'ui/src/domain/world/languages.json'), `[\n${out.map(one => JSON.stringify(one)).join(',\n')}\n]\n`)
  console.log(`${out.length} languages, ${out.filter(one => Object.keys(one.examples).length).length} of them with examples`)
}
