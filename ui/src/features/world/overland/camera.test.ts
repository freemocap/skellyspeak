import { describe, expect, it } from 'vitest'
import { eyeQuat, quatFromAt, rollOfQuat } from '../../../domain/world/quat'
import { NOTHING, baseScale, closest, dragGlobe, farthest, geoAt, isFlat, isWhole, measureViewport, nearness, nextZoomStop, outOfPicture, pinPoint, projectPoint, restingZoom, scaleForRefit, turnAlong, zoomMeter, zoomStops, type Camera } from './camera'
import { LT, pageNear } from './page'

describe('overland camera', () => {
  const vp = measureViewport(1280, 720, 1)

  it('produces ascending zoom stops, the last of them where the leaves are drawn as they are painted', () => {
    const stops = zoomStops(vp)
    expect(stops.length).toBeGreaterThan(4)
    for (let i = 1; i < stops.length; i += 1) expect(stops[i]).toBeGreaterThan(stops[i - 1])
    // Two of them are farther away than the whole globe.
    expect(stops[0]).toBeCloseTo(farthest(vp), 6)
    expect(stops[2]).toBeCloseTo(vp.fit, 6)
    expect(farthest(vp)).toBeLessThan(vp.fit * 0.3)
    expect(closest(vp) / farthest(vp)).toBeGreaterThan(200)
    expect(stops[stops.length - 1]).toBe(closest(vp))
    expect(closest(vp) % LT).toBe(0)
    expect(nextZoomStop(vp, stops[0], 1)).toBe(stops[1])
    expect(nextZoomStop(vp, stops[1], -1)).toBe(stops[0])
    expect(zoomMeter(vp, stops[0])).toBeCloseTo(0, 6)
    expect(zoomMeter(vp, stops[stops.length - 1])).toBeCloseTo(1, 6)
  })

  it('tells the whole globe from what is farther away and from what is closer', () => {
    expect(isWhole(vp, vp.fit)).toBe(true)
    for (const stop of zoomStops(vp)) expect(isWhole(vp, stop)).toBe(Math.abs(stop - vp.fit) < 1e-9)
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

  it('turns along with somebody who would leave the picture, and not before', () => {
    // From here the picture is about 45 degrees wide.
    const cam = { lat: 10, lon: 0, s: vp.fit * 4 }, who = { lat: 10, lon: 5 }, moved: number[] = []
    for (let nth = 0; nth < 240; nth += 1) {
      const before = cam.lon
      who.lon += 0.25
      turnAlong(vp, cam, who, NOTHING, 1 / 60)
      moved.push(cam.lon - before)
      const { x } = projectPoint(vp, cam, null, who)
      expect(x).toBeLessThan(vp.width + 10)
    }
    // It stands still at first, sets off softly, and then keeps up with them.
    const first = moved.findIndex(by => by !== 0)
    expect(first).toBeGreaterThan(30)
    expect(moved[first]).toBeLessThan(0.06)
    expect(moved[239]).toBeCloseTo(0.25, 1)
    // Once they stand still, so does the globe, with all of them in the picture.
    let turns = 0
    while (turnAlong(vp, cam, who, NOTHING, 1 / 60)) turns += 1
    expect(turns).toBeLessThan(90)
    expect(projectPoint(vp, cam, null, who).x).toBeLessThan(vp.width - 30)
    expect(outOfPicture(vp, cam, who, NOTHING)).toBeLessThan(1)
    // A panel is no part of the picture.
    expect(outOfPicture(vp, cam, who, { ...NOTHING, right: 200 })).toBeCloseTo(200, -1)
    expect(turnAlong(vp, cam, who, { ...NOTHING, right: 200 }, 1 / 60)).toBe(true)
  })

  it('turns with somebody who would go behind the globe, and leaves whoever is there already', () => {
    const cam = { lat: 0, lon: 0, s: vp.fit }, who = { lat: 0, lon: 60 }
    for (let nth = 0; nth < 200; nth += 1) { who.lon += 0.5; turnAlong(vp, cam, who, NOTHING, 1 / 60); expect(projectPoint(vp, cam, null, who).front).toBeGreaterThan(0) }
    expect(cam.lon).toBeGreaterThan(60)
    const far = { lat: 0, lon: 0, s: vp.fit }
    expect(outOfPicture(vp, far, { lat: 0, lon: 150 }, NOTHING)).toBe(Infinity)
    expect(turnAlong(vp, far, { lat: 0, lon: 150 }, NOTHING, 1 / 60)).toBe(false)
    expect(far).toEqual({ lat: 0, lon: 0, s: vp.fit })
  })

  it('says how near one is, from all of the globe down to the map', () => {
    expect([farthest(vp), vp.fit, baseScale(vp), closest(vp)].map(s => nearness(vp, s))).toEqual([0, 0, 1, 1])
    expect(nearness(vp, Math.sqrt(vp.fit * baseScale(vp)))).toBeCloseTo(0.5, 6)
  })

  it('comes to rest on the globe or on the map, never on both, and moves nothing else by itself', () => {
    const base = baseScale(vp)
    expect(restingZoom(vp, base * 0.9)).toBe(base)
    expect(restingZoom(vp, base * 0.7)).toBeCloseTo(base * 0.66, 6)
    // So near to whole pixels that nobody sees it move.
    expect(restingZoom(vp, base * 1.05)).toBe(base)
    expect(restingZoom(vp, base * 1.25)).toBeNull()
    expect(restingZoom(vp, vp.fit * 1.2)).toBeNull()
    expect(restingZoom(vp, farthest(vp))).toBeNull()
  })

  it('keeps north strictly up, never sticks at either pole, and continues rotating when dragged into space', () => {
    const radius = vp.fit * (6371 / 15)
    // Drag straight down to the North Pole cap, push past it, then immediately reverse upward: must leave on first step with zero 180° flip.
    const northCam: Camera = { lat: 78, lon: 0, s: vp.fit }
    const grabY = vp.cy - radius * 0.25
    let anchor = geoAt(vp, northCam, null, vp.cx, grabY)
    let prevY = grabY
    for (const nextY of [vp.cy - radius * 0.1, vp.cy + radius * 0.1, vp.cy + radius * 0.35]) {
      anchor = dragGlobe(vp, northCam, anchor, vp.cx, nextY, vp.cx, prevY)
      prevY = nextY
    }
    expect(northCam.lat).toBeCloseTo(85, 5)
    expect(Math.abs(northCam.lon)).toBeLessThan(1)
    expect(rollOfQuat(eyeQuat(northCam))).toBeCloseTo(0, 6)

    // Reversing direction upward moves immediately away from +85° with no dead zone.
    const reversedY = prevY - 20
    dragGlobe(vp, northCam, anchor, vp.cx, reversedY, vp.cx, prevY)
    expect(northCam.lat).toBeLessThan(83)
    expect(Math.abs(northCam.lon)).toBeLessThan(1)

    // Same at the South Pole: dragging horizontally spins smoothly without sticking or exploding, and dragging down leaves cleanly.
    const southCam: Camera = { lat: -85, lon: 15, s: vp.fit }
    const southAnchor = geoAt(vp, southCam, null, vp.cx, vp.cy + radius * 0.2)
    const afterSpin = dragGlobe(vp, southCam, southAnchor, vp.cx + 40, vp.cy + radius * 0.2, vp.cx, vp.cy + radius * 0.2)
    expect(southCam.lon).not.toBeCloseTo(15, 1)
    expect(Math.abs(southCam.lon - 15)).toBeLessThan(60)
    dragGlobe(vp, southCam, afterSpin, vp.cx + 40, vp.cy + radius * 0.2 + 25, vp.cx + 40, vp.cy + radius * 0.2)
    expect(southCam.lat).toBeGreaterThan(-83)
    expect(rollOfQuat(eyeQuat(southCam))).toBeCloseTo(0, 6)

    // Dragging from inside the globe all the way out into space must never freeze the rotation.
    const spaceCam: Camera = { lat: 10, lon: 0, s: vp.fit }
    const startX = vp.cx
    const outsideX = vp.cx + radius * 1.4
    const anchor1 = geoAt(vp, spaceCam, null, startX, vp.cy)
    const nextAnchor = dragGlobe(vp, spaceCam, anchor1, outsideX, vp.cy, startX, vp.cy)
    expect(nextAnchor).toBeNull()
    const lonAfterLeaving = spaceCam.lon
    expect(Math.abs(lonAfterLeaving)).toBeGreaterThan(40)
    // Continuing to drag further in space keeps spinning smoothly with north up.
    dragGlobe(vp, spaceCam, nextAnchor, outsideX + 60, vp.cy, outsideX, vp.cy)
    expect(spaceCam.lon).not.toBeCloseTo(lonAfterLeaving, 1)
    expect(rollOfQuat(eyeQuat(spaceCam))).toBeCloseTo(0, 6)
  })

  it('projects and unprojects accurately when rolled upside-down or centered on a pole', () => {
    const cams: Camera[] = [
      { lat: 90, lon: 0, s: vp.fit * 1.5, q: quatFromAt(90, 0) },
      { lat: -90, lon: 0, s: vp.fit * 1.5, q: quatFromAt(-90, 0) },
      { lat: 20, lon: -40, s: vp.fit * 1.5, q: quatFromAt(20, -40, Math.PI) },
    ]
    const targets = [
      { lat: 75, lon: 45 },
      { lat: -75, lon: -120 },
      { lat: 25, lon: -35 },
    ]
    for (let i = 0; i < cams.length; i += 1) {
      const p = projectPoint(vp, cams[i], null, targets[i])
      expect(p.front).toBeGreaterThan(0.9)
      const back = geoAt(vp, cams[i], null, p.x, p.y)!
      expect(back.lat).toBeCloseTo(targets[i].lat, 3)
      expect(back.lon).toBeCloseTo(targets[i].lon, 3)
    }
  })

  it('preserves whole-globe scale ratio across panel refits and uses hysteresis to prevent mode chatter', () => {
    const withTitle = measureViewport(1280, 720, 1, { ...NOTHING, top: 140, bottom: 90 })
    expect(withTitle.fit).toBeLessThan(vp.fit * 0.8)
    // Any scale in the old [1.12 * fit, 1.246 * fit] oscillation zone stays at the exact same ratio to vp.fit.
    for (const factor of [0.5, 0.82, 1.0, 1.15, 1.22, 1.3]) {
      const scaled = scaleForRefit(vp.fit * factor, vp, withTitle)
      expect(scaled / withTitle.fit).toBeCloseTo(factor, 6)
      expect(isWhole(withTitle, scaled, true)).toBe(isWhole(vp, vp.fit * factor, true))
    }
    // Hysteresis keeps whole true past the 0.22 entry threshold until 0.30.
    const edge = vp.fit * Math.exp(0.25)
    expect(isWhole(vp, edge, false)).toBe(false)
    expect(isWhole(vp, edge, true)).toBe(true)
  })
})
