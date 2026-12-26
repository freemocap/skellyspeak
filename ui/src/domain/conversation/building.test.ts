import { describe, expect, it } from 'vitest'
import type { LinePiece, LinesToBuild } from '../../generated/contracts'
import { deal, spoken, type Laid } from './building'

const piece = (text: string, others: string[] = [], glued = false): LinePiece => ({ text, romanized: null, meaning: `meaning of ${text}`, glued, others: others.map(other => ({ text: other, romanized: null, meaning: other })) })
const line = (text: string, ...pieces: LinePiece[]) => ({ text, romanized: null, meaning: text, pieces })
const SPANISH: LinesToBuild = { spaced: true, lines: [
  line('Quiero un café, por favor.', piece('quiero', ['quiere', 'quieren']), piece('un', ['una']), piece('café'), piece('por favor')),
  line('Un chocolate, gracias.', piece('un', ['una']), piece('chocolate'), piece('gracias')),
] }
/** The words of a line, in this order, with the first or another form on top. */
const lay = (lines: LinesToBuild, ...words: [string, number?][]): Laid[] => {
  const dealt = deal(lines, 'seed', true)
  return words.map(([text, shown = 0]) => ({ tile: dealt.find(({ tile }) => tile.forms[0].text === text)!.tile, shown }))
}

describe('building a line', () => {
  it('deals the words of both lines once, mixed, and the same way every time', () => {
    const words = deal(SPANISH, 'message', false).map(({ tile }) => tile.forms[0].text)
    expect([...words].sort()).toEqual(['café', 'chocolate', 'gracias', 'por favor', 'quiero', 'un'])
    expect(deal(SPANISH, 'message', false).map(({ tile }) => tile.id)).toEqual(deal(SPANISH, 'message', false).map(({ tile }) => tile.id))
    const orders = new Set(Array.from({ length: 30 }, (_, seed) => deal(SPANISH, `${seed}`, false).map(({ tile }) => tile.id).join()))
    expect(orders.size).toBeGreaterThan(20)
  })

  it('deals a word as often as one line needs it', () => {
    const twice: LinesToBuild = { spaced: true, lines: [line('Pan con pan.', piece('pan'), piece('con'), piece('pan')), line('Pan.', piece('pan'))] }
    expect(deal(twice, 'seed', true).map(({ tile }) => tile.id).sort()).toEqual(['con 0', 'pan 0', 'pan 1'])
  })

  it('has the right form on top where it should be easy, and any of them otherwise', () => {
    expect(deal(SPANISH, 'message', true).every(({ shown }) => shown === 0)).toBe(true)
    const shown = Array.from({ length: 30 }, (_, seed) => deal(SPANISH, `${seed}`, false).find(({ tile }) => tile.id === 'quiero 0')!.shown)
    expect(new Set(shown)).toEqual(new Set([0, 1, 2]))
  })

  it('sends a line of the book with its marks and capitals, and with the forms that were chosen', () => {
    expect(spoken(SPANISH, lay(SPANISH, ['quiero'], ['un'], ['café'], ['por favor']))).toBe('Quiero un café, por favor.')
    expect(spoken(SPANISH, lay(SPANISH, ['quiero', 1], ['un', 1], ['café'], ['por favor']))).toBe('Quiere una café, por favor.')
  })

  it('sends any other line as it was put together', () => {
    expect(spoken(SPANISH, lay(SPANISH, ['quiero', 2], ['un'], ['chocolate']))).toBe('Quieren un chocolate')
    expect(spoken(SPANISH, lay(SPANISH, ['gracias']))).toBe('Gracias')
  })

  it('goes by what the language does with spaces', () => {
    const mandarin: LinesToBuild = { spaced: false, lines: [line('我要一杯咖啡，谢谢。', piece('我', [], true), piece('要', [], true), piece('一', [], true), piece('杯', ['个', '本'], true), piece('咖啡', [], true), piece('谢谢'))] }
    expect(spoken(mandarin, lay(mandarin, ['我'], ['要'], ['一'], ['杯', 1], ['咖啡'], ['谢谢']))).toBe('我要一个咖啡，谢谢。')
    expect(spoken(mandarin, lay(mandarin, ['我'], ['要'], ['咖啡']))).toBe('我要咖啡')
    // The word that leans on the next one takes no space, whichever it is.
    const french: LinesToBuild = { spaced: true, lines: [line('L’eau et le café.', piece('l’', [], true), piece('eau'), piece('et'), piece('le'), piece('café'))] }
    expect(spoken(french, lay(french, ['l’'], ['eau'], ['et'], ['café']))).toBe('L’eau et café')
  })

  it('finds a word in its line whatever its vowel signs and accents, and keeps those of the line', () => {
    const arabic: LinesToBuild = { spaced: true, lines: [line('بِدِّي قَهْوِة، لَوْ سَمَحْت.', piece('بدي', ['بدك']), piece('قَهْوِة'), piece('لو سمحت'))] }
    expect(spoken(arabic, lay(arabic, ['بدي'], ['قَهْوِة'], ['لو سمحت']))).toBe('بِدِّي قَهْوِة، لَوْ سَمَحْت.')
    expect(spoken(arabic, lay(arabic, ['بدي', 1], ['قَهْوِة'], ['لو سمحت']))).toBe('بدك قَهْوِة، لَوْ سَمَحْت.')
  })
})
