import { toCanvas } from '../../../../../ui/src/features/world/art/canvas'
import { skelly } from '../../../../../ui/src/features/world/art/people'
import { plant } from '../../../../../ui/src/features/world/art/flora'
import { hash2 } from '../../../../../ui/src/domain/world/noise'
import { cafeHouse, gardenPlot, gymHouse, shadowOf, square, street } from './art'
import { cafe } from './cafe'
import { garden } from './garden'
import { gym } from './gym'
import { own } from './lines'
import { who } from './who'
import { el, loud, microphone, purse, setLoud, sounds, stageIn, wake } from './kit'

type Place = 'street' | 'gym' | 'garden' | 'cafe' | 'square'
interface Way { id: string; name: string }
const PLACES: Record<Exclude<Place, 'street'>, { name: string; what: string; clock: string; ways: Way[] }> = {
  gym: { name: 'Gym', what: 'Say lines you have heard', clock: 'Calm, or 45 seconds', ways: [{ id: 'bar', name: 'Bar' }, { id: 'bag', name: 'Bag' }] },
  garden: { name: 'Garden', what: 'Words you looked up', clock: 'Calm, or beetles', ways: [{ id: 'match', name: 'Match' }, { id: 'say', name: 'Say' }, { id: 'calm', name: 'Calm' }] },
  cafe: { name: 'Café', what: 'Understand the orders', clock: 'Calm, or 90 seconds', ways: [{ id: 'calm', name: 'Calm' }, { id: 'rush', name: 'Rush' }] },
  square: { name: 'Square', what: 'Whose bag is it?', clock: 'Calm', ways: [] },
}
const play = document.querySelector<HTMLElement>('.play')!, note = document.querySelector<HTMLElement>('.foot-note')!
let here = new AbortController()
/** Where one is stands in the address, where a page may write there. */
const note1 = (where: string) => { try { history.replaceState(null, '', where || '#') } catch { /* A preview has no address of its own. */ } }

function band(title: string, status: HTMLElement | null, ways: Way[], way: string | null, go: (way: string) => void): HTMLElement {
  const sound = el('button', { type: 'button', class: 'world-button icon', 'aria-pressed': String(loud), 'aria-label': 'Sound' }, loud ? '♪' : '–'); sound.addEventListener('click', () => { setLoud(!loud); sound.textContent = loud ? '♪' : '–'; sound.setAttribute('aria-pressed', String(loud)) })
  return el('header', { class: 'band' }, status && el('button', { type: 'button', class: 'world-button icon', 'aria-label': 'Out', onclick: () => open('street') }, '←'), el('h1', {}, title), ...ways.map(one => el('button', { type: 'button', class: 'world-button', 'aria-pressed': String(one.id === way), onclick: () => go(one.id) }, one.name)), status, el('span', { class: 'gap' }), sound, purse())
}
export function open(place: Place, way?: string): void {
  here.abort(); here = new AbortController(); const { signal } = here
  if (place === 'street') { note1(''); showStreet(signal); return }
  const { name, ways } = PLACES[place], chosen = way ?? ways[0]?.id ?? null, status = el('span', { class: 'status', role: 'status' }), scene = el('div', { class: 'scene' }), panel = el('section', { class: 'panel' })
  note1(`#${place}${chosen ? `-${chosen}` : ''}`)
  play.replaceChildren(band(name, status, ways, chosen, next => open(place, next)), scene, panel)
  document.addEventListener('again', () => open(place, chosen ?? undefined), { signal, once: true })
  const leave = () => open('street')
  if (place === 'gym') gym(scene, panel, status, chosen as 'bar' | 'bag', signal, leave)
  if (place === 'garden') garden(scene, panel, status, chosen === 'say' ? 'say' : 'match', chosen === 'calm', signal, leave)
  if (place === 'cafe') cafe(scene, panel, status, chosen === 'rush', signal, leave)
  if (place === 'square') who(scene, panel, status, signal, leave)
}
/** The four places side by side. Skelly walks to the one that is pressed. */
function showStreet(signal: AbortSignal): void {
  const scene = el('div', { class: 'scene' }), over = el('div', { class: 'over' }); scene.append(over)
  play.replaceChildren(band(own ? 'Oaxaca Valley' : 'A village', null, [], null, () => {}), scene)
  const houses = [['gym', gymHouse()], ['garden', gardenPlot()], ['cafe', cafeHouse()], ['square', square()]] as const
  const spots: { place: Exclude<Place, 'street'>; x: number; y: number }[] = []; const green: { art: ReturnType<typeof plant>; x: number; y: number }[] = []; let ground: HTMLCanvasElement | null = null, him = { x: 0, y: 0, to: null as null | typeof spots[number], walks: 0, way: 1 }
  const labels = houses.map(([place]) => { const { name, what, clock } = PLACES[place], label = el('button', { type: 'button', class: 'street-label world-button', onclick: () => go(place) }, el('b', {}, name), el('small', {}, what), el('small', {}, clock)); over.append(label); return label })
  const go = (place: Exclude<Place, 'street'>) => { wake(); sounds.flip(); him.to = spots.find(spot => spot.place === place)! }
  const narrow = () => innerWidth < 760
  const stage = stageIn(scene, () => narrow() ? { w: 262, h: 360 } : { w: 520, h: 214 }, signal, ({ w, h, unit }) => {
    const columns = narrow() ? 2 : 4, rows = 4 / columns, high = h / rows
    spots.length = 0; houses.forEach(([place], n) => spots.push({ place, x: Math.round(((n % columns) + 0.5) * w / columns), y: Math.round((Math.floor(n / columns) + (narrow() ? 0.62 : 0.6)) * high) }))
    ground = toCanvas(street(w, h, Array.from({ length: rows }, (_, row) => ({ y: Math.round((row + (narrow() ? 0.62 : 0.6)) * high) - 2, height: 38 })))); Object.assign(him, { x: w / 2, y: spots[0].y + 25 })
    // Whatever grows here leaves the houses, the way and the labels free.
    green.length = 0
    for (let n = 0; n < 90 && green.length < w * h / 5200; n += 1) {
      const x = Math.round(hash2(n, 1, 5) * w), y = Math.round(18 + hash2(n, 2, 5) * (h - 20)), kind = (['olive', 'oak', 'cactus', 'agave', 'bush', 'flowers', 'flowers'] as const)[Math.floor(hash2(n, 3, 5) * 7)], tall = kind === 'olive' || kind === 'oak'
      if (spots.some(spot => Math.abs(spot.x - x) < (tall ? 84 : 70) && y > spot.y - 66 && y < spot.y + 86 || y > spot.y - 6 && y < spot.y + 44 + (tall ? 46 : 14)) || green.some(other => Math.hypot(other.x - x, other.y - y) < 34)) continue
      green.push({ art: plant(kind, n + 3, 1), x, y })
    }
    green.sort((one, other) => one.y - other.y)
    spots.forEach(({ x, y }, n) => { labels[n].style.left = `${x * unit}px`; labels[n].style.top = `${(y + 40) * unit}px` })
  }, ({ paper }, dt) => {
    if (!ground) return
    paper.drawImage(ground, 0, 0)
    green.forEach(({ art, x, y }) => { paper.drawImage(toCanvas(shadowOf(Math.round(art.width * 0.6))), Math.round(x - art.width * 0.3), y - 5); paper.drawImage(toCanvas(art), Math.round(x - art.width / 2), y - art.height + 2) })
    houses.forEach(([, art], n) => { const { x, y } = spots[n], anchor = art.width === 176 ? { x: 82, y: 166 } : { x: 82, y: 164 }; paper.drawImage(toCanvas(shadowOf(96)), x - 48, y - 12); paper.drawImage(toCanvas(art), x - anchor.x, y - anchor.y) })
    if (him.to) {
      const [dx, dy] = [him.to.x - him.x, him.to.y + 14 - him.y], far = Math.hypot(dx, dy)
      if (far < 3) { const { place } = him.to; him.to = null; open(place); return }
      const by = Math.min(far, 170 * dt); him.x += dx / far * by; him.y += dy / far * by; him.walks += dt * 9; if (Math.abs(dx) > 2) him.way = Math.sign(dx)
    }
    const figure = toCanvas(skelly(him.to ? 'side' : 'down', him.to ? Math.floor(him.walks) % 4 : 0)); paper.drawImage(toCanvas(shadowOf(16)), Math.round(him.x) - 8, Math.round(him.y) - 3); paper.save(); paper.translate(Math.round(him.x), Math.round(him.y)); if (him.to && him.way < 0) paper.scale(-1, 1); paper.drawImage(figure, -10, -28); paper.restore()
  })
  stage.canvas.addEventListener('click', event => { const x = event.offsetX / stage.unit, y = event.offsetY / stage.unit, spot = [...spots].sort((one, other) => Math.hypot(one.x - x, one.y - 40 - y) - Math.hypot(other.x - x, other.y - 40 - y))[0]; go(spot.place) }, { signal })
}
const real = el('button', { type: 'button', 'aria-pressed': 'false' }, 'Use my microphone: it hears when you speak, not what'); real.addEventListener('click', () => { microphone.real = !microphone.real; real.setAttribute('aria-pressed', String(microphone.real)) }); document.addEventListener('microphone', () => real.setAttribute('aria-pressed', String(microphone.real)))
note.append(el('span', {}, own ? 'A sketch with lines and voices from your own save. The microphone key speaks for you.' : 'A sketch with made-up lines. The microphone key speaks for you.'), real)
const [first, way] = location.hash.slice(1).split('-'); open((first as Place) || 'street', way)
Object.assign(window, { openPlace: open })
