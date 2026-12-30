import type { PersonLook } from '../../../generated/contracts'
import { countsFor } from '../../../platform/diagnostics/resources'
import { cafeRoom } from '../art/cafe'
import { bytesIn, css, letGo, sheetOf, toCanvas } from '../art/canvas'
import { RAMPS } from '../art/palette'
import { PORTRAIT_SIZE, portrait } from '../art/portraits'
import { ROOM, type RoomPlan } from '../art/rooms'
import { seedFrom } from '../../../domain/world/noise'
import type { View } from '../art/skeleton'
import type { Mood, Scene } from './counter'
import { createWaiter, type Doing } from './waiter'

/** The café as somebody sees it who works there: Skelly with his tray, and whoever comes to the counter. It is drawn in whole
 * pixels, as large as they can be while everybody fits. */

/** How wide Skelly and his tray are, and one guest, and how high it has to be at least. */
const [HIS, THEIRS, HIGH] = [108, 62, 112]
/** So large he is, in pixels to the meter, which makes his head as large as theirs. */
const SCALE = 116
/** How fast they walk, in pixels a second, and how long one of their steps is. */
const [PACE, STEP] = [170, 13]
/** How far they come up and go down again with each word and each hop. */
const HOP = 5
/** So much of them stands over the counter, and so many rows of their clothes go on below what is drawn of them. */
const [OVER, BELOW] = [55, 8]
const NARROW = 700

interface Guest { nth: number; look: PersonLook; seed: number; x: number; to: number; mood: Mood; since: number; gone: boolean }
interface Speck { x: number; y: number; dx: number; dy: number; age: number; tone: string }

export interface Spot { nth: number; x: number; y: number }

export interface CafeStage {
  /** Who is at the counter now, and which of them speaks. */
  show: (scene: Scene) => void
  carry: (goods: readonly string[]) => void
  /** What Skelly does while nobody speaks to him. */
  does: (doing: Doing) => void
  /** He says something himself. */
  speak: (on: boolean) => void
  /** For how many guests there is room. */
  seats: (atOnce: number) => number
  /** Until somebody stands at the counter who is on the way there. */
  arrived: (nth: number) => Promise<void>
  /** Where somebody pays, on the page. */
  purse: (seat: number) => { x: number; y: number }
  setActive: (active: boolean) => void
  resize: () => void
  dispose: () => void
}

/** `onSpots` is told where the heads of the guests are, in the picture's own place, whenever that changes. */
export function createCafeStage(canvas: HTMLCanvasElement, plan: RoomPlan, { still, atOnce, onSpots }: { still: boolean; atOnce: () => number; onSpots: (spots: readonly Spot[]) => void }): CafeStage {
  const paper = canvas.getContext('2d')
  const waiter = createWaiter()
  let back: HTMLCanvasElement | null = null
  let front: HTMLCanvasElement | null = null
  let size = { width: 0, height: 0, unit: 1 }
  let guests: Guest[] = []
  let scene: Scene | null = null
  let specks: Speck[] = []
  let told = ''
  let [active, frame, last, clock, his]: [boolean, number, number, number, Doing] = [true, 0, 0, 0, 'waits']
  /** Who waits for somebody to stand at the counter. */
  let expecting: { nth: number; done: () => void }[] = []
  const release = countsFor('cafe', () => bytesIn(canvas, back, front))

  const seats = (most: number) => canvas.clientWidth < NARROW ? Math.min(2, most) : most
  /** Everybody together, in the middle. */
  const from = () => Math.round((size.width - HIS - THEIRS * seats(atOnce())) / 2)
  const placeOf = (seat: number) => from() + HIS + Math.round(THEIRS * (seat + 0.5))
  const table = () => size.height - ROOM.height + ROOM.table
  const view = (): View => ({ x: from() + 34, y: table() - 34, scale: SCALE })

  function resize(): void {
    const ratio = window.devicePixelRatio || 1, [wide, high] = [canvas.clientWidth * ratio, canvas.clientHeight * ratio]
    if (wide < 2 || high < 2) return
    const scale = Math.max(1, Math.floor(Math.min(wide / (HIS + THEIRS * seats(atOnce()) + 6), high / HIGH)))
    const [width, height] = [Math.ceil(wide / scale), Math.ceil(high / scale)]
    if (width !== size.width || height !== size.height) {
      size = { width, height, unit: scale / ratio }
      canvas.width = width; canvas.height = height
      letGo(back, front)
      const room = cafeRoom(width, height, plan)
      back = paper && sheetOf(room.back); front = paper && sheetOf(room.front)
    }
    settle(true)
    draw()
  }

  /** Whoever is new comes in from the right, and whoever has gone leaves that way. */
  function settle(at: boolean): void {
    if (!scene) return
    const here = new Map(scene.standing.map(one => [one.guest.nth, one]))
    for (const { guest, seat, mood } of scene.standing) {
      const known = guests.find(({ nth, gone }) => nth === guest.nth && !gone), to = placeOf(seat)
      if (!known) guests.push({ nth: guest.nth, look: guest.who.look, seed: seedFrom(guest.who.npcId) % 1000, x: still || !paper ? to : size.width + PORTRAIT_SIZE / 2, to, mood, since: clock, gone: false })
      else { if (known.mood !== mood) { known.mood = mood; known.since = clock; if (mood === 'glad') burst(known) } known.to = to; if (still || !paper || at) known.x = to }
    }
    for (const guest of guests) if (!here.has(guest.nth) && !guest.gone) { guest.gone = true; guest.to = size.width + PORTRAIT_SIZE; if (still || !paper) guest.x = guest.to }
  }

  function burst({ to }: Guest): void {
    if (still) return
    for (let nth = 0; nth < 12; nth += 1) specks.push({ x: to, y: table() - 50, dx: (Math.random() - 0.5) * 110, dy: -30 - Math.random() * 70, age: 0, tone: css(RAMPS.gold[3 + (nth % 2)]) })
  }

  function draw(): void {
    if (!paper || !back || !front) return
    const { width, height } = size
    paper.imageSmoothingEnabled = false
    paper.drawImage(back, 0, 0)
    for (const { x, look, seed, mood, since, nth, to, gone } of guests) {
      const walks = Math.abs(x - to) > 1, talks = scene?.speaking === nth && !walks
      const bob = walks ? Math.abs(Math.sin(x / STEP * Math.PI)) * 3 : mood === 'glad' && !gone ? Math.abs(Math.sin((clock - since) * 11)) * HOP * Math.max(0, 1 - (clock - since)) : talks ? Math.max(0, Math.sin(clock * 9)) : 0
      const shake = mood === 'puzzled' && clock - since < 0.5 ? Math.round(Math.sin((clock - since) * 50) * 2) : 0
      const art = portrait(look, { mouth: mood === 'glad' ? 'wide' : talks && Math.floor(clock * 8 + nth) % 3 ? 'open' : 'closed', blink: (clock + seed) % 4.3 < 0.12 }, seed, true)
      const [left, top, own] = [Math.round(x) - PORTRAIT_SIZE / 2 + shake, table() - OVER - 13 - Math.round(bob), toCanvas(art)]
      paper.drawImage(own, 0, PORTRAIT_SIZE - BELOW, PORTRAIT_SIZE, BELOW, left, top + PORTRAIT_SIZE, PORTRAIT_SIZE, BELOW)
      paper.drawImage(own, left, top)
    }
    waiter.draw(paper, width, height, view())
    paper.drawImage(front, 0, height - ROOM.height)
    for (const { x, y, tone } of specks) { paper.fillStyle = tone; paper.fillRect(Math.round(x), Math.round(y), 2, 2) }
  }

  const there = () => guests.filter(({ gone, x, to }) => !gone && Math.abs(x - to) < 2)
  /** The bubbles stand over them, and come along. */
  function tell(): void {
    const here = there(), met = expecting.filter(({ nth }) => here.some(guest => guest.nth === nth))
    if (met.length > 0) { expecting = expecting.filter(one => !met.includes(one)); for (const { done } of met) done() }
    const spots = here.map(({ nth, x }) => ({ nth, x: Math.round(x * size.unit), y: Math.round((table() - OVER - 8) * size.unit) }))
    const now = JSON.stringify(spots)
    if (now === told) return
    told = now
    onSpots(spots)
  }

  function step(now: number): void {
    frame = requestAnimationFrame(step)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    clock += dt
    for (const guest of guests) {
      const far = guest.to - guest.x, most = PACE * dt
      guest.x = still || Math.abs(far) <= most ? guest.to : guest.x + Math.sign(far) * most
    }
    guests = guests.filter(({ gone, x, to }) => !gone || x !== to)
    specks = specks.filter(speck => (speck.age += dt) < 0.8)
    for (const speck of specks) { speck.x += speck.dx * dt; speck.y += speck.dy * dt; speck.dy += 190 * dt }
    if (still) waiter.freeze(); else waiter.step(dt)
    draw()
    tell()
  }
  const run = () => {
    cancelAnimationFrame(frame)
    if (!active || !paper) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  /** He listens to whoever speaks, whatever else he was about to do. */
  const mind = () => waiter.does(scene?.speaking !== null && scene?.speaking !== undefined && his === 'waits' ? 'listens' : his)

  resize()
  run()
  return {
    show(next) { scene = next; settle(false); mind(); if (!paper) tell() },
    carry: waiter.carry,
    does(doing) { his = doing; mind() },
    speak: waiter.speak,
    seats,
    arrived: nth => new Promise(done => { if (there().some(guest => guest.nth === nth)) done(); else expecting.push({ nth, done }) }),
    purse(seat) { const box = canvas.getBoundingClientRect(); return { x: box.left + placeOf(seat) * size.unit, y: box.top + (table() - 30) * size.unit } },
    setActive(on) { if (active !== on) { active = on; run() } },
    resize,
    dispose() { active = false; cancelAnimationFrame(frame); release(); letGo(back, front, canvas) },
  }
}
