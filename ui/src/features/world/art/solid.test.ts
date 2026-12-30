import { describe, expect, it } from 'vitest'
import { createActor, type Gesture } from '../beginning/acting'
import { createGardener, type Doing } from '../garden/gardener'
import { createBoxer, type Punch } from '../gym/boxer'
import { BAG, RING_STUFFS, bagSkin, layBag } from './boxing'
import { CLEAR, type Color } from './palette'
import { SHINING, STUFFS, drawBody, type View } from './skeleton'
import { Relief, unit, type Frame, type Skin, type Spot, type Stuff } from './solid'
import { GARDEN_STUFFS } from './tools'

/** `skin` and `ink` go over tens of thousands of pixels for every picture of Skelly, and are written so that they are quick. This is the
 * same without any of that, as it can be read. Both have to come to the same pixels. */
const [SUN, SHINE] = [unit([-0.42, -0.66, 0.62]), unit([0.94, 0.12, 0.2])]
const BAYER = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], v => (v + 0.5) / 16 - 0.5)
class Plain extends Relief {
  override skin(
    { spots, facing, corners }: Skin, { at, right, ahead, up }: Frame, size: number, part: number,
    paint: (a: number, b: number, c: number) => number
  ): void {
    const { width, height, near } = this, seen = new Float32Array(spots.length / 3 * 5)
    for (let n = 0; n < spots.length / 3; n += 1) {
      const on = (from: Float32Array, axis: number) => from[n * 3] * right[axis] + from[n * 3 + 1] * ahead[axis] + from[n * 3 + 2] * up[axis]
      const [nx, ny, nz] = [on(facing, 0), on(facing, 1), on(facing, 2)]
      for (const axis of [0, 1, 2]) seen[n * 5 + axis] = at[axis] + size * on(spots, axis)
      seen[n * 5 + 3] = nx * SUN[0] + ny * SUN[1] + nz * SUN[2]; seen[n * 5 + 4] = nx * SHINE[0] + ny * SHINE[1] + nz * SHINE[2]
    }
    for (let corner = 0; corner < corners.length; corner += 3) {
      const three = [...corners.subarray(corner, corner + 3)]
      const [[ax, ay], [bx, by], [cx, cy]] = three.map(n => [seen[n * 5], seen[n * 5 + 1]])
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
      if (area > -1e-6 && area < 1e-6) continue
      const [left, right] = [Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), Math.min(width - 1, Math.floor(Math.max(ax, bx, cx) - 0.5))]
      const [top, low] = [Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), Math.min(height - 1, Math.floor(Math.max(ay, by, cy) - 0.5))]
      for (let y = top; y <= low; y += 1) for (let x = left; x <= right; x += 1) {
        const [px, py] = [x + 0.5, y + 0.5], v = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / area
        const w = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / area, u = 1 - v - w, n = y * width + x
        const mixed = (from: Float32Array, many: number, nth: number) => u * from[three[0] * many + nth]
          + v * from[three[1] * many + nth] + w * from[three[2] * many + nth]
        if (u < -1e-4 || v < -1e-4 || w < -1e-4 || mixed(seen, 5, 2) <= near[n]) continue
        const stuff = paint(mixed(spots, 3, 0), mixed(spots, 3, 1), mixed(spots, 3, 2))
        if (!stuff) continue
        near[n] = mixed(seen, 5, 2); this.stuff[n] = stuff; this.part[n] = part; this.sun[n] = Math.max(0, mixed(seen, 5, 3))
        this.shine[n] = Math.max(0, mixed(seen, 5, 4))
      }
    }
  }
  override ink(
    data: Uint32Array, stuffs: readonly (Stuff | null)[], shining: Color,
    { bold = 0, fade = Infinity, fades = 1, trunk = 255 }: { bold?: number; fade?: number; fades?: number; trunk?: number } = {}
  ): void {
    const { width, height, near, part, stuff } = this
    data.fill(CLEAR)
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const n = y * width + x, dots = BAYER[(y & 3) * 4 + (x & 3)], lost = y > fade && (y - fade) / fades + dots * 0.9 > 0.5
      if (lost && stuff[n] && part[n] <= trunk) continue
      let [line, most] = [0, stuff[n] ? near[n] + 1.4 : -1e9]
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const far of [1, 2]) {
        const [a, b] = [x + dx * far, y + dy * far], m = b * width + a
        if (a < 0 || b < 0 || a >= width || b >= height) break
        if (stuff[m] && part[m] !== part[n] && near[m] > most && (far === 1 || part[m] < bold) && !(lost && part[m] <= trunk)) {
          most = near[m]; line = stuff[m]
        }
      }
      const here = stuffs[stuff[n]]
      if (line) { data[n] = stuffs[line]!.line; continue }
      if (!here) continue
      const light = 0.16 + this.sun[n] * 0.9, step = Math.floor(light * here.tones.length + dots * 0.55)
      data[n] = here.flat ? here.tones[0] : this.shine[n] + dots * 0.1 > 0.9 && light < 0.6 ? shining
        : here.tones[Math.max(0, Math.min(here.tones.length - 1, step))]
    }
  }
}

type Lay = (to: Relief, view: View) => number
/** Draws the same twice, at a few sizes, and also half out of the picture and lost in the dark below. */
function both(lay: Lay, stuffs: readonly (Stuff | null)[], nth: number): void {
  const [width, height, scale] = [[96, 110, 60], [70, 64, 96], [130, 90, 74]][nth % 3]
  const view = { x: width * (0.2 + nth % 4 * 0.2), y: height * (0.4 + nth % 5 * 0.1), scale }
  const [quick, plain] = [Relief, Plain].map(Kind => {
    const relief = new Kind(width, height), data = new Uint32Array(width * height), trunk = lay(relief, view)
    relief.ink(data, stuffs, SHINING, { bold: 3, trunk, ...(nth % 2 ? { fade: height * 0.6, fades: height * 0.3 } : {}) })
    return { data, relief }
  })
  expect(quick.data.some(tone => tone !== CLEAR)).toBe(true)
  expect(quick.data).toEqual(plain.data)
  for (const field of ['near', 'sun', 'shine', 'stuff', 'part'] as const) expect(quick.relief[field]).toEqual(plain.relief[field])
}

describe('a relief that is quick', () => {
  it('has every pixel of one that is not, for the Skelly of the opening', () => {
    const actor = createActor();
    const gestures: Gesture[] = ['hello', 'shock', 'bones', 'bye']
    gestures.forEach((gesture, nth) => {
      actor.perform(gesture)
      for (let step = 0; step < 14; step += 1) actor.step(1 / 30)
      both((to, view) => drawBody(to, actor.body, view, actor.face), STUFFS, nth)
    })
  })

  it('has them for the boxer and his bag', () => {
    const boxer = createBoxer({
      still: false, near: false, loud: () => 0.4, lands: () => {},
      surface: ({ up, around }) => {
        const side = around * Math.PI / 180, into: Spot = [Math.cos(side), 0, -Math.sin(side)]
        return { at: [0.86 - into[0] * BAG.thick, up, -into[2] * BAG.thick], into }
      },
    });
    ([1, 4, 6] as Punch[]).forEach((which, nth) => {
      void boxer.throw(which, 1)
      for (let step = 0; step < 9 + nth * 4; step += 1) boxer.step(1 / 60)
      both(
        (to, view) => {
          layBag(
            to, view, { at: [0.86, 0.085, 0], right: [0, 0, 1], ahead: [-1, 0, 0], up: [0, 1, 0] },
            bagSkin([{ turn: 1, up: 0.1, deep: 0.04 }]), [0.86, 0.9, 0], 220
          )
          return boxer.lay(to, view)
        },
        RING_STUFFS, nth
      )
    })
  })

  it('has them for the gardener with all that he holds', () => {
    const gardener = createGardener({ still: false, near: () => false, loud: () => 0.5 });
    const poses: ['slingshot' | 'megaphone' | 'can', Doing][] = [['slingshot', 'ready'], ['megaphone', 'ready'], ['can', 'eases'], ['slingshot', 'cheers']]
    poses.forEach(([tool, doing], nth) => {
      gardener.hold(tool); gardener.does(doing); gardener.aim([1.6, 0.5, 0], true)
      for (let step = 0; step < 20; step += 1) gardener.step(1 / 60)
      both(gardener.lay, GARDEN_STUFFS, nth)
    })
  })
})
