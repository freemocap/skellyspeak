import { canStand, groundAt, layTown, TILE, type Slot, type TownSetting } from '@domain/town'
import { findRoute } from '@domain/route'
import { noise2, sequence } from '@domain/noise'
import { overgrow } from '@domain/thorns'
import { postFor } from '@domain/post'

/** Throwaway: lots put down by the seed instead of by one of the three layouts. */
export const W = 40, H = 30
const DEEP: Record<string, number> = { garden: 5, plaza: 5 }
export function lots(setting: TownSetting, seed: number, kinds: readonly string[]): Slot[] | null {
  const random = sequence(seed * 7919 + 13), slots: Slot[] = [], jitter = (n: number) => Math.round((random() - 0.5) * 2 * n)
  const square = { x: 20 + jitter(4), y: (setting === 'harbor' ? 15 : 17) + jitter(2) }
  const put = (id: string, x: number, y: number) => slots.push({ slotId: `lot-${slots.length}`, archetypeId: id, x: x / W, y: y / H, tier: 1 })
  put('plaza', square.x, square.y)
  const taken = [{ ...square, half: 7, up: 5, down: 5 }]
  for (const id of kinds) {
    const half = id === 'garden' ? 5 : 4, up = DEEP[id] ?? 6
    let best: { x: number; y: number; score: number } | null = null
    for (let x = half + 1; x < W - half - 1; x++) for (let y = up + 1; y <= H - 2; y++) {
      if (setting === 'harbor' && y > H - 9) continue
      if (setting === 'crossroads' && x + half > W - 6) continue
      if (setting === 'hillside' && ((y > 7 && y - up < 13) || y < 6 || (x - half < 5 && y > 12))) continue
      if (taken.some(t => Math.abs(x - t.x) < half + t.half + 1 && y + 2 > t.y - t.up && y - up < t.y + t.down)) continue
      const away = Math.hypot(x - square.x, (y - square.y) * 1.3)
      const score = -Math.abs(away - 13) * 0.5 + noise2(x / 5, y / 5, seed + slots.length * 31) * 9 + random() * 1.5
      if (!best || score > best.score) best = { x, y, score }
    }
    if (!best) return null
    put(id, best.x, best.y); taken.push({ x: best.x, y: best.y, half, up, down: 2 })
  }
  return slots
}
export default () => {
  const pool = ['welcome', 'shop', 'home', 'cafe', 'workshop', 'garden', 'home', 'workshop', 'home']
  for (const setting of ['crossroads', 'harbor', 'hillside'] as const) for (const n of [3, 5, 7, 9]) {
    let ok = 0, full = 0, broke = 0, shut = 0, thorny = 0; const why = new Map<string, number>(), t = performance.now(), tries = 250
    for (let seed = 1; seed <= tries; seed++) {
      const slots = lots(setting, seed, pool.slice(0, n)); if (!slots) { full++; continue }
      try {
        const map = layTown({ setting, seed, slots })
        const reach = map.plots.every(p => canStand(map, p.stop.x, p.stop.y) && findRoute(map.width, map.height, map.arrival, p.stop, (x, y) => canStand(map, x, y) ? 1 : Infinity))
        if (!reach) { shut++; continue }
        ok++
        const wild = { ...map, plots: map.plots.map(p => p.archetypeId === 'welcome' ? p : { ...p, thorns: { gone: 0, all: 5 } }) }
        const stuck = new Map(wild.plots.filter(p => p.thorns).map(p => [p.slotId, postFor(map, p)] as const))
        if (map.plots.some(p => p.archetypeId === 'welcome')) { overgrow(wild, seed, stuck); thorny++ }
      } catch (e) { broke++; const m = String((e as Error).message).replace(/\d+/g, '#').slice(0, 60); why.set(m, (why.get(m) ?? 0) + 1) }
    }
    console.log(`${setting.padEnd(10)} ${n} places: ${ok}/${tries} fine, ${full} no room, ${shut} somewhere shut off, ${broke} refused ${JSON.stringify([...why])}; ${((performance.now() - t) / tries).toFixed(1)} ms each`)
  }
  void groundAt; void TILE
}
