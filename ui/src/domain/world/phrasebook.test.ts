import { describe, expect, it } from 'vitest'
import { worldCatalog } from '../../../tests/fixtures/world'
import { aloud, asking, hasGap, offering, phrasesFor, toWrite } from './phrasebook'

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
    // There is a way to leave, and one to hand over whatever can be bought.
    expect(phrases.leaving.map(({ id }) => id)).toEqual(book.suggestions.leaving)
    for (const item of goods) expect(offering(book, region.default_language, region.default_variety, item)?.text, item).not.toMatch(/…/)
    expect(Object.keys(phrases.goods).sort()).toEqual([...goods].sort())
    expect(phrases.notes.length).toBeGreaterThan(2)
  })

  it('are said the way that village says them', () => {
    const line = (language: string, variety: string, id: string) => phrasesFor(book, language, variety)!.groups.flatMap(group => group.phrases).find(phrase => phrase.id === id)!.text
    const { lines, varieties } = book.languages.arabic
    expect(line('arabic', 'arabic-levantine', 'what-is-this')).toBe(lines['what-is-this'].text)
    expect(line('arabic', 'arabic-modern-standard', 'what-is-this')).toBe(varieties['arabic-modern-standard'].lines['what-is-this'].text)
  })

  it('can be asked for one at a time', () => {
    const { phrase } = phrasesFor(book, 'spanish', 'spanish-mexico')!
    expect(phrase('dont-understand')).toMatchObject({ text: 'No entiendo' })
    expect(phrase('spaceship')).toBeUndefined()
  })

  it('are missing for a language nobody has written them in', () => {
    expect(phrasesFor(book, 'welsh', 'welsh-wales')).toBeNull()
    expect(asking(book, 'welsh', 'welsh-wales', goods[0])).toBeNull()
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

  it('has one for handing it over as well', () => {
    expect(offering(book, 'spanish', 'spanish-mexico', 'warm-loaf')).toMatchObject({ text: 'Un pan para ti', romanized: null })
    expect(offering(book, 'arabic', 'arabic-levantine', 'warm-loaf')).toMatchObject({ text: 'رَغِيف خُبْز إِلَك', romanized: 'raghīf khubz ilak' })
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

it('asks for a thing in the form that the language asks in, and hands it over in the usual one', () => {
  const said = (language: string, variety: string) => [asking, offering].map(say => say(worldCatalog.phrasebook, language, variety, 'brass-watering-can')!.text)
  expect(said('polish', 'polish-poland')).toEqual(['Poproszę konewkę', 'Konewka dla ciebie'])
  expect(said('german', 'german-germany')).toEqual(['Ich möchte eine Gießkanne', 'Eine Gießkanne für dich'])
  // Serbian has another word for it, in both forms.
  expect(said('bosnian-croatian-serbian', 'bosnian-croatian-serbian-serbia')).toEqual(['Može kantu za zalivanje', 'Kanta za zalivanje za tebe'])
  expect(said('lithuanian', 'lithuanian-lithuania')).toEqual(['Norėčiau žalvarinio laistytuvo', 'Žalvarinis laistytuvas tau'])
  expect(said('icelandic', 'icelandic-iceland')).toEqual(['Ég ætla að fá koparvökvunarkönnu', 'Koparvökvunarkanna handa þér'])
})
