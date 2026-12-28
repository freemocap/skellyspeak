import fs from 'node:fs'
import path from 'node:path'
import { standings, wordsIn, type Role } from './standing.ts'
import { sourceFiles } from './usage.ts'

/** How many words a text may have, by where it stands. Readers take in about a fifth of the words of a page
 * [@nielsen2008reading], and half the words made a site 58 % more usable [@nielsen1997concise]. What does not fit here
 * is too much for the place: leave it out, or make it two things that can be seen one by one. */
export const WORDS: Record<Role, number> = { label: 6, tip: 9, note: 12, text: 12, spoken: 14 }

/** What gives away that a machine wrote it, or that nobody read it again, and what to do instead. After the list of
 * signs that the editors of Wikipedia keep [@wikipedia2026aiwriting]. */
export const TELLTALES: readonly { name: string; pattern: RegExp; instead: string }[] = [
  { name: 'not X but Y', pattern: /\bnot (?:only|just|merely)\b|, not \w|\bnot \w+(?: \w+){0,4},? but\b|\brather than\b|\binstead of\b/i, instead: 'say what it is' },
  { name: 'dash', pattern: /—|–(?!\s?[\d{])/, instead: 'write two sentences, or a colon' },
  { name: 'semicolon', pattern: /[;；؛]/, instead: 'write two sentences, or leave one out' },
  { name: 'tail', pattern: /, (?:on|from|in|at|with) (?:GitHub|the web|the app)\b/i, instead: 'say it in one piece, as in "Code on GitHub"' },
  { name: 'trailing -ing', pattern: /, (?:making|helping|allowing|ensuring|letting|giving|showing|using|keeping|so that)\b/i, instead: 'leave it out, or start a new sentence' },
  { name: 'things that act', pattern: /\b(?:lets|allows|helps|enables) (?:you|users|people|learners)\b/i, instead: 'say what the person does' },
  { name: 'vague people', pattern: /\b(?:somebody|someone|whoever|nobody|everybody|everyone|anybody|anyone)\b/i, instead: 'say who it is' },
  { name: 'here is', pattern: /(?:^|[.:!?] )here(?:[’']s| is| are)\b/i, instead: 'show it' },
  { name: 'throat clearing', pattern: /\b(?:when it comes to|in order to|as well as|note that|keep in mind|it is worth|feel free)\b/i, instead: 'start with the thing' },
  { name: 'apology', pattern: /\b(?:oops|uh oh|whoops|sorry)\b/i, instead: 'say what happened and what to do' },
  { name: 'praise', pattern: /\b(?:great|awesome|amazing|well done|nice work|good job|congratulations)\b|!\s*$/i, instead: 'say what happened, without an exclamation mark' },
  { name: 'hype', pattern: /\b(?:journey|unlock your|dive in\w*|delve|elevate|empower\w*|boost\w*|supercharge\w*|unleash\w*|seamless\w*|effortless\w*|leverag\w+|robust|vibrant|cutting-edge|game-chang\w+|discover (?:the|your|new)|explore (?:the|your|new))\b/i, instead: 'say what it does' },
  { name: 'filler', pattern: /\b(?:really|simply|just|actually|truly|basically|easily|quickly|please|of course)\b/i, instead: 'leave the word out' },
]

/** Texts that may be longer or use one of those words, each with its reason. An entry that nothing needs any more fails
 * the check, so the list can only get shorter. */
const ALLOWED: Record<string, string> = {
  'Mel spectrogram, {value0}–{value1} Hz, measured to {value2} Hz, {value3} to {value4} dB': 'Read aloud only: it stands for the picture of a sound.',
}

/** Files whose texts follow no such rule. */
const APART: Record<string, string> = {
  'ui/src/app/tour/': 'The tour is switched off (TOUR_ENABLED). It gets short texts before it is switched on again.',
  'ui/src/features/world/beginning/story.ts': 'Skelly tells a story, in a voice of his own.',
}

type Dictionary = Record<string, string | Record<string, string>>
const shownIn = (dictionary: Dictionary, key: string): string => { const text = dictionary[key]; return typeof text === 'string' ? text : text?.other ?? key }

/** The signs in a text. A dash that stands alone means that there is no value. */
export const telltales = (text: string): readonly (typeof TELLTALES)[number][] => /\p{L}/u.test(text) ? TELLTALES.filter(({ pattern }) => pattern.test(text)) : []

/** Everything that is wrong with the texts of the interface. `others` are the translations, by the name of their file: the
 * signs that need no English are looked for there as well. */
export function audit(files: readonly { path: string; text: string }[], english: Dictionary, allowed: Record<string, string>, others: Record<string, Dictionary> = {}): string[] {
  const problems: string[] = [], needed = new Set<string>(), used = new Set<string>(), known = new Set(Object.keys(english))
  for (const file of files) {
    if (!/^ui\/src\/.*\.tsx?$/.test(file.path) || file.path.includes('/generated/') || Object.keys(APART).some(one => file.path.startsWith(one))) continue
    for (const { key, role, line } of standings(file.path, file.text, known)) {
      const text = shownIn(english, key), count = wordsIn(text), found: string[] = []
      used.add(key)
      if (count > WORDS[role]) found.push(`${count} words where a ${role} has at most ${WORDS[role]}: "${text}"`)
      for (const { name, instead } of telltales(text)) found.push(`"${text}" has the sign "${name}": ${instead}`)
      if (found.length && key in allowed) needed.add(key)
      else problems.push(...found.map(problem => `${file.path}:${line}: ${problem}`))
    }
  }
  for (const [language, dictionary] of Object.entries(others)) for (const key of used) {
    const text = shownIn(dictionary, key)
    if (/\p{L}/u.test(text) && TELLTALES[1].pattern.test(text) && !(key in allowed)) problems.push(`${language}: "${text}" has a dash: ${TELLTALES[1].instead}`)
  }
  for (const key of Object.keys(allowed)) if (!needed.has(key)) problems.push(`ui/tools/localization/plain-words.ts: "${key}" needs no exception any more; take it out`)
  return [...new Set(problems)]
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dirname, '../../..'), locales = path.join(root, 'ui/src/domain/localization/locales')
  const read = (name: string): Dictionary => JSON.parse(fs.readFileSync(path.join(locales, name), 'utf8'))
  const names = fs.readdirSync(locales).filter(name => name.endsWith('.json') && name !== 'english.json')
  const problems = audit(sourceFiles(root), read('english.json'), ALLOWED, Object.fromEntries(names.map(name => [name.replace('.json', ''), read(name)])))
  if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1 }
  else console.log(`Plain words: every text fits its place, ${Object.keys(ALLOWED).length} exceptions.`)
}
