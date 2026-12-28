import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { CLEAR } from './palette'
import { INDEXICAL_PROP_KINDS, sightThingFor, THINGS, thingSprite } from './things'

describe('world props art (things.ts)', () => {
  it('renders every registered prop with non-empty pixels', () => {
    expect(THINGS.length).toBeGreaterThanOrEqual(72)
    for (const kind of THINGS) {
      const rendered = thingSprite(kind, 7)
      expect(rendered, kind).not.toBeNull()
      expect(rendered!.frames.length).toBeGreaterThanOrEqual(1)
      const frame = rendered!.frames[0]
      expect(frame.width).toBeGreaterThan(0)
      expect(frame.height).toBeGreaterThan(0)
      const solid = frame.data.some(px => px !== CLEAR)
      expect(solid, `${kind} should draw pixels`).toBe(true)
    }
  })

  it('renders all 12 indexical prop sprites on the integer pixel grid with valid anchors', () => {
    expect(INDEXICAL_PROP_KINDS).toHaveLength(12)
    for (const kind of INDEXICAL_PROP_KINDS) {
      expect(THINGS).toContain(kind)
      const rendered = thingSprite(kind, 1)
      expect(rendered, kind).not.toBeNull()
      const frame = rendered!.frames[0]
      expect(Number.isInteger(frame.width)).toBe(true)
      expect(Number.isInteger(frame.height)).toBe(true)
      expect(rendered!.ax).toBeGreaterThan(0)
      expect(rendered!.ax).toBeLessThan(frame.width)
      expect(rendered!.ay).toBeGreaterThan(0)
      expect(rendered!.ay).toBeLessThanOrEqual(frame.height)
      expect(rendered!.wide === 1 || rendered!.wide === 2).toBe(true)
      expect(frame.data.filter(px => px !== CLEAR).length, `${kind} pixel count`).toBeGreaterThan(24)
    }
  })

  it('has a picture of what everybody out in the open talks about', () => {
    const read = (file: string) => parse(readFileSync(new URL(`../../../../../content/world/${file}.yaml`, import.meta.url), 'utf8')) as Record<'travelers' | 'sights', { id: string; prop: string }[]>
    for (const { id, prop } of [...read('wild').travelers, ...read('local-stories').sights]) expect(THINGS, id).toContain(prop)
  })

  it('maps sight icons and place descriptions to valid prop keys', () => {
    for (const icon of ['spring', 'cave', 'lighthouse', 'bus', 'pools', 'volcano', 'canoe', 'radio', 'turtle', 'temple', 'flag']) {
      const key = sightThingFor(icon)
      expect(thingSprite(key, 3), icon).not.toBeNull()
    }
    expect(sightThingFor(null, 'blue indigo dye vats')).toBe('vat')
    expect(sightThingFor(null, 'woven looms and textiles')).toBe('loom')
    // Village fallbacks never duplicate the town square's own well.
    for (let seed = 0; seed < 50; seed += 1) {
      expect(sightThingFor(null, 'quiet hills', seed)).not.toBe('well')
    }
  })
})
