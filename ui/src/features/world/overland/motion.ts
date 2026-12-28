/** How things move on the map: nothing pops up, and nothing jumps. */

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))
export const soft = (t: number): number => t * t * (3 - 2 * t)
/** How much of something there is that comes little by little: none of it up to `from`, and all of it from `to` on. */
export const coming = (value: number, from: number, to: number): number => soft(clamp((value - from) / (to - from), 0, 1))

/** How fast the zoom gets to where somebody wants it. */
const HASTE = 8.5
/** One moment of a zoom on its way: it sets off softly and comes to rest without going past. `pace` is how fast the
 * scale changes, in logarithms for each second, so that another turn of the wheel goes on from there. */
export function glide(from: number, to: number, pace: number, dt: number): { s: number; pace: number; done: boolean } {
  const off = Math.log(from / to), along = pace + HASTE * off, left = Math.exp(-HASTE * dt)
  const next = { off: (off + along * dt) * left, pace: (pace - HASTE * along * dt) * left }
  const done = Math.abs(next.off) < 0.0015 && Math.abs(next.pace) < 0.02
  return done ? { s: to, pace: 0, done } : { s: to * Math.exp(next.off), pace: next.pace, done }
}
/** How much closer a turn of the wheel brings the map, in logarithms. A notch of a mouse wheel says 100 or 120, a
 * touchpad a little at a time, and two fingers on it still less. */
export const wheelTurn = (delta: number, pinched: boolean): number => -clamp(delta, -260, 260) * (pinched ? 0.011 : Math.abs(delta) >= 60 ? 0.0034 : 0.0055)
