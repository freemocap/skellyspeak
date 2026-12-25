import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../tests/fixtures/world'
import { aloud, answersTo, asking, hasGap, phrasesFor, toWrite } from './phrasebook'

const { phrasebook: book, regions, templates } = worldCatalog
const goods = templates.shop_items.map(item => item.id)

describe('the first words of a village', () => {
  // Every open place, so a variety that is missing something shows here by name.
  const open = regions.regions.filter(region => regions.open_languages.includes(region.default_language))
  it.each(open.map(region => [region.id, region] as const))('are complete in %s', (_, region) => {
    const phrases = phrasesFor(book, region.default_language, region.default_variety)!
    const said = phrases.groups.flatMap(group => group.phrases)
    expect(said).toHaveLength(book.phrases.length)
    for (const { text, meaning } of [...said, { ...phrases.farewell, meaning: 'the goodbye' }]) expect(text, meaning).toBeTruthy()
    expect(Object.keys(phrases.goods).sort()).toEqual([...goods].sort())
    expect(phrases.notes.length).toBeGreaterThan(2)
  })

  it('are said the way that village says them', () => {
    const line = (language: string, variety: string, id: string) => phrasesFor(book, language, variety)!.groups.flatMap(group => group.phrases).find(phrase => phrase.id === id)!.text
    const { lines, varieties } = book.languages.arabic
    expect(line('arabic', 'arabic-levantine', 'what-is-this')).toBe(lines['what-is-this'].text)
    expect(line('arabic', 'arabic-modern-standard', 'what-is-this')).toBe(varieties['arabic-modern-standard'].lines['what-is-this'].text)
  })

  it('are missing for a language nobody has written them in', () => {
    expect(phrasesFor(book, 'welsh', 'welsh-wales')).toBeNull()
    expect(asking(book, 'welsh', 'welsh-wales', goods[0])).toBeNull()
  })
})

describe('what somebody says first', () => {
  const [spanish, arabic] = [phrasesFor(book, 'spanish', 'spanish-mexico')!, phrasesFor(book, 'arabic', 'arabic-levantine')!]

  const ids = (phrases: typeof spanish, said: string) => answersTo(phrases, said)?.map(phrase => phrase.id) ?? null

  it('is recognised however it was punctuated or marked', () => {
    const bread = spanish.openers.find(opener => opener.id === 'shop-bread')!
    expect(ids(spanish, bread.text)).toEqual(['yes', 'over-there', 'no'])
    expect(ids(spanish, bread.text.replace(/[¡!¿?.]/g, '').toLowerCase())).toEqual(['yes', 'over-there', 'no'])
    const awning = arabic.openers.find(opener => opener.id === 'shop-awning')!
    // Vowel marks are for reading; leaving them out says the same thing.
    expect(ids(arabic, awning.text.normalize('NFD').replace(/\p{M}/gu, ''))).toEqual(['red', 'blue', 'green'])
  })

  it('is answered with one of the choices it names, whoever wrote it', () => {
    expect(ids(spanish, '¡Qué colores! ¿Lo quieres azul, o tal vez verde?')).toEqual(['blue', 'green'])
    expect(ids(spanish, 'Hay una estrella y un pez.')).toEqual(['fish', 'star'])
    expect(ids(arabic, 'بدك ديك ولا سمكة؟')).toEqual(['rooster', 'fish'])
    // One of them is no choice, and part of a word is not the word.
    expect(ids(spanish, 'El toldo es azul.')).toBeNull()
    expect(ids(spanish, 'Un azulejo y una verdura.')).toBeNull()
    expect(ids(spanish, 'Hoy hace sol.')).toBeNull()
  })

  it('comes with something to answer it, and so does not following at all', () => {
    for (const phrases of [spanish, arabic]) {
      for (const { id, answers } of phrases.openers) { expect(answers.length, id).toBeGreaterThan(0); for (const { text, meaning } of answers) expect([text, meaning].every(Boolean), id).toBe(true) }
      expect(phrases.lost.map(phrase => phrase.id)).toEqual(['dont-understand', 'say-again', 'slowly'])
    }
  })
})

describe('asking for something', () => {
  it('puts its name into the request', () => {
    expect(asking(book, 'spanish', 'spanish-mexico', 'warm-loaf')).toMatchObject({ text: 'Quisiera un pan', romanized: null })
    expect(asking(book, 'spanish', 'spanish-spain', 'warm-loaf')).toMatchObject({ text: 'Quisiera una barra de pan', romanized: null })
    expect(asking(book, 'arabic', 'arabic-levantine', 'warm-loaf')).toMatchObject({ text: 'بِدِّي رَغِيف خُبْز', romanized: 'biddī raghīf khubz' })
  })

  it('has no sentence for something the shop does not know', () => {
    expect(asking(book, 'spanish', 'spanish-mexico', 'spaceship')).toBeNull()
  })
})

describe('a line with a word missing', () => {
  it('is read aloud without the mark, wherever it stands', () => {
    expect(aloud('Me llamo …')).toBe('Me llamo')
    expect(aloud('¿Dónde está …?')).toBe('¿Dónde está?')
    expect(aloud('Gracias')).toBe('Gracias')
  })

  it('leaves room to write on at its end', () => {
    expect(toWrite('Me llamo …')).toBe('Me llamo ')
    expect(toWrite('¿Dónde está …?')).toBe('¿Dónde está …?')
    expect([hasGap('Me llamo …'), hasGap('Gracias')]).toEqual([true, false])
  })
})
