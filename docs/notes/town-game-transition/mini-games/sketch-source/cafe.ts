// The café. Guests say what they would like. Whoever stands behind the counter has to have understood it: how many, and of what.
import { toCanvas } from '../../../../../ui/src/features/world/art/canvas'
import { dish } from '../../../../../ui/src/features/world/art/dishes'
import { portrait } from '../../../../../ui/src/features/world/art/portraits'
import { ROOM, room } from '../../../../../ui/src/features/world/art/rooms'
import { RAMPS, color } from '../../../../../ui/src/features/world/art/palette'
import { glaze, rect, sprite, stamp } from '../../../../../ui/src/features/world/art/pixels'
import { lantern } from '../../../../../ui/src/features/world/art/openings'
import { wall as plaster } from '../../../../../ui/src/features/world/art/walls'
import { chance, el, mixed, pay, picture, pressed, say, sleep, sounds, stageIn, type Said, type Stage } from './kit'

const LOOK = { grass: 'dry', paving: 'cobble', stone: 'limestone', cliff: 'limestone', wall: 'stucco', paints: ['ochre', 'rose', 'mint', 'cobalt'], roof: 'flat', roof_paint: 'clay', frame: 'wood', accents: ['teal', 'red', 'gold'], arched: true, chimneys: false, trees: ['olive'], shrubs: ['agave'], lamp: 'iron', landmark: 'none', snowy_winter: false }
const GOODS = [['coffee', 'Coffee'], ['tea', 'Tea'], ['chocolate', 'Chocolate'], ['bread', 'Bread'], ['ice-cream', 'Ice cream']] as const
type Good = typeof GOODS[number][0]
const WORD: Record<Good, readonly [string, string]> = { coffee: ['un café', 'cafés'], tea: ['un té', 'tés'], chocolate: ['un chocolate', 'chocolates'], bread: ['un pan', 'panes'], 'ice-cream': ['un helado', 'helados'] }
const [OPENS, NUMBERS] = [['Quiero', 'Para mí,', 'Buenas tardes,', 'Hola,', '¿Me da'], ['', '', 'dos', 'tres']]
const people = () => {
  const [skins, hairs, cuts, tops, hats] = [['tan', 'brown', 'deep', 'fair', 'porcelain'], ['black', 'wood', 'grey', 'shingle'], ['short', 'long', 'curly', 'braids', 'bun', 'bob'], ['red', 'teal', 'violet', 'leaf', 'orange', 'cobalt', 'pink'], ['none', 'none', 'none', 'straw', 'cap', 'beret']], one = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]
  return { skin: one(skins), hair: one(hairs), cut: one(cuts), top: one(tops), bottom: 'cream', headwear: one(hats), skirt: false, apron: null, beard: Math.random() < 0.18, glasses: Math.random() < 0.25 }
}
interface Guest { look: unknown; seed: number; wants: Map<Good, number>; line: Said; seat: number; bubble: HTMLButtonElement; speaks: boolean; happy: number; came: number }

export function cafe(scene: HTMLElement, panel: HTMLElement, status: HTMLElement, rush: boolean, signal: AbortSignal, leave: () => void): void {
  const over = el('div', { class: 'over' }); scene.append(over)
  const guests: Guest[] = [], tray: Good[] = [], shelf = el('div', { class: 'tray', 'aria-label': 'Tray' }), written = el('button', { type: 'button', class: 'world-button', 'aria-pressed': 'false' }, 'Show the words')
  let high: HTMLCanvasElement | null = null, back: HTMLCanvasElement | null = null, front: HTMLCanvasElement | null = null, stage: Stage, served = 0, came = 0, left = 90, over1 = false
  const seats = () => stage.w < 240 ? 2 : 3
  const { back: wall, front: counter } = room('cafe', { look: LOOK as never, seed: 7, night: false, goods: [] }); back = toCanvas(wall); front = toCanvas(counter)
  const seatAt = (seat: number) => Math.round(stage.w / 2 + (seat - (seats() - 1) / 2) * Math.min(92, (stage.w - 16) / seats()))
  // Never wider than the room is, or one would look past its walls.
  const least = () => { const wide = scene.clientWidth * devicePixelRatio; return { w: wide / Math.ceil(wide / (scene.clientWidth < 560 ? 200 : ROOM.width)) - 0.01, h: ROOM.height } }
  stage = stageIn(scene, least, signal, ({ w, h }) => {
    // The wall of the card goes up as far as the scene does, with beams under the ceiling and the lamps on longer cords.
    const above = sprite(w, Math.max(16, h - ROOM.height + 14)), whole = sprite(w + 40, above.height + 30); plaster(whole, 0, 0, whole.width, whole.height, 'stucco', RAMPS.ochre, RAMPS.wood, 7, 0); stamp(above, whole, -20, 0)
    rect(above, 0, 0, w, 5, RAMPS.wood[2]); rect(above, 0, 0, w, 1, RAMPS.wood[4]); rect(above, 0, 4, w, 1, RAMPS.wood[0]); for (let y = 0; y < 7; y += 1) for (let x = 0; x < w; x += 1) glaze(above, x, 5 + y, color('1b1230', 84 - y * 12))
    for (let n = 0; n < 5; n += 1) { const x = Math.round((n + 0.5) * w / 5), long = Math.min(above.height - 12, 8 + (n % 2) * 6); rect(above, x + 2, 5, 1, long, RAMPS.black[1]); lantern(above, sprite(w, above.height), x, 5 + long, RAMPS.gold) }
    high = toCanvas(above)
  }, ({ paper, w, h }, dt, clock) => {
    const x = Math.round((w - ROOM.width) / 2), y = h - ROOM.height
    if (high) paper.drawImage(high, 0, 0)
    paper.drawImage(back!, 0, 13, ROOM.width, ROOM.height - 13, x, y + 13, ROOM.width, ROOM.height - 13)
    for (const guest of [...guests]) {
      guest.came = Math.min(1, guest.came + dt * 2.4); if (guest.happy > 0) { guest.happy -= dt; if (guest.happy <= 0) { guest.bubble.remove(); guests.splice(guests.indexOf(guest), 1); continue } }
      const rise = Math.round((1 - guest.came) * 40 + (guest.happy > 0 && guest.happy < 0.4 ? (0.4 - guest.happy) * 120 : 0)), hop = guest.happy > 0.4 ? Math.round(Math.abs(Math.sin(clock * 12)) * 3) : 0
      const art = portrait(guest.look as never, { mouth: guest.happy > 0 ? 'wide' : guest.speaks && Math.floor(clock * 8) % 2 ? 'open' : 'closed', blink: (clock + guest.seed) % 4 < 0.12 }, guest.seed, true)
      paper.drawImage(toCanvas(art), seatAt(guest.seat) - 32, h - 68 + rise - hop)
      guest.bubble.style.left = `${seatAt(guest.seat) * stage.unit}px`; guest.bubble.style.top = `${Math.max(6, (h - 90) * stage.unit)}px`
    }
    paper.drawImage(front!, x, y)
    if (rush && !over1 && came > 0) { left -= dt; status.textContent = `${Math.max(0, Math.ceil(left))} s, ${served} served`; if (left <= 0) over1 = true }
  })
  const inPage = (x: number) => { const box = stage.canvas.getBoundingClientRect(); return { x: box.left + x * stage.unit, y: box.top + 70 } }
  function order(): { wants: Map<Good, number>; line: Said } {
    const two = served > 1 || came > 3, kinds = mixed(GOODS.map(([id]) => id)).slice(0, two && Math.random() < 0.75 ? 2 : 1), wants = new Map<Good, number>()
    const parts = kinds.map(kind => { const n = Math.random() < 0.5 ? 1 : Math.random() < 0.7 ? 2 : 3; wants.set(kind, n); return n === 1 ? WORD[kind][0] : `${NUMBERS[n]} ${WORD[kind][1]}` })
    const open = OPENS[Math.floor(Math.random() * OPENS.length)], what = parts.join(' y ')
    return { wants, line: { text: open === '¿Me da' ? `¿Me da ${what}, por favor?` : open === 'Quiero' ? `Quiero ${what}, por favor.` : `${open} ${what}.`, meaning: '' } }
  }
  async function speak(guest: Guest): Promise<void> {
    if (guest.speaks) return
    guest.speaks = true; guest.bubble.setAttribute('data-speaks', '')
    // Without a voice of its own the sketch writes down what is said, as long as it is said.
    show(guest, true); await say(guest.line, signal).catch(() => {}); guest.speaks = false; guest.bubble.removeAttribute('data-speaks'); show(guest)
  }
  const bars = () => { const box = el('span', { class: 'bars', 'aria-hidden': true }); for (let n = 0; n < 9; n += 1) box.append(el('i')); return box }
  function show(guest: Guest, now = false): void { guest.bubble.replaceChildren(now || written.getAttribute('aria-pressed') === 'true' ? guest.line.text : bars()) }
  function arrive(): void {
    const open = Array.from({ length: seats() }, (_, n) => n).filter(seat => !guests.some(guest => guest.seat === seat)); if (!open.length) return
    const { wants, line } = order(), bubble = el('button', { type: 'button', class: 'bubble', lang: 'es', 'aria-label': 'Hear the order again' })
    const guest: Guest = { look: people(), seed: came * 13 + 5, wants, line, seat: open[0], bubble, speaks: false, happy: 0, came: 0 }
    bubble.addEventListener('click', () => { void speak(guest) }); over.append(bubble); guests.push(guest); came += 1; void speak(guest)
  }
  function lay(): void { shelf.replaceChildren(...tray.map((good, n) => el('button', { type: 'button', title: 'Take it back', onclick: () => { tray.splice(n, 1); lay() } }, picture(dish(good)!, innerWidth < 760 ? 2 : 2.4)))) }
  function hand(guest: Guest): void {
    if (guest.happy > 0 || !tray.length) return
    const count = new Map<Good, number>(); for (const good of tray) count.set(good, (count.get(good) ?? 0) + 1)
    const right = count.size === guest.wants.size && [...guest.wants].every(([good, n]) => count.get(good) === n)
    if (!right) { sounds.no(); shelf.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'none' }], 260); void speak(guest); return }
    guest.happy = 1.1; guest.bubble.setAttribute('data-happy', ''); guest.bubble.replaceChildren('¡Gracias!'); served += 1; sounds.pop(served); pay(3, inPage(seatAt(guest.seat))); tray.length = 0; lay()
  }
  written.addEventListener('click', () => { written.setAttribute('aria-pressed', String(written.getAttribute('aria-pressed') !== 'true')); guests.forEach(guest => show(guest, guest.speaks)) })
  panel.replaceChildren(shelf, el('div', { class: 'goods' }, ...GOODS.map(([id, name]) => el('button', { type: 'button', class: 'world-button', onclick: () => { if (tray.length < 7) { tray.push(id); sounds.flip(); lay() } } }, picture(dish(id)!, innerWidth < 760 ? 2 : 2.4), name))), el('div', { class: 'row-of middle' }, written))
  scene.addEventListener('click', event => { if (event.target instanceof HTMLButtonElement) return; const box = stage.canvas.getBoundingClientRect(), x = (event.clientX - box.left) / stage.unit; const guest = [...guests].sort((one, other) => Math.abs(seatAt(one.seat) - x) - Math.abs(seatAt(other.seat) - x))[0]; if (guest && Math.abs(seatAt(guest.seat) - x) < 40) hand(guest) }, { signal })
  async function play(): Promise<void> {
    if (!rush) status.textContent = 'No clock'
    await sleep(500, signal); arrive()
    const many = rush ? Infinity : 6
    while (!over1 && served < many) { await sleep(rush ? chance(1500, 3600) : 700, signal); if (over1) break; if (came < many && guests.length < (rush ? seats() : 1)) arrive() }
    await sleep(900, signal); status.textContent = ''
    const more = el('button', { type: 'button', class: 'world-button primary' }, 'Again')
    over.append(el('div', { class: 'end' }, el('div', { class: 'frame' }, el('h2', {}, `${served} guests served`), el('div', { class: 'row-of middle' }, more, el('button', { type: 'button', class: 'world-button', onclick: leave }, 'Leave')))))
    sounds.up(); await pressed(more, 'click', signal); document.dispatchEvent(new Event('again'))
  }
  play().catch(error => { if ((error as Error).name !== 'AbortError') throw error })
}
