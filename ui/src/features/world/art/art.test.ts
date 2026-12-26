import { describe, expect, it } from 'vitest'
import { layouts, planAt } from '../../../../tests/fixtures/town'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { TILE, groundAt, layTown } from '../../../domain/world/town'
import { layWild } from '../../../domain/world/wild'
import { drained } from '../../../domain/world/work'
import type { BuildingKind } from './buildings'
import { cloudFront } from './clouds'
import { glyph, type GlyphName } from './glyphs'
import { OPEN_SEA, WATER_FRAMES, paintingGround } from './ground'
import { dewdrop, itemIcon } from './icons'
import { minimap } from './minimap'
import { CLEAR, RAMPS, mix } from './palette'
import { WALK_FRAMES, person, skelly, type Facing } from './people'
import type { Sprite } from './pixels'
import { portrait } from './portraits'
import { GROUP_WIDTH, POSTCARD, closeUp, postcard } from './postcard'
import { dressingStage, plotBuilding } from './stage'

const { regions } = worldCatalog.regions
const { shop_items: items, templates } = worldCatalog.templates
const FACINGS: Facing[] = ['down', 'up', 'side']
const HOUSES: BuildingKind[] = ['shop', 'home', 'cafe', 'workshop', 'welcome']

const same = (a: Sprite, b: Sprite) => a.width === b.width && a.data.every((tone, index) => tone === b.data[index])
const inked = (art: Sprite) => art.data.reduce((sum, tone) => sum + Number(tone !== CLEAR), 0)
/** The part of a picture that has anything in it. */
function extent(art: Sprite) {
  const [columns, rows] = [new Set<number>(), new Set<number>()]
  art.data.forEach((tone, index) => { if (tone !== CLEAR) { columns.add(index % art.width); rows.add(Math.floor(index / art.width)) } })
  return { left: Math.min(...columns), right: Math.max(...columns), top: Math.min(...rows), bottom: Math.max(...rows) }
}

describe.each(regions.map(region => [region.id, region] as const))('the art of %s', (_, region) => {
  const template = templates.find(entry => entry.id === region.default_template)!

  it('stands every house on the ground, whole, and larger with every improvement', () => {
    for (const [order, archetypeId] of HOUSES.entries()) for (const snowy of [false, true]) {
      const sizes = [1, 2, 3].map(tier => {
        const { art, anchor, glow } = plotBuilding({ archetypeId }, tier, region.look, order, 7, snowy)!
        const { left, right, top, bottom } = extent(art)
        const what = `${archetypeId}, tier ${tier}`
        expect([left > 0, right < art.width - 1, top > 0, bottom < art.height - 1], `${what} touches the edge of its picture`).toEqual([true, true, true, true])
        expect(Math.abs(bottom - anchor.y), `${what} floats`).toBeLessThanOrEqual(6)
        expect(inked(glow), `${what} has no light in it`).toBeGreaterThan(0)
        return inked(art)
      })
      expect(sizes[1]).toBeGreaterThan(sizes[0])
      expect(sizes[2]).toBeGreaterThan(sizes[1])
    }
  })

  it('tells everybody who lives there apart, on foot and face to face', () => {
    const figures = region.residents.map(({ look }) => person(look, 'down', 0))
    const faces = region.residents.map(({ look }) => portrait(look, { mouth: 'closed', blink: false }, 5))
    for (const [index, { name }] of region.residents.entries()) for (let other = 0; other < index; other += 1) {
      expect(same(figures[index], figures[other]), `${name} and ${region.residents[other].name}`).toBe(false)
      expect(same(faces[index], faces[other]), `${name} and ${region.residents[other].name}`).toBe(false)
    }
  })

  it('draws everybody walking every way, blinking and speaking', () => {
    for (const { look, name } of region.residents) {
      for (const facing of FACINGS) {
        const strides = Array.from({ length: WALK_FRAMES }, (_, frame) => person(look, facing, frame))
        for (const stride of strides) expect(inked(stride), name).toBeGreaterThan(150)
        expect(same(strides[0], strides[1]), `${name} glides, facing ${facing}`).toBe(false)
      }
      const calm = portrait(look, { mouth: 'closed', blink: false }, 5)
      expect(same(calm, portrait(look, { mouth: 'open', blink: false }, 5)), `${name} never opens their mouth`).toBe(false)
      expect(same(calm, portrait(look, { mouth: 'closed', blink: true }, 5)), `${name} never blinks`).toBe(false)
    }
  })

  it('fills its postcards from edge to edge, summer and winter', () => {
    const people = region.residents.map(entry => entry.look)
    for (const snowy of [false, true]) {
      const card = postcard({ look: region.look, setting: template.setting, people: people.slice(0, 1), id: region.id, snowy })
      const group = postcard({ look: region.look, setting: template.setting, people, id: region.id, snowy, width: GROUP_WIDTH })
      expect([card.width, group.width]).toEqual([POSTCARD.width, GROUP_WIDTH])
      for (const picture of [card, group, closeUp(card, 76, 56)]) expect(picture.data.every(tone => tone >>> 24 === 255)).toBe(true)
    }
  })

  it('has a small map for every layout on offer', () => {
    for (const { setting, layout_slots: slots } of templates.filter(entry => entry.layout_slots.some(slot => slot.archetype_id === 'plaza'))) {
      expect(minimap(setting, slots, region.look, 11).data.every(tone => tone !== CLEAR)).toBe(true)
    }
  })
})

describe.each(layouts)('a village drawn as %s', (_, layout) => {
  const region = regions.find(entry => entry.default_template === layout.id)!
  const map = layTown(planAt(layout, 41, 3))

  it('paints the ground without a hole, and water that moves', () => {
    const { land, waves } = drained(paintingGround(map, region.look, 41, false))
    expect(land.data.every(tone => tone >>> 24 === 255)).toBe(true)
    expect(waves).toHaveLength(WATER_FRAMES)
    expect(same(waves[0], waves[1])).toBe(false)
  })

  it('has some of the open sea below a harbor, where the pier has ended', () => {
    const { land, waves } = drained(paintingGround(map, region.look, 41, false))
    const height = map.height * TILE
    expect(land.height).toBe(layout.setting === 'harbor' ? height + OPEN_SEA : height)
    expect(waves.every(wave => wave.height === land.height)).toBe(true)
    const blue = new Set([...RAMPS.water, mix(RAMPS.water[3], RAMPS.water[2], 0.55)])
    expect(land.data.subarray(height * land.width).every(tone => blue.has(tone))).toBe(true)
  })

  it('runs the paving right up to the planks it meets, with no bank or water between', () => {
    const shore = new Set([...RAMPS.water, ...RAMPS.sand])
    let seams = 0
    for (const seed of [14865, 22296, 52021]) {
      const town = layTown(planAt(layout, seed, 1))
      const { land } = drained(paintingGround(town, region.look, seed, false))
      for (let row = 0; row < town.height; row += 1) for (let column = 0; column < town.width; column += 1) {
        if (groundAt(town, column, row) !== 'path') continue
        for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          if (groundAt(town, column + dx, row + dy) !== 'dock') continue
          seams += 1
          for (let along = 0; along < TILE; along += 1) for (let away = 0; away < 3; away += 1) {
            const x = column * TILE + (dx === 0 ? along : dx > 0 ? TILE - 1 - away : away)
            const y = row * TILE + (dy === 0 ? along : dy > 0 ? TILE - 1 - away : away)
            expect(shore.has(land.data[y * land.width + x]), `seed ${seed}, tile ${column},${row}`).toBe(false)
          }
        }
      }
    }
    if (layout.setting === 'harbor') expect(seams).toBeGreaterThan(0)
  })

  it('has a picture for everything that stands in it, whatever the season', () => {
    for (const snowy of [false, true]) {
      const things = drained(dressingStage(map, region.look, 41, snowy))
      for (const { key, frames } of things) for (const frame of frames) expect(inked(frame), key).toBeGreaterThan(0)
      // Whatever is hidden, brushed past or shaken is found again by its key.
      expect(new Set(things.map(thing => thing.key)).size).toBe(things.length)
      expect(things.map(thing => thing.y)).toEqual(things.map(thing => thing.y).sort((a, b) => a - b))
      for (const { slotId } of map.plots) expect(things.some(thing => thing.sign && thing.slotId === slotId), `${slotId} cannot be pressed`).toBe(true)
    }
  })
})

describe('small things', () => {
  it('gives everything the shop sells its own picture', () => {
    const icons = items.map(item => itemIcon(item.id, item.category))
    for (const [index, item] of items.entries()) {
      expect(same(icons[index], itemIcon('something else', item.category)), `${item.id} is only a parcel`).toBe(false)
      for (let other = 0; other < index; other += 1) expect(same(icons[index], icons[other]), `${item.id} and ${items[other].id}`).toBe(false)
    }
  })

  it('draws every sign the interface uses, inside its own outline', () => {
    const names: GlyphName[] = ['drop', 'heart', 'unfilled', 'lock', 'onward', 'home', 'book', 'voice', 'cross', 'call', 'hammer', 'map', 'bag', 'sun', 'moon']
    for (const name of names) {
      const art = glyph(name)
      expect(inked(art), name).toBeGreaterThan(12)
      expect(glyph(name)).toBe(art)
    }
  })

  it('makes a drop glint as it turns', () => {
    const turn = Array.from({ length: 6 }, (_, frame) => dewdrop(frame))
    expect(new Set(turn.map(({ data }) => data.join())).size).toBe(2)
    expect(same(turn[0], dewdrop(6))).toBe(true)
  })

  it('walks the learner’s own figure every way', () => {
    for (const facing of FACINGS) expect(same(skelly(facing, 0), skelly(facing, 1))).toBe(false)
    expect(same(skelly('down', 0), skelly('up', 0))).toBe(false)
  })

  it('stacks clouds on top of each other without a seam', () => {
    for (const night of [false, true]) {
      const { width, height, data } = cloudFront(3, false, night)
      // The bank is solid at its root, along the whole of its height.
      for (let y = 0; y < height; y += 1) expect(data[y * width]).not.toBe(CLEAR)
      // Where one copy ends the next begins: the edge moves no further than elsewhere.
      const reach = (y: number) => { let x = 0; while (x < width && data[y * width + x] !== CLEAR) x += 1; return x }
      const strides = Array.from({ length: height - 1 }, (_, y) => Math.abs(reach(y + 1) - reach(y)))
      expect(Math.abs(reach(0) - reach(height - 1))).toBeLessThanOrEqual(Math.max(...strides))
    }
  })

  it('paints wilderness clearings without a paved village plaza', () => {
    const wild = layWild({
      seed: 17,
      kind: 'temperate',
      high: 0.1,
      sea: null,
      river: 0,
      west: true,
      slots: [
        { slotId: 'camp-a', archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } },
        { slotId: 'camp-b', archetypeId: 'camp', tier: 0, thorns: { gone: 0, all: 3 } },
      ],
    })
    expect(wild.map.ground).not.toContain('plaza')
    const { land } = drained(paintingGround(wild.map, wild.look, 17, false))
    expect(land.data.every(tone => tone >>> 24 === 255)).toBe(true)
    // Brick ring accents from the village square must not appear around the clearing center.
    const cx = (wild.middle.x + 0.5) * TILE
    const cy = (wild.middle.y + 0.5) * TILE
    const brickTones = new Set(RAMPS.brick)
    let brickPixels = 0
    for (let y = cy - 48; y <= cy + 48; y += 1) {
      for (let x = cx - 48; x <= cx + 48; x += 1) {
        if (brickTones.has(land.data[Math.floor(y) * land.width + Math.floor(x)])) brickPixels += 1
      }
    }
    expect(brickPixels).toBe(0)
  })
})
