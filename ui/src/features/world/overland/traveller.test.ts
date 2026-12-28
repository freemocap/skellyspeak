// @vitest-environment jsdom
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { At } from '../../../domain/world/land'
import { mirrorOf } from '../art/canvas'
import { getMarks } from './marks'
import { Traveller } from './traveller'

const here: At = { lat: 10, lon: 20 }
const PICTURE = 1 / 60
beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null) })
afterEach(() => { vi.restoreAllMocks() })

/** Every picture that is put onto a paper, how wide it is there, and how many dots there are besides. */
function drawn(who: Traveller, look: { face: 'side' | 'down' | 'up'; left: boolean } = { face: 'side', left: false }, k = 2) {
  const pictures: { art: HTMLCanvasElement; wide: number }[] = []
  let dots = 0
  const paper = {
    globalAlpha: 0.5, fillStyle: '',
    drawImage: (art: HTMLCanvasElement, ...at: number[]) => { pictures.push({ art, wide: at[at.length > 4 ? 6 : 2] }) },
    fillRect: () => { dots += 1 },
  }
  who.draw(paper as unknown as CanvasRenderingContext2D, here, ({ lon }) => ({ x: 100 + (lon - here.lon) * 100, y: 100, front: 1 }), k, look)
  expect(paper.globalAlpha).toBe(0.5)
  return { pictures: pictures.map(({ art }) => art), wide: pictures.map(({ wide }) => wide), dots }
}
const go = (who: Traveller, seconds: number, how: Partial<Parameters<Traveller['tick']>[2]>, on = 0) => {
  for (let nth = 0; nth < Math.round(seconds / PICTURE); nth += 1) who.tick(PICTURE, { lat: here.lat, lon: here.lon - on * (seconds - nth * PICTURE) }, { afloat: false, haste: 0, still: false, ...how })
}

describe('Skelly on his way', () => {
  it('stands on land with his shadow, and takes one step after the other as he goes', () => {
    const who = new Traveller(false), { skelly } = getMarks(), steps = new Set<HTMLCanvasElement>()
    expect(drawn(who).pictures).toContain(skelly.side[0])
    expect(drawn(who).pictures).toHaveLength(2)
    for (let nth = 0; nth < 30; nth += 1) { go(who, PICTURE, { haste: 1 }); steps.add(drawn(who).pictures[1]) }
    expect(steps).toEqual(new Set(skelly.side))
    go(who, 1, { haste: 0 })
    expect(drawn(who).pictures).toContain(skelly.side[0])
    expect(who.moving).toBe(false)
  })

  it('looks the other way on his way to the left', () => {
    const { skelly } = getMarks(), pictures = drawn(new Traveller(false), { face: 'side', left: true }).pictures
    expect(pictures).toContain(mirrorOf(skelly.side[0]))
    expect(drawn(new Traveller(false), { face: 'up', left: true }).pictures).toContain(skelly.up[0])
  })

  it('hops into his boat, which comes little by little, and rows', () => {
    const who = new Traveller(false), { skelly, boat } = getMarks(), sizes: number[] = []
    let before = who.aboard
    for (let nth = 0; nth < 60 && who.aboard < 1; nth += 1) {
      go(who, PICTURE, { afloat: true, haste: 0.6 })
      expect(who.aboard - before).toBeLessThan(0.07)
      before = who.aboard
      const { pictures, wide } = drawn(who)
      if (who.aboard < 1) expect(pictures).toContain(skelly.side[1])
      if (pictures.includes(boat.side.empty)) sizes.push(wide[pictures.indexOf(boat.side.empty)])
    }
    expect(who.aboard).toBe(1)
    expect(new Set(sizes).size).toBe(3)
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b))
    const strokes = new Set<HTMLCanvasElement>()
    for (let nth = 0; nth < 60; nth += 1) { go(who, PICTURE, { afloat: true, haste: 1 }); strokes.add(drawn(who).pictures[0]) }
    expect(strokes).toEqual(new Set(boat.side.rowed))
    expect(drawn(who).pictures).toHaveLength(1)
  })

  it('leaves foam behind on the water, which is gone soon after he has stopped', () => {
    const who = new Traveller(true)
    expect(drawn(who).dots).toBe(0)
    go(who, 0.8, { afloat: true, haste: 1 }, 1)
    expect(drawn(who).dots).toBeGreaterThan(8)
    expect(who.moving).toBe(true)
    go(who, 1.2, { afloat: true })
    expect(drawn(who).dots).toBe(0)
    expect(who.moving).toBe(false)
  })

  it('is simply where he is for whoever wants no motion', () => {
    const who = new Traveller(false), { boat } = getMarks()
    go(who, PICTURE, { afloat: true, haste: 1, still: true })
    expect(who.aboard).toBe(1)
    expect(who.moving).toBe(false)
    expect(drawn(who)).toMatchObject({ pictures: [boat.side.rowed[3]], dots: 0 })
  })
})
