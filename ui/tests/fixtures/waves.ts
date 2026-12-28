/** Looks into sounds that were worked out sample by sample, 48,000 of them for each second. */
export const RATE = 48_000

/** How much there is of a sound: its waves squared and added up. */
export function power(samples: ArrayLike<number>): number {
  let sum = 0
  for (let index = 0; index < samples.length; index += 1) sum += samples[index] ** 2
  return sum
}

/** What is left of a sound above a pitch. An octave below it, 24 dB are gone. */
export function above(samples: ArrayLike<number>, hertz: number): Float64Array {
  const turn = (2 * Math.PI * hertz) / RATE, [cos, wide] = [Math.cos(turn), Math.sin(turn) / Math.SQRT2]
  const [a0, a1, a2, b] = [1 + wide, -2 * cos, 1 - wide, (1 + cos) / 2]
  let now = Float64Array.from(samples)
  for (let twice = 0; twice < 2; twice += 1) {
    const out = new Float64Array(now.length)
    for (let index = 0; index < now.length; index += 1) {
      const [x1, x2, y1, y2] = [now[index - 1] ?? 0, now[index - 2] ?? 0, out[index - 1] ?? 0, out[index - 2] ?? 0]
      out[index] = (b * now[index] - 2 * b * x1 + b * x2 - a1 * y1 - a2 * y2) / a0
    }
    now = out
  }
  return now
}
