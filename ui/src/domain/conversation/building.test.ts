import { describe, expect, it } from 'vitest'
import { word, wordsToBuild } from '../../../tests/fixtures/words-to-build'
import type { WordsToBuild } from '../../generated/contracts'
import { finished, OPEN, pauseAfter, possible, says, shown, sorted, spoken, timesOf, turned, type Placed, type Turn } from './building'

const SPANISH = wordsToBuild({
  marks: ['….', '¿…?', ','], ideas: ['No, prefiero pan. | No, I prefer bread.', '¿Quieres un café? | Do you want a coffee?', 'Tengo hambre. | I am hungry.'],
  doing: ['quiero | I want > quiero | I want · quieres | you want · querer | to want < quise | I wanted >> querré | I will want', 'prefiero | I prefer'],
  thing: ['pan | bread > pan | bread · panes | breads', 'café | coffee'], quality: ['hoy | today'],
  small: ['un | a > un | a (el) · una | a (la)', 'no | not'], phrase: ['no | no', 'por favor | please'],
})
/** Words in a line, by their text, with a form of theirs where one was chosen. */
const lay = (words: WordsToBuild, ...line: (string | [string, Turn])[]): Placed[] => line.map((one, at) => {
  const [text, turn] = typeof one === 'string' ? [one, null] : one
  const found = words.words.map((word, nth) => ({ word, nth })).filter(({ word }) => word.text === text)
  // What stands alone comes first, if there are two.
  return { key: `${at}`, word: found.at(-1)!.nth, turn, flowing: false, own: '' }
})
const formsOf = (text: string) => SPANISH.words.find(word => word.text === text)!.forms
const own = (text: string): Placed => ({ key: 'own', word: null, turn: null, flowing: false, own: text })
const small = (words: WordsToBuild, line: Placed[], at: number, text: string) => line.map((placed, nth) => nth === at ? { ...placed, word: words.words.findIndex(word => word.text === text && word.kind === 'small') } : placed)

describe('words to build with', () => {
  it('sorts them by what they are good for', () => {
    expect(sorted(SPANISH).map(({ kind, words }) => [kind, words.map(at => SPANISH.words[at].text)])).toEqual([
      ['phrase', ['no', 'por favor']], ['doing', ['quiero', 'prefiero']], ['thing', ['pan', 'café']], ['quality', ['hoy']], ['small', ['un', 'no']]])
  })

  it('turns a word to any of its forms, and shows it as it lay there until then', () => {
    const [want] = lay(SPANISH, 'quiero')
    expect(shown(SPANISH, want).text).toBe('quiero')
    expect(turned(SPANISH, want)).toEqual({ time: 'now', nth: 0 })
    expect(shown(SPANISH, { ...want, turn: { time: 'before', nth: 0 } })).toMatchObject({ text: 'quise', meaning: 'I wanted' })
    expect(timesOf(formsOf('quiero'))).toEqual(['before', 'now', 'later'])
    expect(timesOf(formsOf('pan'))).toEqual(['now'])
    // One that never changes has no forms, and one whose forms are on their way has none yet.
    expect(timesOf(formsOf('hoy'))).toEqual([])
    const coming: WordsToBuild = { ...SPANISH, words: [word('doing', 'quiero | I want', true)] }
    expect(turned(coming, lay(coming, 'quiero')[0])).toBeNull()
    expect(shown(coming, lay(coming, 'quiero')[0]).text).toBe('quiero')
  })

  it('sends a line with the marks of its language', () => {
    expect(spoken(SPANISH, lay(SPANISH, 'quiero', 'pan'), false)).toBe('Quiero pan.')
    expect(spoken(SPANISH, lay(SPANISH, ['quiero', { time: 'now', nth: 1 }], ['un', { time: 'now', nth: 0 }], 'café'), true)).toBe('¿Quieres un café?')
    expect(spoken(SPANISH, lay(SPANISH, ['quiero', { time: 'later', nth: 0 }], ['pan', { time: 'now', nth: 1 }]), false)).toBe('Querré panes.')
  })

  it('sets off what is said by itself, and leaves the choice', () => {
    const line = lay(SPANISH, 'no', 'quiero', 'pan', 'por favor')
    expect(spoken(SPANISH, line, false)).toBe('No, quiero pan, por favor.')
    expect(line.map((_, at) => pauseAfter(SPANISH, line, at))).toEqual([true, null, true, null])
    // Without the pause it says the opposite, and so does the other word that looks the same.
    expect(spoken(SPANISH, [{ ...line[0], flowing: true }, ...line.slice(1, 3)], false)).toBe('No quiero pan.')
    expect(spoken(SPANISH, small(SPANISH, line, 0, 'no').slice(0, 3), false)).toBe('No quiero pan.')
  })

  it('goes by what the language does with spaces', () => {
    const mandarin = wordsToBuild({ spaced: false, marks: ['…。', '…？', '，'], ideas: [], doing: ['要 | yào | want'], thing: ['咖啡 | kāfēi | coffee'], quality: [], small: ['我 | wǒ | I'], phrase: ['谢谢 | xièxie | thank you'] })
    expect(spoken(mandarin, lay(mandarin, '我', '要', '咖啡', '谢谢'), false)).toBe('我要咖啡，谢谢。')
    // A word that leans on the next one takes no space, whichever it is.
    const arabic = wordsToBuild({ marks: ['….', '…؟', '،'], ideas: [], doing: ['بدي | biddī | I want'], thing: ['خبز | khubiz | bread', 'شاي | shāy | tea'], quality: [], small: ['و- | wa- | and'], phrase: [] })
    expect(spoken(arabic, lay(arabic, 'بدي', 'خبز', 'و', 'شاي'), true)).toBe('بدي خبز وشاي؟')
  })

  it('writes a capital the way the language does', () => {
    const turkish = wordsToBuild({ marks: ['….', '…?', ','], ideas: [], doing: ['istiyorum | I want'], thing: [], quality: [], small: [], phrase: [] })
    expect(spoken(turkish, lay(turkish, 'istiyorum'), false, 'tr')).toBe('İstiyorum.')
    expect(spoken(turkish, lay(turkish, 'istiyorum'), false, 'es')).toBe('Istiyorum.')
  })

  it('has a blank paper for a word of one\'s own', () => {
    const line = [...lay(SPANISH, 'quiero'), own(' churros ')]
    expect(shown(SPANISH, line[1])).toMatchObject({ text: 'churros' })
    expect(turned(SPANISH, line[1])).toBeNull()
    expect(finished(line)).toBe(true)
    expect(spoken(SPANISH, [...line, ...lay(SPANISH, 'por favor')], false)).toBe('Quiero churros, por favor.')
    // As long as nothing stands on it, the line is not done.
    expect(shown(SPANISH, own('')).text).toBe(OPEN)
    expect(finished([...lay(SPANISH, 'quiero'), own('  ')])).toBe(false)
    expect(finished([])).toBe(false)
  })

  it('leaves room for it in an idea', () => {
    const words = wordsToBuild({ marks: ['….', '¿…?', ','], ideas: ['Me llamo … | My name is …', 'Soy …, gracias. | I am …, thank you.'], doing: ['me llamo | my name is'], thing: ['nombre | name'], quality: [], small: [], phrase: ['gracias | thank you'] })
    expect(possible(words).map(({ meaning }) => meaning)).toEqual(['My name is …'])
    const [idea] = possible(words)
    expect(says(words, lay(words, 'me llamo'), idea)).toBe(false)
    expect(says(words, [...lay(words, 'me llamo'), own('')], idea)).toBe(false)
    expect(says(words, [...lay(words, 'me llamo'), own('Ana')], idea)).toBe(true)
    expect(says(words, [...lay(words, 'gracias'), own('Ana')], idea)).toBe(false)
  })

  it('has ideas as far as the words go, and knows when one of them is said', () => {
    expect(possible(SPANISH).map(({ meaning }) => meaning)).toEqual(['No, I prefer bread.', 'Do you want a coffee?'])
    // The second one needs a form that comes later.
    const coming = { ...SPANISH, words: SPANISH.words.map(word => ({ ...word, forms: null })) }
    expect(possible(coming).map(({ meaning }) => meaning)).toEqual(['No, I prefer bread.'])
    const [idea] = possible(SPANISH)
    expect(says(SPANISH, lay(SPANISH, 'no', 'prefiero', 'pan'), idea)).toBe(true)
    expect(says(SPANISH, lay(SPANISH, 'no', 'prefiero', ['pan', { time: 'now', nth: 1 }]), idea)).toBe(false)
  })
})
