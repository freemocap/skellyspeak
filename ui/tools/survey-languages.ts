/** Writes `ui/src/domain/world/languages.json`: what the map says about every language on it.
 *
 *   npx tsx ui/tools/survey-languages.ts   (from the repository root)
 *
 * The facts were gathered for `docs/notes/town-game-transition/16-languages-and-their-support.md` and lie
 * beside it. Only what the map shows is taken over, and what is remarkable about how a language is put
 * together becomes a few short names, each of which stands for one sentence that is translated once, with
 * an example from `language-examples.yaml`. How well the services hear, speak and write a language is what
 * their makers publish; see `content/speech/speech-routing.yaml` and `content/policies/language-support.yaml`. */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { parse } from 'yaml'

interface Gathered {
  code: string; name: string; own: string; names: Record<string, string>; level: string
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

/** What the makers of the services say about a language. */
export interface Published {
  /** Of 100 words, how many come out wrong, by the maker's own test, and whose that is. */
  hears: { wrong: number; by: string; most: boolean } | null
  speaks: string | null
  /** Listed by the maker of the model. How it did in a test of ours is not for the page of a language: that is no source. */
  writes: boolean
}
interface Routing { defaults: { transcription: string[]; speech: string[] }; language_sets: Record<string, Record<string, string>>; published_errors: Record<string, Record<string, number>>; [part: string]: unknown }
interface Support { listed: { languages: string[] } }
const MAKERS: Record<string, string> = { 'whisper-large-v3': 'OpenAI Whisper large v3', scribe_v2: 'ElevenLabs Scribe v2', eleven_v4_turbo: 'ElevenLabs v4', eleven_v3: 'ElevenLabs v3' }

export function published(code: string, routing: Routing, support: Support): Published {
  const heard = Object.entries(routing.published_errors).flatMap(([model, errors]) => errors[code] === undefined ? [] : [{ wrong: errors[code], by: MAKERS[model] ?? model, most: model === 'scribe_v2' }]).sort((a, b) => a.wrong - b.wrong)
  const speaks = routing.defaults.speech.find(model => speaking(routing, model).has(code))
  return { hears: heard[0] ?? null, speaks: speaks ? MAKERS[speaks] ?? speaks : null, writes: support.listed.languages.includes(code) }
}
/** The languages a voice is listed for, wherever the file keeps them. */
function speaking(routing: Routing, model: string): Set<string> {
  const models = routing.models as Record<string, { languages?: string | string[]; language_set?: string }> | undefined
  const entry = models?.[model]
  const set = entry?.language_set ?? (typeof entry?.languages === 'string' ? entry.languages : undefined) ?? model
  return new Set(Array.isArray(entry?.languages) ? entry.languages : Object.keys(routing.language_sets[set] ?? {}))
}

/** Interface locales, by the code Wikidata has for each. */
const LOCALES: Record<string, string> = { es: 'spanish', ar: 'arabic', zh: 'mandarin', yue: 'cantonese', fr: 'french', de: 'german', pt: 'portuguese' }
const inLocales = (by: Record<string, string>) => Object.fromEntries(Object.entries(by).flatMap(([code, text]) => LOCALES[code] ? [[LOCALES[code], text]] : []))

export function surveyLanguages(languages: readonly Gathered[], examples: Examples, routing: Routing, support: Support) {
  return languages.map(one => ({
    code: one.code,
    name: one.name,
    own: one.own,
    names: inLocales(one.names),
    level: one.level,
    speakers: one.speakers?.[0] ?? null,
    family: one.family.length > 1 ? [one.family[0], one.family[one.family.length - 1]] : one.family,
    kin: one.kin.slice(0, 5),
    script: one.script,
    remarkable: [...new Set([...Object.keys(examples[one.code]?.remarks ?? {}), ...remarkable(one)])].filter(name => !examples[one.code]?.not?.includes(name)),
    examples: examples[one.code]?.remarks ?? {},
    ...published(one.code, routing, support),
    wikipedia: { english: one.wikipedia.en, ...inLocales(one.wikipedia) },
  }))
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
  const { languages } = JSON.parse(readFileSync(resolve(root, 'docs/notes/town-game-transition/languages-and-their-support/languages.json'), 'utf8')) as { languages: Gathered[] }
  const read = <X>(path: string) => parse(readFileSync(resolve(root, path), 'utf8')) as X
  const out = surveyLanguages(languages, read<Examples>('ui/tools/language-examples.yaml'), read<Routing>('content/speech/speech-routing.yaml'), read<Support>('content/policies/language-support.yaml'))
  writeFileSync(resolve(root, 'ui/src/domain/world/languages.json'), `[\n${out.map(one => JSON.stringify(one)).join(',\n')}\n]\n`)
  console.log(`${out.length} languages; heard ${out.filter(one => one.hears).length}, spoken ${out.filter(one => one.speaks).length}, written ${out.filter(one => one.writes).length}, with examples ${out.filter(one => Object.keys(one.examples).length).length}`)
}
