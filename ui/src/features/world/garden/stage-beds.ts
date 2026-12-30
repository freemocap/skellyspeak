import { css } from '../art/canvas'
import { POT, potOf, shadeOf, stripOf, type Plot } from '../art/garden'
import { RAMPS } from '../art/palette'
import { crop } from '../art/pixels'
import { BLOOMS, LEAVES, PLANTS, plantOf, type Grown } from '../art/plants'
import { litSprite, type Daylight } from './stage-light'
import type { Specks } from './stage-specks'
import type { Kept, Store } from './stage-store'

/** What grows in the garden, and where each plant stands: in the bed of its row at night, all together in long beds by day, and one of them
 * large in a pot when it is watered. */

/** Which kind of plant it is, and how far it has grown, from 0 to 4. */
export interface Shown { seed: number; step: number }
export type Mode = 'day' | 'night' | 'pots'
interface Place { x: number; y: number }
interface Plant extends Shown {
  was: number
  /** So long ago it began to grow, something ate of it, and water came down on it. */
  grown: number
  bitten: number
  wet: number
}

/** So long it takes until it has grown, and until a flower is open; and when in that time the next step of it is there. */
const [GROWS, OPENS, TURNS] = [0.5, 0.95, 0.16]
/** How large one is in its pot, on a computer and on a phone, and how fast the next one slides in. */
const [LARGE, NARROWER] = [2.3, 2]
const SLIDES = 0.55
/** The least and the most room for one by day, from side to side and from bed to bed. */
const ROOM = { least: 9, most: 42, lines: 13 }

export interface Beds {
  show: (mode: Mode, plants: readonly Shown[], at: number) => void
  /** Lays them out for a picture of this size. `him` is the right edge of Skelly, how high his head is, and where his water goes. */
  lay: (plot: Plot, him: { right: number; top: number; pot: number }, narrow: boolean) => void
  readonly many: number
  /** Where it comes out of the earth, and where its flower is. */
  foot: (nth: number) => Place
  top: (nth: number) => Place
  /** Which of them somebody means who presses here, with a finger that covers so much around it. */
  at: (x: number, y: number, finger: number) => number | null
  /** Both say how long it takes. */
  grow: (nth: number, step: number) => number
  pluck: (nth: number) => number
  bite: (nth: number) => void
  soak: (nth: number) => void
  step: (seconds: number) => void
  /** One of them, with so many leaves left. */
  draw: (paper: CanvasRenderingContext2D, nth: number, leaves?: number) => void
  /** All of them, with whatever they stand in, by day and in pots. */
  drawAll: (paper: CanvasRenderingContext2D) => void
}

export function createBeds({ still, store, specks, daylight }: { still: boolean; store: Store; specks: Specks; daylight: Daylight }): Beds {
  let mode: Mode = 'day', plants: Plant[] = [], [at, was, slid, clock] = [0, 0, 9, 0]
  let plot: Plot = { width: 1, height: 1, sky: 0, rows: [0], apart: 1, bed: 0, hedge: 0 }, him = { right: 0, top: 0, pot: 0 }, size = LARGE
  let places: Place[] = [], strips: { x: number; y: number; wide: number }[] = []
  /** Flowers that have been picked, on their way up. */
  let picked: { nth: number; seed: number; age: number; x: number; y: number }[] = []

  /** Long beds beside Skelly, and over his head as well if there are more than fit there. Each has about as many plants as the others. */
  function byDay(): void {
    const { width, height, sky, hedge } = plot, right = width - hedge - 14, low = height - 13, many = Math.max(plants.length, 1)
    const leftAt = (y: number) => y > him.top - 2 ? him.right + 8 : 12
    /** Where the beds go for plants that are so far apart, from the lowest one up, and how many of them each has room for. */
    const tried = (across: number): { y: number; holds: number }[] => {
      const down = Math.max(ROOM.lines, across * 1.1), found: { y: number; holds: number }[] = []
      for (let y = low; y >= sky + 30; y -= down) found.push({ y, holds: Math.max(0, Math.floor((right - leftAt(y)) / across)) })
      return found
    }
    let across = ROOM.most
    while (across > ROOM.least && tried(across).reduce((sum, { holds }) => sum + holds, 0) < many) across -= 1
    const all = tried(across), sums = all.map((_, nth) => all.slice(0, nth + 1).reduce((sum, { holds }) => sum + holds, 0))
    const wanted = Math.max(1, Math.min(all.length, Math.ceil(many / 8)))
    const used = all.slice(0, Math.max(wanted, sums.findIndex(sum => sum >= many) + 1 || all.length)), room = used.reduce((sum, { holds }) => sum + holds, 0)
    // The fewer there are, the more room there is between them.
    const spread = used.length > 1 ? Math.min(1.35, (low - Math.max(sky + 32, used.at(-1)!.y > him.top - 2 ? him.top + 24 : 0)) / (low - used.at(-1)!.y)) : 1
    places = []; strips = []
    let [left, holds] = [plants.length, room]
    for (const line of [...used].reverse()) {
      const y = Math.round(low - (low - line.y) * spread) - (used.length === 1 ? 26 : 0)
      const here = Math.min(line.holds, Math.ceil(left * line.holds / Math.max(1, holds))), x = leftAt(y)
      left -= here; holds -= line.holds
      strips.push({ x, y, wide: Math.round(Math.max(here, Math.min(line.holds, 3)) * across) })
      for (let nth = 0; nth < here; nth += 1) places.push({ x: Math.round(x + (nth + 0.5) * across), y: y + (nth % 2) })
    }
  }
  /** Where the large pot stands, `t` from 1, which is far off at the right, over 0 to -1. */
  const potAt = (t: number): Place => ({ x: Math.round(him.pot + t * plot.width), y: plot.height - (wide() ? 16 : 40) })
  const wide = () => plot.width > 300
  const slide = () => { const t = Math.min(1, slid / SLIDES); return still ? 0 : (1 - t) ** 3 }
  /** A pot has no legs: it comes in small hops. */
  const hops = () => slid < SLIDES && !still ? Math.round(Math.abs(Math.sin(slid / SLIDES * Math.PI * 3)) * 9 * (1 - slid / SLIDES * 0.6)) : 0
  /** The others wait in a row along the front. */
  const small = (nth: number): Place => {
    const from = wide() ? him.pot + 58 : 8, room = plot.width - (wide() ? plot.hedge + 10 : 8) - from, apart = Math.min(34, room / Math.max(1, plants.length))
    return { x: Math.round(from + (wide() ? 0.5 : (room / apart - plants.length + 1) / 2) * apart + nth * apart), y: plot.height - (wide() ? 14 : 7) }
  }

  const large = (nth: number) => mode === 'pots' && nth === at
  function art(plant: Plant, step: number, leaves: number, k: number): Kept<Grown> {
    const { seed } = plant
    return store.lit(
      `plant ${seed % (PLANTS * 12)} ${step} ${leaves} ${k}`, daylight.name, () => plantOf(seed, step, leaves, k),
      made => litSprite(made, daylight.folk)
    )
  }
  function foot(nth: number): Place {
    if (mode === 'night') return { x: plot.bed, y: plot.rows[Math.min(plot.rows.length - 1, nth)] - 3 }
    if (large(nth)) { const { x, y } = potAt(slide()); return { x, y: y - POT.height + 5 - hops() } }
    if (mode === 'pots') { const { x, y } = small(nth); return { x, y: y - Math.round(POT.height * 0.42) + 3 } }
    return places[nth] ?? { x: plot.width / 2, y: plot.height / 2 }
  }
  const sizeOf = (nth: number) => large(nth) ? size : mode === 'pots' ? 0.8 : 1

  function draw(paper: CanvasRenderingContext2D, nth: number, leaves: number = LEAVES): void {
    const plant = plants[nth]
    if (!plant) return
    const { step, was: before, grown, bitten, wet } = plant, opens = step === BLOOMS && before < BLOOMS, long = opens ? OPENS : GROWS, k = sizeOf(nth)
    const { art: picture, x, y } = art(plant, !still && grown < long * TURNS * 2 ? before : step, leaves, k), { x: px, y: py } = foot(nth)
    // It crouches, shoots up too far, and settles.
    const t = grown / long
    const tall = still || t >= 1 ? 1 : t < TURNS * 2 ? 1 - Math.sin(t / TURNS / 2 * Math.PI / 2) * 0.2
      : 1 + Math.exp(-(t - TURNS * 2) * 6) * Math.sin((t - TURNS * 2) * 15) * 0.34
    // The top of it goes farther in the wind than its foot does. Whoever eats of it shakes it, and so does water.
    const slidesNow = large(nth) && slid < SLIDES * 1.8 ? Math.sin(slid * 13) * 5 * Math.exp(-slid * 2.4) : 0
    const wind = (Math.sin(clock * 1.4 + nth * 1.9) * 1.5 + Math.sin(clock * 2.3 + nth) * 0.5) * Math.sqrt(k)
    const shakes = (bitten < 0.5 ? Math.sin(bitten * 52) * 3.4 * (1 - bitten / 0.5) : 0) + (wet < 0.6 ? Math.sin(wet * 40) * 1.6 : 0)
    const sways = still ? 0 : wind + slidesNow + shakes
    // Row by row it leans more, and rows that lean alike are drawn together.
    const high = picture.height, leans = (row: number) => Math.round(sways * Math.max(0, 1 - row / y) ** 1.3)
    for (let from = 0; from < high;) {
      const lean = leans(from + 2)
      let to = from + 3
      while (to < high && leans(to + 2) === lean) to += 3
      to = Math.min(high, to)
      const top = Math.round(py - (y - from) * tall)
      paper.drawImage(picture, 0, from, picture.width, to - from, px - x + lean, top, picture.width, Math.round(py - (y - to) * tall) - top)
      from = to
    }
  }

  return {
    get many() { return plants.length },
    show(next, list, which) {
      const same = mode === next && list.length === plants.length && list.every(({ seed }, nth) => seed === plants[nth].seed)
      if (!same) plants = list.map(({ seed, step }) => ({ seed, step, was: step, grown: 9, bitten: 9, wet: 9 }))
      else list.forEach(({ step }, nth) => { if (plants[nth].grown > OPENS) plants[nth].step = plants[nth].was = step })
      if (next === 'pots' && same && which !== at) { was = at; slid = 0 } else if (!same) slid = 9
      mode = next; at = which; picked = []
      if (mode === 'day') byDay()
    },
    lay(next, beside, narrow) {
      plot = next; him = beside; size = Math.round((narrow ? NARROWER : Math.min(LARGE, (plot.height - 62) / 50)) * 10) / 10
      if (mode === 'day') byDay()
    },
    foot,
    top(nth) {
      const plant = plants[nth]
      if (!plant) return foot(nth)
      const { x, y, top } = art(plant, plant.step, LEAVES, sizeOf(nth)), { x: px, y: py } = foot(nth)
      return { x: px + top.x - x, y: py + top.y - y }
    },
    at(x, y, finger) {
      // A flower counts for more than its stem, and one that stands in front for more than the ones behind it.
      let best: { nth: number; far: number } | null = null
      plants.forEach((_, nth) => {
        // A small pot belongs to what grows in it.
        const { x: fx, y: fy } = mode === 'pots' && !large(nth) ? small(nth) : foot(nth), { x: tx, y: ty } = this.top(nth)
        const t = Math.max(0, Math.min(1, (fy - y) / Math.max(1, fy - ty)))
        const stem = Math.hypot(x - fx - (tx - fx) * t, y - fy - (ty - fy) * t)
        const far = Math.min(stem, Math.hypot(x - tx, y - ty) * 0.8) - fy * 0.01
        if (stem <= finger && (!best || far < best.far)) best = { nth, far }
      })
      return (best as { nth: number } | null)?.nth ?? null
    },
    grow(nth, step) {
      const plant = plants[nth]
      if (!plant) return 0
      plant.was = plant.step; plant.step = step; plant.grown = 0
      return step === BLOOMS && plant.was < BLOOMS ? OPENS : GROWS
    },
    pluck(nth) {
      const plant = plants[nth]
      if (!plant) return 0
      const { x, y } = this.top(nth)
      if (!still) picked.push({ nth, seed: plant.seed, age: 0, x, y })
      plant.was = plant.step; plant.step = BLOOMS - 1; plant.grown = 0
      return GROWS
    },
    bite(nth) { if (plants[nth]) plants[nth].bitten = 0 },
    soak(nth) { if (plants[nth]) plants[nth].wet = 0 },
    step(dt) {
      clock += dt; slid += dt
      plants.forEach((plant, nth) => {
        const { was: before, step, grown } = plant, opens = step === BLOOMS && before < BLOOMS, turns = (opens ? OPENS : GROWS) * TURNS * 2
        plant.grown += dt; plant.bitten += dt; plant.wet += dt
        // The moment it is there.
        if (grown < turns && plant.grown >= turns && step > before) {
          const { x, y } = this.top(nth)
          specks.sparks(x, y, opens ? 26 : 9, opens ? 84 : 46)
          if (opens) specks.crumbs(x, y, foot(nth).y + 4, 9, [RAMPS.pink[4], RAMPS.gold[4], RAMPS.white[5]])
        }
      })
      for (const one of picked) one.age += dt
      picked = picked.filter(({ age }) => age < 0.7)
    },
    draw,
    drawAll(paper) {
      if (mode === 'day') for (const { x, y, wide } of strips) {
        const { art: strip } = store.get(`strip ${wide}`, () => ({ art: stripOf(wide) }))
        paper.drawImage(strip, Math.round(x), y - 8)
      }
      if (mode === 'pots') {
        const pot = store.get('pot', () => ({ art: potOf('large') })).art, little = store.get('little', () => ({ art: potOf('small') })).art, t = slide()
        for (const [nth, shift] of t > 0.001 ? [[was, t - 1], [at, t]] as const : [[at, 0]] as const) {
          const { x, y } = potAt(nth === was && shift < 0 ? shift : t)
          const shade = store.get('shade pot', () => ({ art: shadeOf(POT.width, 13) })).art
          paper.drawImage(shade, x - (shade.width >> 1), y - 6); paper.drawImage(pot, x - (pot.width >> 1), y - pot.height + 2 - hops())
          if (nth === at) draw(paper, at)
        }
        plants.forEach((_, nth) => {
          const { x, y } = small(nth)
          // Where the large one belongs there is nothing but a place for it.
          if (nth === at) {
            paper.fillStyle = css(RAMPS.gold[4]); paper.fillRect(x - 6, y - 1, 12, 2); paper.fillStyle = css(RAMPS.gold[1])
            paper.fillRect(x - 6, y + 1, 12, 1)
            return
          }
          paper.drawImage(little, x - (little.width >> 1), y - little.height + 1); draw(paper, nth)
        })
      } else plants.map((_, nth) => nth).sort((one, other) => foot(one).y - foot(other).y).forEach(nth => draw(paper, nth))
      for (const { seed, age, x, y } of picked) {
        const flower = store.get(
          `flower ${seed % (PLANTS * 12)}`,
          () => { const { art: whole, top } = plantOf(seed, BLOOMS); return { art: crop(whole, Math.max(0, top.x - 11), Math.max(0, top.y - 11), 22, 21) } }
        ).art
        paper.globalAlpha = Math.min(1, (0.7 - age) * 4)
        paper.drawImage(flower, Math.round(x - 11), Math.round(y - 11 - 46 * (1 - (1 - age / 0.7) ** 2))); paper.globalAlpha = 1
      }
    },
  }
}
