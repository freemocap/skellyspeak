/** Repeatable randomness for world generation: the same village always grows the
 * same trees. Nothing here is used for rewards or learning evidence. */

/** A stable 32-bit number from text, such as a village id. */
export function seedFrom(text: string): number {
  let hash = 2166136261
  for (const character of text) {
    hash ^= character.codePointAt(0) as number
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** A repeatable sequence of numbers in [0, 1). */
export function sequence(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** One repeatable number in [0, 1) for a lattice point. */
export function hash2(x: number, y: number, seed = 0): number {
  let mixed = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0
  mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177)
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/** Smooth noise in [0, 1] over the plane. */
export function noise2(x: number, y: number, seed = 0): number {
  const left = Math.floor(x)
  const top = Math.floor(y)
  const tx = smooth(x - left)
  const ty = smooth(y - top)
  const upper = hash2(left, top, seed) * (1 - tx) + hash2(left + 1, top, seed) * tx
  const lower = hash2(left, top + 1, seed) * (1 - tx) + hash2(left + 1, top + 1, seed) * tx
  return upper * (1 - ty) + lower * ty
}

/** Several octaves of `noise2`, still in [0, 1]. */
export function fractal2(x: number, y: number, seed = 0, octaves = 3): number {
  let total = 0
  let weight = 0
  let size = 1
  for (let octave = 0; octave < octaves; octave += 1) {
    total += noise2(x / size, y / size, seed + octave * 101) * size
    weight += size
    size /= 2
  }
  return total / weight
}

/** Smooth noise in [0, 1] through space, for patterns that wrap around a sphere. */
export function noise3(x: number, y: number, z: number, seed = 0): number {
  const floor = Math.floor(z)
  const tz = smooth(z - floor)
  return noise2(x, y, seed + floor * 57) * (1 - tz) + noise2(x, y, seed + (floor + 1) * 57) * tz
}
