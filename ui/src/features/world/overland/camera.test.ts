import { describe, expect, it } from 'vitest'
import { baseScale, geoAt, isFlat, measureViewport, nextZoomStop, pinPoint, projectPoint, snapZoom, zoomMeter, zoomStops } from './camera'
import { pageNear } from './page'

describe('overland camera', () => {
  const vp = measureViewport(1280, 720, 1)

  it('produces ascending zoom stops ending in whole-number tile multiples', () => {
    const stops = zoomStops(vp)
    expect(stops.length).toBeGreaterThan(4)
    for (let i = 1; i < stops.length; i += 1) expect(stops[i]).toBeGreaterThan(stops[i - 1])
    expect(stops[0]).toBeCloseTo(vp.fit, 6)
    expect(stops[stops.length - 1]).toBe(16 * vp.kmax)
    expect(nextZoomStop(vp, stops[0], 1)).toBe(stops[1])
    expect(nextZoomStop(vp, stops[1], -1)).toBe(stops[0])
    expect(zoomMeter(vp, stops[0])).toBeCloseTo(0, 6)
    expect(zoomMeter(vp, stops[stops.length - 1])).toBeCloseTo(1, 6)
  })

  it('projects and unprojects points consistently on both globe and flat overland views', () => {
    const copan = { lat: 14.84, lon: -89.14 }

    // On globe
    const globeCam = { lat: 14, lon: -89, s: vp.fit * 1.5 }
    expect(isFlat(vp, globeCam.s, true)).toBe(false)
    const gp = projectPoint(vp, globeCam, null, copan)
    expect(gp.front).toBeGreaterThan(0.9)
    const backGlobe = geoAt(vp, globeCam, null, gp.x, gp.y)!
    expect(backGlobe.lat).toBeCloseTo(copan.lat, 3)
    expect(backGlobe.lon).toBeCloseTo(copan.lon, 3)

    // On flat overland page
    const flatCam = { lat: 14.5, lon: -89, s: baseScale(vp) * 2 }
    const sheetAt = pageNear(flatCam.lat, flatCam.lon)
    expect(isFlat(vp, flatCam.s, true)).toBe(true)
    const fp = projectPoint(vp, flatCam, sheetAt, copan)
    const backFlat = geoAt(vp, flatCam, sheetAt, fp.x, fp.y)!
    expect(backFlat.lat).toBeCloseTo(copan.lat, 3)
    expect(backFlat.lon).toBeCloseTo(copan.lon, 3)
  })

  it('pins a geographic point under a screen cursor across the date line', () => {
    const cam = { lat: -18, lon: 179, s: baseScale(vp) * 2 }
    const sheetAt = pageNear(cam.lat, cam.lon)
    const target = { lat: -17.5, lon: -179.5 }
    pinPoint(vp, cam, sheetAt, target, vp.width * 0.7, vp.height * 0.4)
    const under = geoAt(vp, cam, sheetAt, vp.width * 0.7, vp.height * 0.4)!
    expect(under.lat).toBeCloseTo(target.lat, 2)
    expect(under.lon).toBeCloseTo(target.lon, 2)
  })

  it('snaps overland scales to whole-number zoom stops', () => {
    const base = baseScale(vp)
    expect(snapZoom(vp, base * 1.05)).toBe(base)
    expect(snapZoom(vp, vp.fit * 1.2)).toBeNull()
  })
})
