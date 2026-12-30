import type { GymMedal, GymOutcome } from '../../../generated/contracts'
import { countsFor } from '../../../platform/diagnostics/resources'
import { bytesIn, css, letGo, sheetOf, toCanvas } from '../art/canvas'
import { shadeOf } from '../art/garden'
import { dumbbells, gymRoom, lampsOf, planksFrom, type Framed } from '../art/gym'
import { RAMPS } from '../art/palette'
import type { View } from '../art/skeleton'
import { carried, standsIn, type Needs } from './frame'
import { FLOOR, createLifter } from './lifter'

/** The gym as somebody sees it: the room, Skelly under the bar, and the lamps over him. It is drawn in whole pixels, as large as
 * they can be while enough of him fits. What a lift comes to is told to it word by word. Whatever there is stands behind him. */

/** So many pixels of its own have to fit at least: on a computer, and on a phone, where it is not as high. */
const LEAST = { wide: { width: 188, height: 178 }, narrow: { width: 172, height: 128 } }
const NARROW = 700
/** How far up the bar goes when all of a line has come across, from 0 to 1. */
const TOP = 0.97
/** How he stands in the picture there: up there the bar is right under the lamps, and the plates at its ends are in it. */
export const AT_THE_BAR: Needs = { tall: 0.86, wide: 0.92, near: 0.9, over: [[22, 0.65], [3, 0.775]], floor: FLOOR }
const SPECKS = { fall: 90, last: 0.7 }
const CHEERS: Record<GymMedal, { lamps: number; height: number; glad: number }> = { gold: { lamps: 3, height: TOP, glad: 1 }, silver: { lamps: 2, height: TOP, glad: 0.8 }, bronze: { lamps: 1, height: 0.6, glad: 0.5 } }

interface Speck { x: number; y: number; dx: number; dy: number; age: number; tone: string }

export interface GymStage {
  /** So many plates are put on at either end, all of iron, and he stands under them. */
  load: (plates: number) => void
  /** What has become of one of them. */
  plate: (nth: number, outcome: GymOutcome) => void
  /** So many lamps are lit. With all three of them he has done it. */
  light: (lamps: number) => void
  /** Down with it. */
  lower: () => void
  /** The round is over: he stands there with all of it over his head, or as far as it went. */
  cheer: (medal: GymMedal | null) => void
  /** He holds it a little up while somebody speaks to him. */
  listen: (on: boolean) => void
  /** Where the lamps are on the page, for what flies from there. */
  lamps: () => { x: number; y: number }
  setActive: (active: boolean) => void
  resize: () => void
  dispose: () => void
}

/** `loud` says how loud somebody is speaking now, from 0 to 1. He strains as hard as they do. */
export function createGymStage(canvas: HTMLCanvasElement, people: readonly Framed[], { still, loud }: { still: boolean; loud: () => number }): GymStage {
  const paper = canvas.getContext('2d')
  const lifter = createLifter()
  lifter.still = still
  let room: HTMLCanvasElement | null = null
  /** What stands before him and over him. It is made once, and not for every picture. */
  const [rack, bulbs] = [toCanvas(dumbbells()), [0, 1, 2, 3].map(count => toCanvas(lampsOf(count)))]
  let size = { width: 0, height: 0, unit: 1 }
  /** What he keeps from the light, as wide as he stands there. */
  let dark: HTMLCanvasElement | null = null
  const shade = (scale: number) => { const wide = Math.round(scale * 0.56); if (dark?.width !== wide) dark = toCanvas(shadeOf(wide, 9)); return dark }
  let [lit, flash, count, came] = [0, 0, 0, 0]
  let specks: Speck[] = []
  let [active, frame, last] = [true, 0, 0]
  const release = countsFor('gym', () => bytesIn(canvas, room, rack, ...bulbs))

  /** He stands in the middle. */
  const view = (): View => ({ x: Math.round(size.width / 2), ...standsIn(size, AT_THE_BAR) })
  const puff = (x: number, y: number, many: number, tone: string, up: number) => {
    if (still) return
    for (let nth = 0; nth < many; nth += 1) specks.push({ x, y, dx: (Math.random() - 0.5) * 100, dy: up * (0.3 - Math.random() * 1.3), age: 0, tone })
  }

  function resize(): void {
    const ratio = window.devicePixelRatio || 1, [wide, high] = [canvas.clientWidth * ratio, canvas.clientHeight * ratio]
    if (wide < 2 || high < 2) return
    const least = canvas.clientWidth < NARROW ? LEAST.narrow : LEAST.wide
    const scale = Math.max(1, Math.floor(Math.min(wide / least.width, high / least.height)))
    const [width, height] = [Math.ceil(wide / scale), Math.ceil(high / scale)]
    if (width === size.width && height === size.height) return
    const before = view()
    size = { width, height, unit: scale / ratio }
    specks = carried(specks, before, view())
    canvas.width = width; canvas.height = height
    letGo(room)
    room = paper && sheetOf(gymRoom(width, height, people))
    draw()
  }

  function draw(): void {
    if (!paper || !room) return
    const { width, height } = size, at = view()
    const box = (x: number, y: number, w: number, h: number, tone: number) => { paper.fillStyle = css(tone); paper.fillRect(x, y, w, h) }
    paper.imageSmoothingEnabled = false
    paper.drawImage(room, 0, 0)
    if (width > 330) paper.drawImage(rack, 8, Math.round(height * 0.8) - 44)
    // The rack he stands in, with a hole for every height.
    const [left, right] = [Math.round(at.x - at.scale * 0.36), Math.round(at.x + at.scale * 0.36)], low = planksFrom(height) + 3
    for (const x of [left, right]) {
      box(x - 4, 10, 8, low - 10, RAMPS.grey[1]); box(x - 3, 10, 5, low - 10, RAMPS.grey[3])
      for (let y = 24; y < low - 4; y += 9) box(x - 1, y, 2, 3, RAMPS.grey[0])
      // Each post has a foot of its own.
      box(x - 9, low - 3, 18, 4, RAMPS.grey[0]); box(x - 8, low - 2, 16, 2, RAMPS.grey[2]); box(x - 8, low - 2, 16, 1, RAMPS.grey[4])
    }
    box(left - 4, 8, right - left + 8, 9, RAMPS.grey[1]); box(left - 3, 9, right - left + 6, 2, RAMPS.grey[4])
    paper.drawImage(bulbs[lit], at.x - 33, 2)
    const floor = Math.round(at.y + FLOOR * at.scale)
    if (floor < height + 4) paper.drawImage(shade(at.scale), Math.round(at.x - shade(at.scale).width / 2), floor - 5)
    lifter.draw(paper, width, height, at)
    for (const { x, y, tone } of specks) { paper.fillStyle = tone; paper.fillRect(Math.round(x), Math.round(y), 2, 2) }
    if (flash > 0) { paper.globalAlpha = flash * 0.9; box(0, 0, width, height, RAMPS.cream[5]); paper.globalAlpha = 1 }
  }

  function step(now: number): void {
    frame = requestAnimationFrame(step)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    lifter.effort = loud()
    lifter.step(dt)
    flash = Math.max(0, flash - dt)
    specks = specks.filter(speck => (speck.age += dt) < SPECKS.last)
    for (const speck of specks) { speck.x += speck.dx * dt; speck.y += speck.dy * dt; speck.dy += SPECKS.fall * dt }
    draw()
  }
  const run = () => {
    cancelAnimationFrame(frame)
    if (!active || !paper) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }

  resize()
  run()
  return {
    load(plates) { count = plates; came = 0; lit = 0; lifter.plates = Array.from({ length: plates }, () => 'iron' as const); lifter.height = 0; lifter.glad = 0.35 },
    plate(nth, outcome) {
      if (outcome === 'missed') { lifter.height = Math.max(0, lifter.height - 0.05); return }
      came += outcome === 'came' ? 1 : 0.5
      lifter.plates = lifter.plates.map((plate, other) => other === nth ? nth : plate)
      lifter.height = came / Math.max(1, count) * TOP
      const [hand] = lifter.hands()
      if (hand) puff(hand.x, hand.y, 2, css(RAMPS.white[5]), 40)
    },
    light(lamps) {
      lit = lamps
      if (lamps < 3) return
      lifter.glad = 1
      if (!still) flash = 0.35
      for (const { x, y } of lifter.hands()) puff(x, y, 14, css(RAMPS.gold[4]), 80)
    },
    lower() { came = 0; lifter.height = 0 },
    cheer(medal) {
      const how = medal ? CHEERS[medal] : null
      lit = how?.lamps ?? 0
      lifter.plates = Array.from({ length: 5 }, (_, nth) => how ? nth : 'iron' as const)
      lifter.height = how?.height ?? 0
      lifter.glad = how?.glad ?? 0.35
      if (!still && medal) flash = 0.35
    },
    // What has been lifted stays up there until it is let down.
    listen(on) { if (came === 0) lifter.height = on ? 0.05 : 0 },
    lamps() { const box = canvas.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + 14 * size.unit } },
    setActive(on) { if (active !== on) { active = on; run() } },
    resize,
    dispose() { active = false; cancelAnimationFrame(frame); release(); letGo(room, canvas, rack, ...bulbs) },
  }
}
