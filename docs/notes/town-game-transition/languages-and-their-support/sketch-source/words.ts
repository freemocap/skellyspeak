// What the tables say, in plain words. The same sentences serve every language, so they are translated once and not 354 times.
import type { Language } from './data'

const FORMS = ['', 'one form', 'two forms', 'three forms', 'four forms', 'five forms', 'six forms', 'seven forms', 'eight forms', 'nine forms', 'ten forms']
const SAME: Record<string, Record<string, string>> = {
  '81A': { SOV: 'The verb comes last: “The baker bread bakes.”', VSO: 'The verb comes first: “Bakes the baker bread.”', VOS: 'The verb comes first, and whoever does it comes last: “Bakes bread the baker.”', OVS: 'What it is about comes first, and whoever does it comes last: “Bread bakes the baker.”', OSV: 'What it is about comes first: “Bread the baker bakes.”', 'No dominant order': 'The words can stand in almost any order: “The baker bakes bread”, “Bread bakes the baker”.' },
  '101A': { 'Subject affixes on verb': '“I”, “you” and “she” are mostly left out, because the verb already says who it is.', 'Optional pronouns in subject position': '“I” and “you” can be left out when it is clear who is meant.' },
  '13A': { 'Simple tone system': 'High or low matters: said in another tone, it is another word.', 'Complex tone system': 'The melody of a syllable matters: said in another tone, it is another word.' },
  '87A': { 'Noun-Adjective': 'Words that describe come after the thing: “bread warm”.', 'No dominant order': 'Words that describe can stand before or after the thing.' },
  '45A': { 'Binary politeness distinction': 'There are two words for “you”: one for people you know well, and a polite one.', 'Multiple politeness distinctions': 'There are several words for “you”, from close to very polite.', 'Pronouns avoided for politeness': 'It is polite not to say “you” at all, but a name or a title.' },
  '37A': { 'No definite or indefinite article': 'There is no “the” and no “a”.', 'Definite affix': '“The” is not a word of its own. It is a part of the noun.', 'No definite, but indefinite article': 'There is an “a”, but no “the”.', 'Demonstrative word used as definite article': '“The” and “that” are the same word.' },
  '116A': { 'Question particle': 'A small word turns a sentence into a question. Nothing else changes.', 'Interrogative intonation only': 'Only the voice turns a sentence into a question. The words stay as they are.', 'Interrogative verb morphology': 'The verb has a form of its own for questions.' },
  '55A': { Obligatory: 'Whatever is counted needs a counting word, as in “three sheets of paper”.' },
  '85A': { Postpositions: '“In the café” is said the other way round: “the café in”.' },
  '33A': { 'No plural': 'Nothing shows whether it is one or many: “two bread”.', 'Plural prefix': 'More than one is shown at the beginning of the word, not at the end.', 'Plural word': 'A small word of its own says that it is more than one.', 'Plural complete reduplication': 'Saying the word twice means more than one.' },
  '39A': { 'Inclusive/exclusive': 'There are two words for “we”: with you, and without you.' },
  '112A': { 'Double negation': '“Not” is said twice, before and after the verb.', 'Negative affix': '“Not” is a part of the verb.' },
  '131A': { 'Pure vigesimal': 'People count in twenties.', 'Hybrid vigesimal-decimal': 'People count in twenties up to a hundred.' },
}
/** What somebody notices who comes from another language. Whatever is the same in both is left out. */
export function different(one: Language, from: Language): string[] {
  if (one.code === from.code) return []
  const out: string[] = [], { facts } = one
  if (facts.poly) out.push('One word can say what takes a whole sentence in English.')
  for (const [key, says] of Object.entries(SAME)) { const value = facts[key]; if (typeof value === 'string' && value !== from.facts[key] && says[value]) out.push(says[value]) }
  const kinds = Array.isArray(facts.genders) ? facts.genders.join(' or ').replace(/ or (?=.* or )/, ', ') : ''
  const amount = { Two: 'one of two kinds', Three: 'one of three kinds', Four: 'one of four kinds', 'Five or more': 'one of five or more kinds' }[String(facts['30A'])]
  if (kinds || amount) out.splice(3, 0, `Every noun is ${kinds || amount}, and the words around it follow.`)
  const cases = facts['49A'] === '10 or more cases' ? 'ten forms or more' : typeof facts.cases === 'number' && facts['49A'] !== 'No morphological case-marking' ? FORMS[facts.cases] ?? `${facts.cases} forms` : { '3 cases': 'three forms', '4 cases': 'four forms', '5 cases': 'five forms', '6-7 cases': 'six or seven forms', '8-9 cases': 'eight or nine forms' }[String(facts['49A'])]
  if (cases && cases !== 'one form') out.splice(4, 0, `A noun has ${cases}, depending on the part it plays in the sentence.`)
  return out.slice(0, 8)
}

export function many(amount: number): string {
  const [size, name] = amount >= 1e9 ? [1e9, ' billion'] : amount >= 1e6 ? [1e6, ' million'] : amount >= 1e4 ? [1e3, '000'] : [1, '']
  const rounded = Number((amount / size).toPrecision(2))
  return name === '000' ? `${rounded},000` : `${rounded.toLocaleString('en')}${name}`
}
export const short = (amount: number) => amount >= 1e6 ? `${Number((amount / 1e6).toPrecision(2))}m` : amount >= 1000 ? `${Number((amount / 1000).toPrecision(2))}k` : String(amount)

const HOW_LONG: Record<string, string> = { long_grammar: 'a grammar', grammar: 'a short grammar', grammar_sketch: 'a sketch of the grammar', phonology_or_text: 'a study of its sounds, or texts', wordlist_or_less: 'a list of words' }
export function described({ grammar }: Language): string | null {
  if (!grammar) return null
  const [kind, year, pages, who] = grammar, name = who.replace(/[{}]/g, '').replace(new RegExp(`\\s*${year}.*$`), '').replace(/\s*\[.*$/, '').trim()
  return `The longest: ${HOW_LONG[kind] ?? 'a grammar'}${pages ? ` of ${pages.toLocaleString('en')} pages` : ''} (${name}, ${year})`
}

/** The three things a talk needs, each with its state and why. */
export function supports(one: Language): { sign: string; about: string; state: 'yes' | 'half' | 'no'; says: string }[] {
  const { hears, speaks, writes } = one, n = writes.n ?? 0, understood = `${Math.round((writes.understood ?? 0) * n / 100)} of ${n} test sentences`
  const badly = (writes.writes ?? 0) < 35
  return [
    { sign: 'mic', about: 'Hears you', state: hears.state === 'good' ? 'yes' : hears.state === 'none' ? 'no' : 'half', says: hears.state === 'good' ? `yes. ${hears.by === 'scribe' ? 'At most' : 'About'} ${Math.max(1, Math.round(hears.error!))} words in 100 come out wrong.` : hears.state === 'rough' ? 'too poorly. More than 25 words in 100 come out wrong.' : hears.state === 'unknown' ? 'not that we know. It is on a list, but nobody says how well it works.' : 'no. Neither service lists it.' },
    { sign: 'voice', about: 'Speaks', state: speaks ? 'yes' : 'no', says: speaks ? 'yes.' : one.speaks_only ? `no. There is a voice for ${one.speaks_only} only.` : 'no. Neither voice model lists it.' },
    { sign: 'pen', about: 'Reads and writes', state: ['listed', 'taught', 'tested'].includes(writes.state) ? 'yes' : 'no', says: writes.state === 'listed' ? 'yes. Google lists it for the AI that plays the villagers.' : writes.state === 'taught' ? 'yes. The app teaches it already.' : writes.state === 'tested' ? `yes. Google does not list it, but the AI understood ${understood}, and it writes as well as it does in listed languages.${writes.close ? ' That was close.' : ''}` : writes.state === 'failed' ? `not well enough. The AI understood ${understood}${(writes.understood ?? 0) >= 70 && badly ? ', but writes it poorly' : ''}.${writes.close ? ' That was close, and a longer test may change it.' : ''}` : 'not known. We found nothing to test it with.' },
  ]
}
