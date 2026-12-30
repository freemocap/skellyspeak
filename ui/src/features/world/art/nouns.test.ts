import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { dish } from './dishes'
import { NOUNS, nounPicture } from './nouns'
import { CLEAR } from './palette'
import type { Sprite } from './pixels'

/** The ids between `things:` and what comes after it. */
const phrasebook = readFileSync(new URL('../../../../../content/world/phrasebook.yaml', import.meta.url), 'utf8')
const [, things] = /^things:\n([\s\S]*?)^\S/m.exec(phrasebook.replace(/^#.*\n/gm, '').replace(/\r/g, ''))!
const ids = [...things.matchAll(/^ {2}- id: (\S+)/gm)].map(([, id]) => id)
const shape = ({ width, height, data }: Sprite) => `${width} ${height} ${[...data].join(' ')}`

it('has a picture for each thing that the phrasebook has a name for', () => {
  expect(ids).toContain('window')
  expect(ids.filter(id => nounPicture(id) === null)).toEqual([])
  expect([...NOUNS].sort()).toEqual([...ids].sort())
  expect(nounPicture('nothing of the kind')).toBeNull()
  expect(nounPicture('constructor')).toBeNull()
})

it('has each of them small enough for a sign, and no two alike', () => {
  const all = ids.map(id => nounPicture(id)!)
  for (const { width, height, data } of all) {
    expect(Math.max(width, height)).toBeLessThanOrEqual(28); expect(Math.min(width, height)).toBeGreaterThanOrEqual(15)
    expect(data.some(tone => tone !== CLEAR)).toBe(true)
  }
  // A cup by itself is not the coffee that the café has.
  expect(new Set([...all, dish('coffee')!, dish('water')!].map(shape)).size).toBe(all.length + 2)
})
