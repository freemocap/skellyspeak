import { describe, expect, it } from 'vitest'
import { RAD } from './land'
import {
  basisFromQuat,
  eyeBasis,
  eyeQuat,
  quatFromAt,
  rollOfQuat,
  setEyeQuat,
  toward,
  type LookEye,
  type Vec3,
} from './quat'

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

describe('globe quaternion basis', () => {
  it('matches the north-up ECEF basis across all latitudes including both poles', () => {
    for (const lat of [-90, -85, -45, 0, 23.5, 85, 90]) {
      for (const lon of [-180, -96.7, 0, 42, 179.5]) {
        const q = quatFromAt(lat, lon)
        const { right, up, front } = basisFromQuat(q)
        const s = Math.sin(lat * RAD), c = Math.cos(lat * RAD)
        const sl = Math.sin(lon * RAD), cl = Math.cos(lon * RAD)
        const expRight: Vec3 = [-sl, cl, 0]
        const expUp: Vec3 = [-s * cl, -s * sl, c]
        const expFront: Vec3 = [c * cl, c * sl, s]

        for (let i = 0; i < 3; i += 1) {
          expect(right[i]).toBeCloseTo(expRight[i], 10)
          expect(up[i]).toBeCloseTo(expUp[i], 10)
          expect(front[i]).toBeCloseTo(expFront[i], 10)
        }
        expect(dot(cross(right, up), front)).toBeCloseTo(1, 10)
        if (Math.abs(lat) < 89) expect(rollOfQuat(q)).toBeCloseTo(0, 10)
      }
    }
  })

  it('detects direct external lat/lon mutations on LookEye', () => {
    const eye: LookEye = { lat: 10, lon: 20 }
    setEyeQuat(eye, quatFromAt(10, 20, 0.8))
    expect(rollOfQuat(eyeQuat(eye))).toBeCloseTo(0.8, 6)
    eye.lat = -35
    const basis = eyeBasis(eye)
    expect(dot(basis.front, toward({ lat: -35, lon: 20 }))).toBeCloseTo(1, 8)
    expect(rollOfQuat(eyeQuat(eye))).toBeCloseTo(0, 6)
  })
})
