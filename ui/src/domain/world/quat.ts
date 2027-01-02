import { RAD, turned, type At } from './land'

/** Unit quaternion `[w, x, y, z]` and right-handed ECEF basis math for singularity-free globe orientation.
 *
 * Frame convention:
 * - Earth ECEF: `+X` = (0°N, 0°E), `+Y` = (0°N, 90°E), `+Z` = North Pole (90°N).
 * - Camera space: `+X` = screen right, `+Y` = screen up, `+Z` = toward viewer (out of screen).
 * - A camera quaternion `q` rotates camera-space vectors into Earth ECEF, so its rotation matrix
 *   columns are `(right, up, front)` in ECEF and `front` is the Earth point at screen center. */

export type Quat = readonly [w: number, x: number, y: number, z: number]
export type Vec3 = readonly [number, number, number]

export interface Basis {
  right: Vec3
  up: Vec3
  front: Vec3
}

/** A viewing point on the globe, optionally carrying full 3D quaternion orientation. */
export interface LookEye extends At {
  q?: Quat
}

/** Base rotation mapping camera `(Right, Up, Front)` to north-up ECEF at `(lat=0, lon=0)`. */
const Q_BASE: Quat = [0.5, 0.5, 0.5, 0.5]

/** Geographic `(lat, lon)` to right-handed unit ECEF vector. */
export function toward({ lat, lon }: At): Vec3 {
  const c = Math.cos(lat * RAD)
  return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)]
}

/** Right-handed unit ECEF vector back to geographic `(lat, lon)`. */
function atFromVec([x, y, z]: Vec3, fallbackLon = 0): At {
  const lat = Math.asin(Math.max(-1, Math.min(1, z))) / RAD
  const lon = Math.hypot(x, y) > 1e-9 ? turned(Math.atan2(y, x) / RAD) : turned(fallbackLon)
  return { lat, lon }
}

function quatNormalize([w, x, y, z]: Quat): Quat {
  const len = Math.hypot(w, x, y, z)
  return len > 1e-12 ? [w / len, x / len, y / len, z / len] : [1, 0, 0, 0]
}

function quatMul([aw, ax, ay, az]: Quat, [bw, bx, by, bz]: Quat): Quat {
  return [
    aw * bw - ax * bx - ay * by - az * bz,
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
  ]
}

function frontFromQuat([w, x, y, z]: Quat): Vec3 {
  return [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]
}

/** Extracts the orthonormal camera basis `(right, up, front)` in ECEF from a unit quaternion. */
export function basisFromQuat([w, x, y, z]: Quat): Basis {
  const xx = x * x, yy = y * y, zz = z * z
  const xy = x * y, xz = x * z, yz = y * z
  const wx = w * x, wy = w * y, wz = w * z
  return {
    right: [1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy)],
    up: [2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx)],
    front: [2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy)],
  }
}

/** Builds a north-up camera quaternion centered at `(lat, lon)` with optional screen-plane `roll` (radians). */
export function quatFromAt(lat: number, lon: number, roll = 0): Quat {
  const halfLat = -lat * RAD * 0.5
  const halfLon = lon * RAD * 0.5
  const qLat: Quat = [Math.cos(halfLat), Math.sin(halfLat), 0, 0]
  const qLon: Quat = [Math.cos(halfLon), 0, 0, Math.sin(halfLon)]
  let q = quatMul(quatMul(qLon, Q_BASE), qLat)
  if (roll !== 0) {
    const halfRoll = roll * 0.5
    q = quatMul(q, [Math.cos(halfRoll), 0, 0, Math.sin(halfRoll)])
  }
  return quatNormalize(q)
}

/** Screen-plane roll angle in `[-pi, pi]` relative to north-up, or `null` right at either pole. */
export function rollOfQuat(q: Quat): number | null {
  const { right, up, front } = basisFromQuat(q)
  if (Math.abs(front[2]) > 0.99996) return null
  return Math.atan2(right[2], up[2])
}

/** Returns the active orientation quaternion for `eye`, syncing automatically if `lat`/`lon` were mutated directly. */
export function eyeQuat(eye: LookEye): Quat {
  if (eye.q) {
    const [fx, fy, fz] = frontFromQuat(eye.q)
    const [tx, ty, tz] = toward(eye)
    if (fx * tx + fy * ty + fz * tz > 1 - 1e-8) return eye.q
  }
  return quatFromAt(eye.lat, eye.lon)
}

/** Updates `eye.q`, `eye.lat`, and `eye.lon` together from a quaternion. */
export function setEyeQuat(eye: LookEye, q: Quat): Quat {
  const unit = quatNormalize(q)
  eye.q = unit
  const { lat, lon } = atFromVec(frontFromQuat(unit), eye.lon)
  eye.lat = lat
  eye.lon = lon
  return unit
}

/** Returns the camera ECEF basis `(right, up, front)` for `eye`. */
export function eyeBasis(eye: LookEye): Basis {
  return basisFromQuat(eyeQuat(eye))
}
