/** The smallest sounds there are: a drop that bursts, a blade of grass that gives way, a stone that is struck. Each is a
 * single tone that dies away, and whatever runs or is loose underfoot is many of them. Unlike noise that is only filtered,
 * they leave quiet between each other, and that is what tells a ground or a brook from static. */

const TURN = Math.PI * 2

export interface Grain {
  /** When it begins, in seconds. */
  at: number
  /** How high it is, in Hz. */
  tone: number
  /** After how many seconds a third of it is left. */
  fades: number
  loud: number
  /** By how much of itself it gets higher in a second. */
  climbs?: number
}

/** Adds one to what is there. */
export function ring(samples: Float32Array, rate: number, { at, tone, fades, loud, climbs = 0 }: Grain): void {
  const start = Math.max(0, Math.round(at * rate))
  // After seven times as long a thousandth is left.
  const end = Math.min(samples.length, start + Math.ceil(fades * 7 * rate))
  const fading = Math.exp(-1 / (fades * rate))
  if (climbs === 0) {
    // The same turn with every sample, and a little less of it, takes no sine.
    const [ahead, aside] = [Math.cos((TURN * tone) / rate) * fading, Math.sin((TURN * tone) / rate) * fading]
    let [now, beside] = [0, loud]
    for (let index = start; index < end; index += 1) {
      samples[index] += now
      const next = now * ahead + beside * aside
      beside = beside * ahead - now * aside
      now = next
    }
    return
  }
  let [phase, level] = [0, loud]
  for (let index = start; index < end; index += 1) {
    samples[index] += Math.sin(phase) * level
    level *= fading
    phase += (TURN * tone * (1 + (climbs * (index - start)) / rate)) / rate
  }
}
