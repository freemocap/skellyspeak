// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import type { PersonLook } from '../../generated/contracts'
import { portrait } from './art/portraits'
import { framed } from './Portrait'
import { crispScale } from './PixelArt'

const LOOK: PersonLook = { skin: 'tan', hair: 'black', cut: 'bun', headwear: 'none', top: 'rose', bottom: 'indigo', skirt: false, apron: null, beard: false, glasses: false }
afterEach(() => vi.unstubAllGlobals())

it('fills a small frame with the middle of the face on every screen, at whole screen pixels', () => {
  const whole = portrait(LOOK, { mouth: 'closed', blink: false }, 7, false)
  // The middle of the face lies between the four pixels around it.
  const middle = [[31, 27], [32, 27], [31, 28], [32, 28]].map(([x, y]) => whole.data[y! * whole.width + x!])
  for (const ratio of [1, 1.25, 1.5, 2, 2.625, 3, 3.5]) {
    vi.stubGlobal('devicePixelRatio', ratio)
    for (const [frame, scale] of [[36, 1], [24, 0.72]] as const) {
      const face = framed(whole, frame, scale), dot = crispScale(scale)
      expect(Number.isInteger(Math.round(dot * ratio * 1e6) / 1e6)).toBe(true)
      expect(face.width).toBe(face.height)
      expect(face.width * dot).toBeGreaterThanOrEqual(frame - 1e-6)
      expect(face.width * dot - frame).toBeLessThan(dot)
      const from = [32 - Math.round(32 - face.width / 2), 28 - Math.round(28 - face.height / 2)]
      expect([[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([x, y]) => face.data[(from[1]! + y!) * face.width + from[0]! + x!])).toEqual(middle)
    }
  }
})
