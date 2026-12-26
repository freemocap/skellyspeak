import { describe, expect, it } from 'vitest'
import { baseScale, measureViewport } from './camera'
import { planFlight, slerp, stepFlight } from './flight'

describe('overland flight', () => {
  const vp = measureViewport(1280, 720, 1)

  it('interpolates along great circles across the date line', () => {
    const mid = slerp({ lat: 0, lon: 170 }, { lat: 0, lon: -170 }, 0.5)
    expect(mid.lat).toBeCloseTo(0, 4)
    expect(Math.abs(mid.lon)).toBeCloseTo(180, 2)
  })

  it('rises up during a long flight, holds for an unpainted page, then arrives cleanly', () => {
    const base = baseScale(vp)
    const eye = { lat: 14.84, lon: -89.14, s: base * 2 }
    const to = { lat: 35.17, lon: -5.27 }
    const flight = planFlight(vp, eye, to, base * 2, true)
    expect(flight.dip).toBeGreaterThan(0.5)

    // Advance without target page: must pause at 0.72 and not complete.
    let lowestScale = eye.s
    for (let i = 0; i < 120; i += 1) {
      const res = stepFlight(flight, 0.05, vp, eye, false)
      lowestScale = Math.min(lowestScale, eye.s)
      expect(res.done).toBe(false)
    }
    expect(lowestScale).toBeLessThan(base)

    // Once target page is ready, finishes at exact destination and scale.
    let done = false
    for (let i = 0; i < 60 && !done; i += 1) {
      done = stepFlight(flight, 0.05, vp, eye, true).done
    }
    expect(done).toBe(true)
    expect(eye.lat).toBeCloseTo(to.lat, 2)
    expect(eye.lon).toBeCloseTo(to.lon, 2)
    expect(eye.s).toBeCloseTo(base * 2, 4)
  })
})
