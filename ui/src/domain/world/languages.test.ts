import { describe, expect, it } from 'vitest'
import { bundledLanguages } from '../../../tests/fixtures/languages'
import { LOCALES } from '../localization'
import { articleOn, codeOf, findLanguages, mapLanguages, nameIn, taughtBy } from './languages'
import { TONGUES } from './tongues'

describe('the languages of the map', async () => {
  const all = await mapLanguages()

  it('are all that are spoken anywhere on it', () => {
    expect([...new Set(TONGUES.map(({ code }) => code))].filter(code => !all.has(code))).toEqual([])
    expect(all.size).toBeGreaterThan(300)
  })

  it('include every language that the app teaches, by the same name both ways', () => {
    for (const { id } of bundledLanguages) {
      const code = codeOf(id)
      expect(code, id).not.toBeNull()
      expect(all.has(code!), id).toBe(true)
      expect(taughtBy(code!)).toBe(id)
    }
    expect(taughtBy('eu')).toBeNull()
    expect(codeOf('klingon')).toBeNull()
  })

  it('are related both ways, and to nobody who is not there', () => {
    for (const { code, kin } of all.values()) for (const other of kin) { expect(all.has(other), `${code} ${other}`).toBe(true); expect(other).not.toBe(code) }
  })

  it('are found by any of their names, whatever marks are left out', () => {
    const first = (wanted: string) => findLanguages(all.values(), wanted)[0]?.code
    expect(first('espanol')).toBe('es')
    expect(first('Deutsch')).toBe('de')
    expect(first('العربية')).toBe('ar')
    expect(first('Quechua')).toMatch(/^qu/)
    expect(findLanguages(all.values(), 'no such language')).toEqual([])
    expect(findLanguages(all.values(), '  ')).toHaveLength(all.size)
  })

  it('have a name and an article for everybody who reads about them', () => {
    for (const one of all.values()) for (const locale of Object.keys(LOCALES)) {
      expect(nameIn(one, locale), one.code).toBeTruthy()
      expect(new URL(articleOn(one, locale)).hostname, one.code).toMatch(/\.wikipedia\.org$/)
    }
  })
})
