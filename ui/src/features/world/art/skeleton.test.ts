import { describe, expect, it } from 'vitest'
import { bodyOf, createActor, palmOf, stanceOf, type Gesture } from '../beginning/acting'
import { CLEAR, channels } from './palette'
import { SHINING, STUFFS, drawBody, seen, starOf, type Face, type View } from './skeleton'
import { Relief, dot, long, minus, type Spot } from './solid'

const view: View = { x: 100, y: 140, scale: 260 }
const [W, H] = [300, 230]
const world: Spot = [0.75, 0.1, 0]
const calm: Face = { open: 0.6, lid: 0, glad: 0, stars: [1, 1, 1] }
const picture = (gesture: Gesture, face: Face = calm) => {
  const [relief, data] = [new Relief(W, H), new Uint32Array(W * H)]
  const body = bodyOf(stanceOf(gesture, 1, world, 0.2), [])
  const trunk = drawBody(relief, body, view, face)
  relief.ink(data, STUFFS, SHINING, { bold: 3, trunk, fade: view.y + 52, fades: 26 })
  return { body, data, at: (x: number, y: number) => data[Math.round(y) * W + Math.round(x)] }
}
const light = (tone: number) => { const [r, g, b] = channels(tone); return r + g + b }
const count = (data: Uint32Array, is: (tone: number) => boolean) => data.reduce((sum, tone) => sum + Number(is(tone)), 0)

describe('the great Skelly', () => {
  it('has a big round head, with a red star over the eye that is nearer', () => {
    const { body, at, data } = picture('go')
    const [x, y] = starOf(body, view)
    const [r, g] = channels(at(x, y))
    expect(r).toBeGreaterThan(g * 1.5)
    // Above it there is nothing but bright bone.
    const [headX, headY] = seen(view, body.head.at)
    expect(light(at(headX - 6, headY - 14))).toBeGreaterThan(560)
    // The other eye is dark, and farther from the viewer.
    const dark = STUFFS[2]!.tones[0]
    expect(count(data, tone => tone === dark)).toBeGreaterThan(400)
  })

  it('is mostly bright: he is a friend', () => {
    const { data } = picture('hello')
    const bone = [...data].filter(tone => { const [r, g, b] = channels(tone); return light(tone) > 150 && b > r && g > r })
    expect(bone.filter(tone => light(tone) > 480).length / bone.length).toBeGreaterThan(0.65)
  })

  it('opens and closes his mouth, blinks, and is glad with his eyes', () => {
    const dark = (face: Partial<Face>) => count(picture('go', { ...calm, ...face }).data, tone => tone === STUFFS[2]!.tones[0])
    expect(dark({ open: 1.4 })).toBeGreaterThan(dark({ open: 0 }))
    expect(dark({ lid: 1 })).toBeLessThan(dark({ lid: 0 }))
    expect(dark({ glad: 1 })).toBeLessThan(dark({ glad: 0 }))
  })

  it('is lost in the dark below his ribs, but not where he reaches down', () => {
    const deep: Spot = [0.3, -0.52, 0]
    const [relief, data] = [new Relief(W, 330), new Uint32Array(W * 330)]
    const trunk = drawBody(relief, bodyOf(stanceOf('show', 1, deep, 0.2), []), view, calm)
    relief.ink(data, STUFFS, SHINING, { bold: 3, trunk, fade: view.y + 52, fades: 26 })
    const row = (y: number, from: number, to: number) => count(data.subarray(y * W + from, y * W + to), tone => tone !== CLEAR)
    expect(row(view.y + 40, 60, 110)).toBeGreaterThan(4)
    expect(row(view.y + 84, 60, 110)).toBe(0)
    expect(row(view.y + 84, 110, 220)).toBeGreaterThan(2)
  })
})

describe('how he moves', () => {
  const gestures: Gesture[] = ['hello', 'show', 'shock', 'bones', 'go', 'ask', 'bye']

  it('never looks straight at the viewer, whatever he does and wherever the world is', () => {
    for (const place of [world, [0.3, -0.52, 0] as Spot]) {
      const actor = createActor()
      actor.see(place, 0.2)
      actor.speak(true)
      for (const gesture of gestures) {
        actor.perform(gesture)
        // His nose points at the viewer when all of what is ahead of him comes toward them.
        for (let n = 0; n < 240; n += 1) { actor.step(1 / 60); expect(dot(actor.body.head.ahead, [0, 0, 1])).toBeLessThan(0.93) }
      }
    }
  })

  it('has bones that keep their length', () => {
    const actor = createActor()
    actor.see(world, 0.2)
    for (const gesture of gestures) {
      actor.perform(gesture)
      for (let n = 0; n < 90; n += 1) {
        actor.step(1 / 60)
        for (const { shoulder, elbow, wrist, fingers } of [actor.body.right, actor.body.left]) {
          expect(long(minus(elbow, shoulder))).toBeCloseTo(0.27, 3)
          expect(long(minus(wrist, elbow))).toBeCloseTo(0.245, 3)
          expect(long(minus(fingers[1][1], fingers[1][0]))).toBeCloseTo(0.042 * 1.34, 3)
        }
      }
    }
  })

  it('moves smoothly: no part of him jumps from one picture to the next', () => {
    const actor = createActor()
    actor.see(world, 0.2)
    actor.speak(true)
    let last = actor.body
    let fastest = 0
    for (const gesture of gestures) {
      actor.perform(gesture)
      for (let n = 0; n < 130; n += 1) {
        actor.step(1 / 60)
        for (const pick of [(b: typeof last) => b.left.wrist, (b: typeof last) => b.right.wrist, (b: typeof last) => b.head.at]) fastest = Math.max(fastest, long(minus(pick(actor.body), pick(last))))
        last = actor.body
      }
    }
    // Two and a half meters a second is a quick hand.
    expect(fastest).toBeLessThan(2.5 / 60)
    expect(fastest).toBeGreaterThan(0.4 / 60)
  })

  it('carries the little one on an open hand, until he lets him go', () => {
    for (const gesture of gestures.slice(0, -1)) {
      const body = bodyOf(stanceOf(gesture, 1, world, 0.2), [])
      const [x, y] = palmOf(body)
      expect([x > 0.12, x < 0.36, y > -0.16, y < 0.05]).toEqual([true, true, true, true])
    }
  })

  it('stands still for whoever wants no movement', () => {
    const actor = createActor()
    actor.see(world, 0.2)
    actor.perform('show')
    actor.freeze()
    const first = JSON.stringify([actor.body, actor.face])
    actor.freeze()
    expect(JSON.stringify([actor.body, actor.face])).toBe(first)
  })
})
