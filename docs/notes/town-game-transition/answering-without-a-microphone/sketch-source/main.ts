// A throwaway: one visit to the café, answered in four ways. It asks no AI. See README.md.
import { seedFrom } from '../../../../../ui/src/domain/world/noise'
import { portrait, type Expression } from '../../../../../ui/src/features/world/art/portraits'
import { room } from '../../../../../ui/src/features/world/art/rooms'
import { dish, picture, repaint, sign } from './art'
import { PRICES, TALKS, type Beat, type Facts, type Talk } from './talks'

type Way = 'say' | 'type' | 'build' | 'pick'
const WAYS: readonly { id: Way; label: string; icon: string; coins: number; about: string }[] = [
  { id: 'say', label: 'Say it', icon: 'mic', coins: 5, about: 'Aloud, in your own words' },
  { id: 'type', label: 'Type it', icon: 'keys', coins: 4, about: 'In your own words, on the keyboard' },
  { id: 'build', label: 'Build it', icon: 'tiles', coins: 3, about: 'Put the words in order, and turn them to the right form' },
  { id: 'pick', label: 'Pick it', icon: 'lines', coins: 2, about: 'Find a line that answers. After a wrong one it brings 1' },
]
const ALOUD_LATER = 3, PATCHES = 6
/** How much of the thorns one answer lets go of. Two picked lines are worth one of your own. */
const patchOf = (by: Way) => by === 'pick' ? 0.5 : 1
const counted = (amount: number) => amount % 1 ? `${Math.floor(amount) || ''}½` : String(amount)

const setup = { language: 'spanish', level: 'beginner' as 'first' | 'beginner', microphone: 'here' as 'here' | 'none', ways: new Set<Way>(['say', 'type', 'build', 'pick']) }
/** How one answers now, and the ways from the one used last to the one used longest ago. */
let way: Way = 'pick', used: Way[] = ['pick', 'type', 'build', 'say']
let talk: Talk, beat: Beat | null, at = 0, facts: Facts = {}, purse = 0, cleared = 0, wrongPicks = 0, run = 0, open = false
let made: { way: Way; text: string; coins: number; bubble: HTMLElement }[] = []
let typed = '', script: { text: string; meaning: string; sets: Facts } | null = null

const $ = <T extends HTMLElement = HTMLElement>(query: string) => document.querySelector<T>(query)!
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const wait = (ms: number) => new Promise(done => setTimeout(done, ms))
function el<K extends keyof HTMLElementTagNameMap>(kind: K, className = '', ...inside: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(kind)
  if (className) node.className = className
  node.append(...inside)
  return node
}
function button(className: string, press: () => void, ...inside: (Node | string)[]) {
  const node = el('button', className, ...inside)
  node.type = 'button'; node.addEventListener('click', press)
  return node
}
/** Something in the language that is being learned. */
function theirs<T extends HTMLElement>(node: T): T { node.lang = talk.tag; node.dir = talk.dir; return node }
/** The same order every time for the same thing. */
function shuffled<T>(items: readonly T[], seed: string): T[] {
  let state = seedFrom(seed) || 1
  const next = () => { state = (state * 1103515245 + 12345) % 2147483648; return state / 2147483648 }
  return items.map(item => [next(), item] as const).sort((a, b) => a[0] - b[0]).map(([, item]) => item)
}

// ── The room and whoever stands in it ──────────────────────────────────────
let face: HTMLCanvasElement, mouth: ReturnType<typeof setInterval> | undefined
const look = (expression: Expression) => repaint(face, portrait(talk.look, expression, seedFrom(talk.who) % 1000, true))
function speaking(on: boolean): void {
  clearInterval(mouth)
  let step = 0
  if (on && !still) mouth = setInterval(() => look({ mouth: (['open', 'wide', 'open', 'closed'] as const)[step++ % 4], blink: false }), 110)
  else look({ mouth: 'closed', blink: false })
}
setInterval(() => { if (!face || mouth) return; look({ mouth: 'closed', blink: true }); setTimeout(() => look({ mouth: 'closed', blink: false }), 130) }, 3700)
const unit = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--unit').replace('px', '')) || 3
function furnish(): void {
  const drawn = room('cafe', { look: talk.region, seed: seedFrom(talk.seed) % 1000, night: false, goods: [] }), scale = unit()
  face = picture(portrait(talk.look, { mouth: 'closed', blink: false }, seedFrom(talk.who) % 1000, true), scale, 'who')
  $('.room-picture').replaceChildren(picture(drawn.back, scale), face, picture(drawn.front, scale), el('span', 'reaction'), el('span', 'served'))
}
function react(name: string | null, stays = false): void {
  const place = $('.reaction')
  place.replaceChildren(...(name ? [picture(sign(name), unit() - 1)] : []))
  if (name && !still) place.animate([{ transform: 'translateY(8px)', opacity: 0 }, { transform: 'translateY(-4px)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'ease-out' })
  if (name && !stays) setTimeout(() => { if (place.firstChild) place.replaceChildren() }, 1500)
}
function serve(id: string): void {
  const art = dish(id)
  if (!art) return
  const put = picture(art, unit(), PRICES[id] ? 'dish' : 'dish food')
  $('.served').append(put)
  if (!still) put.animate([{ transform: 'translateY(-18px)' }, { transform: 'translateY(3px)', offset: 0.75 }, { transform: 'none' }], { duration: 300, easing: 'ease-in' })
}

// ── What it brings ─────────────────────────────────────────────────────────
function showPurse(): void { $('.purse > b').textContent = String(purse) }
function showThorns(): void {
  const done = cleared >= PATCHES
  $('.thorns').replaceChildren(el('span', '', done ? 'Workshop is free' : 'Workshop'), ...Array.from({ length: PATCHES }, (_, index) => picture(sign(index < Math.floor(cleared) ? 'bloom' : index < cleared ? 'bud' : 'thorn'), 2)), el('b', '', `${counted(cleared)}/${PATCHES}`))
  $('.thorns').title = 'An answer of your own lets go of a patch of thorns. A picked one only loosens it, and the next one lets it go'
  $('.thorns').toggleAttribute('data-free', done)
}
function pay(amount: number, from: Element): void {
  if (amount < 0) { purse += amount; showPurse(); return }
  const start = from.getBoundingClientRect(), end = $('.purse > canvas').getBoundingClientRect()
  for (let index = 0; index < amount; index += 1) setTimeout(() => {
    const land = () => { purse += 1; showPurse(); if (!still) $('.purse').animate([{ transform: 'translateY(-3px)' }, { transform: 'none' }], { duration: 120 }) }
    if (still) { land(); return }
    const coin = picture(sign('coin'), 2, 'flying')
    coin.style.left = `${end.left}px`; coin.style.top = `${end.top}px`
    document.body.append(coin)
    const dx = start.left + start.width / 2 - end.left, dy = start.top + start.height / 2 - end.top
    coin.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx * 0.55}px, ${dy * 0.5 - 70}px)`, offset: 0.5 }, { transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.4,.1,.5,1)' }).onfinish = () => { coin.remove(); land() }
  }, index * 80)
}
function letGo(by: Way): void {
  cleared = Math.min(PATCHES, cleared + patchOf(by)); showThorns()
  if (!still) $('.thorns').children[Math.ceil(cleared)]?.animate([{ transform: 'translateY(-10px)' }, { transform: 'translateY(2px)', offset: 0.7 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' })
}

// ── What is said ───────────────────────────────────────────────────────────
function bubble(kind: 'bot' | 'me'): { row: HTMLElement; text: HTMLElement; foot: HTMLElement } {
  const text = theirs(el('p', 'said')), foot = el('div', 'foot'), body = el('div', `msg ${kind}`, text), row = el('div', `row ${kind}`, body, foot)
  $('.stream').append(row)
  row.scrollIntoView({ block: 'end', behavior: still ? 'auto' : 'smooth' })
  return { row, text, foot }
}
async function hear(line: readonly [string, string]): Promise<void> {
  const mine = run, { row, text } = bubble('bot'), [said, meaning] = line
  const means = el('p', 'meaning', meaning); means.hidden = true
  const show = button('small-sign', () => { means.hidden = !means.hidden; show.setAttribute('aria-pressed', String(!means.hidden)); row.scrollIntoView({ block: 'end' }) }, picture(sign('words'), 2))
  show.title = 'What it means'; show.setAttribute('aria-label', 'What it means'); show.setAttribute('aria-pressed', 'false')
  row.firstElementChild!.append(show, means)
  speaking(true)
  const letters = [...new Intl.Segmenter(talk.tag, { granularity: 'grapheme' }).segment(said)].map(({ segment }) => segment)
  for (let index = 0; index < letters.length && !still; index += 2) {
    if (run !== mine) return
    text.textContent = letters.slice(0, index + 2).join('')
    if (index % 24 === 0) $('.stream').scrollTop = $('.stream').scrollHeight
    await wait(26)
  }
  text.textContent = said
  speaking(false); mouth = undefined
  $('.stream').scrollTop = $('.stream').scrollHeight
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase().replace(/[\u0622\u0623\u0625]/g, '\u0627').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** What a line does here, by the words in it. In the app an AI finds that out. */
function understood(text: string): Facts | null {
  const said = ` ${plain(text)} `
  for (const [sets, words] of beat!.words) for (const word of words) {
    const sought = plain(word)
    if (/^\p{Script=Latin}+$/u.test(sought.replaceAll(' ', '')) || sought.length < 3 && talk.spaced ? said.includes(` ${sought} `) : said.includes(sought)) return sets
  }
  return null
}
function finished(words: readonly string[], end: string): string {
  const line = words.join(talk.spaced ? ' ' : '')
  return line.charAt(0).toLocaleUpperCase(talk.tag) + line.slice(1) + end
}
/** The line as it stands in the book, if it is one of those. */
function known(text: string): { text: string; meaning: string } | undefined {
  return [...beat!.fits, ...beat!.built].find(line => plain(line.text) === plain(text))
}

async function answer(by: Way, text: string, sets: Facts, coins: number, verdict: { kind: 'clean' | 'fix' | 'got'; words: string }): Promise<void> {
  if (!open) return
  open = false; calm()
  const mine = run, now = at, { row, text: said, foot } = bubble('me')
  shut(); $('.way-body').inert = true; $('.answer').dataset.waiting = ''
  said.textContent = text
  const { icon, label } = WAYS.find(({ id }) => id === by)!
  const mark = el('span', 'verdict', verdict.words); mark.dataset.kind = verdict.kind
  const how = el('span', 'how', picture(sign(icon), 1), el('b', '', `+${coins}`), picture(sign('coin'), 1)); how.title = label
  foot.append(mark, how)
  if (!still) row.animate([{ transform: 'translateY(26px)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'ease-out' })
  made.push({ way: by, text, coins, bubble: row })
  facts = { ...facts, ...sets }
  await wait(still ? 100 : 420); if (run !== mine) return
  react('bloom'); pay(coins, face); letGo(by)
  await wait(still ? 100 : 750); if (run !== mine) return
  at = now + 1; beat = talk.beats[at] ?? null
  if (now === 0) { serve(facts.drink); setTimeout(() => pay(-(PRICES[facts.drink] ?? 0), face), 500) }
  if (now === 2 && facts.food !== 'nothing') serve(facts.food)
  await hear(talk.lines[beat ? beat.says(facts) : `bye_${facts.back}`]); if (run !== mine) return
  ready()
}
function puzzled(): void {
  react('asks', true)
  $('.room-said').replaceChildren(theirs(el('span', '', talk.puzzled[0])), el('small', '', talk.puzzled[1])); $('.room-said').hidden = false
  if (!still) face.animate([{ transform: 'none' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], { duration: 260 })
}
/** They look the learner in the face again. */
function calm(): void { if (!$('.room-said').hidden) { $('.room-said').hidden = true; react(null) } }

// ── The four ways ──────────────────────────────────────────────────────────
function ready(): void {
  wrongPicks = 0; typed = ''; script = null; tiles = []; placed = []
  open = beat !== null
  $('.way-body').inert = false; delete $('.answer').dataset.waiting
  if (beat) lay(); else sum()
}
const offered = () => WAYS.filter(({ id }) => setup.ways.has(id))
const closed = (id: Way) => id === 'say' && setup.microphone === 'none' ? 'No microphone here' : null
function choose(next: Way): void {
  shut()
  if (next === way) return
  way = next; used = [next, ...used.filter(id => id !== next)]
  calm(); if (beat && open) lay(); else key()
}
/** Where the sign on the key goes: from any quiet way to saying it, and from saying it to the quiet way used last. */
function other(): Way | undefined {
  const free = used.filter(id => id !== way && setup.ways.has(id) && !closed(id))
  return free.includes('say') ? 'say' : free[0]
}
function key(): void {
  const next = WAYS.find(({ id }) => id === other()), place = $('.switch'), unfolded = String(!$('.ways').hidden), shows = `${next?.id} ${setup.ways.size > 2}`
  place.hidden = !beat || !next
  place.querySelector('.all')?.setAttribute('aria-expanded', unfolded)
  // Drawn again only when it shows something else, or a press would be lost whenever a line ends under the finger.
  if (!next || place.dataset.shows === shows) return
  place.dataset.shows = shows
  const flip = button('world-button flip', () => choose(next.id), picture(sign(next.icon), 2)), all = button('world-button all', () => { if ($('.ways').hidden) unfold(); else shut() }, picture(sign('up'), 1))
  flip.title = `${next.label} instead`; flip.setAttribute('aria-label', flip.title)
  all.title = 'All ways to answer'; all.setAttribute('aria-label', all.title); all.setAttribute('aria-haspopup', 'menu'); all.setAttribute('aria-expanded', unfolded)
  const held = place.contains(document.activeElement) ? document.activeElement!.classList.contains('all') ? all : flip : null
  place.replaceChildren(flip, ...(setup.ways.size > 2 ? [all] : [])); held?.focus({ preventScroll: true })
}
function unfold(): void {
  const card = $('.ways')
  card.replaceChildren(...offered().map(({ id, label, icon, coins, about }) => {
    const reason = closed(id), row = button('way', () => { choose(id); $('.switch > .all').focus() }, picture(sign(icon), 2), el('span', 'way-name', label, el('small', '', reason ?? about)), el('span', 'way-coins', String(coins), picture(sign('coin'), 1)))
    row.setAttribute('role', 'menuitemradio'); row.setAttribute('aria-checked', String(id === way)); row.disabled = reason !== null; row.dataset.way = id
    return row
  }))
  card.hidden = false; key()
  if (!still) card.animate([{ transform: 'translateY(10px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 130, easing: 'ease-out' })
  ;(card.querySelector<HTMLElement>('[aria-checked="true"]') ?? card.querySelector<HTMLElement>('.way:not(:disabled)'))?.focus({ preventScroll: true })
}
function shut(back = false): void { if ($('.ways').hidden) return; $('.ways').hidden = true; key(); if (back) $('.switch > .all').focus() }
$('.ways').addEventListener('keydown', event => {
  const rows = [...document.querySelectorAll<HTMLElement>('.way:not(:disabled)')], at = rows.indexOf(document.activeElement as HTMLElement)
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]
  if (event.key === 'Escape') { shut(true); return }
  if (event.key === 'Tab') { shut(); return }
  if (next === undefined) return
  event.preventDefault(); rows[(next + rows.length) % rows.length]?.focus()
})
addEventListener('pointerdown', event => { if (!(event.target as Element).closest('.ways, .switch')) shut() })
/** Goes to the way used last, where this one is closed or not wanted. */
function allowed(): void { if (!setup.ways.has(way) || closed(way)) way = used.find(id => setup.ways.has(id) && !closed(id)) ?? 'type' }
function lay(): void {
  allowed()
  key(); $('.answer').dataset.way = way
  put({ say, type, build, pick }[way]())
}
/** The answer is as high as it has to be. When that changes it grows or shrinks, and the talk stays at its last line. */
function put(inside: Node[]): void {
  const body = $('.way-body'), before = body.offsetHeight, stream = $('.stream')
  body.replaceChildren(...inside)
  const after = body.offsetHeight, end = () => { stream.scrollTop = stream.scrollHeight }
  end()
  if (still || !before || before === after) return
  body.style.overflow = 'hidden'
  const move = body.animate([{ height: `${before}px` }, { height: `${after}px` }], { duration: 170, easing: 'ease-out' }), follow = () => { end(); if (move.playState === 'running') requestAnimationFrame(follow) }
  move.onfinish = move.oncancel = () => { body.style.overflow = ''; end() }
  follow()
}

function say(): Node[] {
  const words = el('div', 'face'), pad = button('pad', () => void listen(words, pad), picture(sign('mic'), 4))
  pad.setAttribute('aria-label', 'Microphone')
  const show = () => words.replaceChildren(...(script ? [el('small', '', 'Read it aloud'), theirs(el('p', 'script', script.text))] : [el('p', '', 'Press the microphone and say it your way'), el('small', '', 'Here it only pretends to listen')]))
  show()
  const ideas = el('ul', 'ideas', ...beat!.fits.map(fit => el('li', '', button('world-button idea', () => { script = fit; show() }, theirs(el('span', '', fit.text)), el('small', '', fit.meaning)))))
  return [el('div', 'grid', words, pad), ...(setup.level === 'first' ? [ideas] : [])]
}
async function listen(words: HTMLElement, pad: HTMLElement): Promise<void> {
  if (pad.dataset.live) return
  pad.dataset.live = ''
  const mine = run, bars = el('div', 'wave', ...Array.from({ length: 56 }, () => el('i')))
  words.replaceChildren(bars)
  for (let step = 0; step < 56; step += 1) {
    if (run !== mine || !pad.isConnected) return
    const loud = Math.abs(Math.sin(step / 5)) * Math.abs(Math.sin(step / 1.9)) * 34 + 4
    ;(bars.children[step] as HTMLElement).style.height = `${Math.round(loud / 2) * 2}px`
    await wait(still ? 5 : 30)
  }
  const line = script ?? beat!.fits[made.length % 2]
  void answer('say', line.text, line.sets, 5, { kind: 'clean', words: 'Clean' })
}

function type(): Node[] {
  const field = theirs(el('textarea', 'face')), send = () => {
    const sets = understood(typed), line = known(typed)
    if (!plain(typed)) return
    if (!sets) { puzzled(); hint.hidden = false; return }
    void answer('type', typed.trim(), sets, 4, line ? { kind: 'clean', words: 'Clean' } : { kind: 'got', words: 'Understood' })
  }
  const hint = el('p', 'note', 'This sketch knows only a few words. In the app an AI reads what you write.'); hint.hidden = true
  field.value = typed; field.rows = 2; field.spellcheck = false; field.placeholder = `Write in ${talk.label}…`; field.setAttribute('aria-label', 'Message')
  field.addEventListener('input', () => { typed = field.value; calm() })
  field.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); send() } })
  if (matchMedia('(hover: hover)').matches) setTimeout(() => field.focus({ preventScroll: true }))
  const pad = button('pad', send, picture(sign('send'), 4)); pad.setAttribute('aria-label', 'Send')
  return [el('div', 'grid', field, pad), hint]
}

function pick(): Node[] {
  const lines = shuffled([...beat!.fits.map(line => ({ ...line, fits: true as const })), ...beat!.misses.map(line => ({ ...line, fits: false as const, sets: {} }))], `${talk.id} pick ${at}`)
  return [el('ul', 'picks', ...lines.map(line => {
    const means = el('small', '', line.meaning); means.hidden = setup.level !== 'first'
    const press = button('world-button line', () => {
      if (line.fits) { void answer('pick', line.text, line.sets, wrongPicks === 0 ? 2 : 1, { kind: 'clean', words: 'Clean' }); return }
      wrongPicks += 1; puzzled()
      press.disabled = true; means.hidden = false
      means.replaceChildren(`${line.meaning} `, el('em', '', `It answers: ${line.instead}`))
    }, theirs(el('span', '', line.text)), means)
    return el('li', '', press)
  }))]
}

// ── Building: words to put in order and to turn ────────────────────────────
interface Tile { id: string; forms: readonly (readonly [string, string])[]; shown: number }
let tiles: Tile[] = [], placed: Tile[] = [], turning: Tile | null = null
function deal(): void {
  const dealt = new Map<string, Tile>()
  for (const { pieces } of beat!.built) for (const { text, meaning, others = [] } of pieces) if (!dealt.has(text)) dealt.set(text, { id: text, forms: [[text, meaning], ...others], shown: 0 })
  tiles = shuffled([...dealt.values()], `${talk.id} build ${at}`)
  // Which form lies on top is chance, so whoever builds has to look at every word that can be turned.
  if (setup.level !== 'first') for (const tile of tiles) tile.shown = seedFrom(`${talk.id}${at}${tile.id}`) % tile.forms.length
}
/** Lets the tiles travel from where they were to where they are after a change. */
function glide(change: () => void): void {
  const before = new Map([...document.querySelectorAll<HTMLElement>('.tile')].map(node => [node.dataset.id, node.getBoundingClientRect()]))
  change()
  if (still) return
  for (const node of document.querySelectorAll<HTMLElement>('.tile')) {
    const from = before.get(node.dataset.id), to = node.getBoundingClientRect()
    if (!from || node.dataset.held !== undefined) continue
    const dx = from.left - to.left, dy = from.top - to.top
    if (dx || dy) node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx * 0.4}px, ${dy * 0.4 - (Math.abs(dy) > 20 ? 8 : 0)}px)`, offset: 0.55 }, { transform: 'none' }], { duration: 210, easing: 'ease-out' })
  }
}
function build(): Node[] {
  if (tiles.length === 0) deal()
  const line = theirs(el('div', 'line')), tray = theirs(el('div', 'tray'))
  const pad = button('pad', sendBuilt, picture(sign('say'), 3)); pad.setAttribute('aria-label', 'Say this line'); pad.title = 'Say this line'
  const draw = () => {
    line.replaceChildren(...(placed.length ? placed.map(tile => tileNode(tile, true, draw)) : [Object.assign(el('span', 'hint', 'Press words, in the order you would say them'), { lang: 'en', dir: 'ltr' })]))
    tray.replaceChildren(...tiles.map(tile => placed.includes(tile) ? el('span', 'hollow', tileNode(tile, false, draw, true)) : tileNode(tile, false, draw)))
    pad.disabled = placed.length === 0
    if (turning) { const node = line.querySelector<HTMLElement>(`[data-id="${CSS.escape(turning.id)}"]`); if (node) line.append(card(turning, node, draw)); else turning = null }
  }
  redraw = draw; draw()
  return [el('div', 'grid', line, pad), tray]
}
let redraw = () => {}
function tileNode(tile: Tile, inLine: boolean, draw: () => void, ghost = false): HTMLElement {
  const [text, meaning] = tile.forms[tile.shown], node = el('button', 'tile', el('span', '', text))
  node.type = 'button'
  if (ghost) { node.tabIndex = -1; node.setAttribute('aria-hidden', 'true'); return node }
  node.dataset.id = tile.id
  if (tile.forms.length > 1 && setup.level !== 'first') { node.dataset.turns = ''; node.title = inLine ? 'Press it for its other forms' : 'It has other forms. Put it in your line and press it' }
  if (setup.level === 'first') node.append(Object.assign(el('small', '', meaning), { lang: 'en', dir: 'ltr' }))
  if (!inLine) { node.addEventListener('click', () => { calm(); glide(() => { placed.push(tile); turning = null; draw() }) }); return node }
  if (turning === tile) node.setAttribute('aria-expanded', 'true')
  node.addEventListener('keydown', event => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (!step) return
    event.preventDefault()
    const from = placed.indexOf(tile), to = from + (talk.dir === 'rtl' ? -step : step)
    if (to >= 0 && to < placed.length) glide(() => { placed.splice(from, 1); placed.splice(to, 0, tile); draw(); $(`.line [data-id="${CSS.escape(tile.id)}"]`).focus() })
  })
  carry(node, tile, draw)
  return node
}
/** A word in the line: pressed, it opens; pulled, it moves. */
function carry(node: HTMLElement, tile: Tile, draw: () => void): void {
  node.addEventListener('click', event => { if (event.detail === 0) flip() })
  const flip = () => { turning = turning === tile ? null : tile; draw() }
  node.addEventListener('pointerdown', down => {
    if (down.button !== 0) return
    let pulled = false
    const grip = node.getBoundingClientRect(), move = (event: PointerEvent) => {
      if (!pulled && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 6) return
      if (!pulled) { pulled = true; turning = null; document.querySelector('.turn')?.remove(); held(tile, grip) }
      const ghost = document.querySelector<HTMLElement>('.tile-held')!
      ghost.style.transform = `translate(${event.clientX - down.clientX}px, ${event.clientY - down.clientY}px)`
      const others = [...document.querySelectorAll<HTMLElement>('.line > .tile')].filter(other => other.dataset.id !== tile.id)
      const line = $('.line').getBoundingClientRect(), inside = event.clientY < line.bottom + 14 && event.clientY > line.top - 40
      const before = others.filter(other => { const box = other.getBoundingClientRect(); return box.bottom < event.clientY || (box.top < event.clientY && (talk.dir === 'rtl' ? box.left + box.width / 2 > event.clientX : box.left + box.width / 2 < event.clientX)) }).length
      const now = placed.indexOf(tile)
      if (!inside && now >= 0) glide(() => { placed.splice(now, 1); draw(); hide(tile) })
      else if (inside && now !== before) glide(() => { if (now >= 0) placed.splice(now, 1); placed.splice(before, 0, tile); draw(); hide(tile) })
    }
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
      if (!pulled) { flip(); return }
      const ghost = document.querySelector<HTMLElement>('.tile-held'), from = ghost?.getBoundingClientRect()
      ghost?.remove(); draw()
      const landed = document.querySelector<HTMLElement>(`.tile[data-id="${CSS.escape(tile.id)}"]`), to = landed?.getBoundingClientRect()
      if (from && to && !still) landed!.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: 140, easing: 'ease-out' })
    }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  })
}
function hide(tile: Tile): void { const node = document.querySelector<HTMLElement>(`.tile[data-id="${CSS.escape(tile.id)}"]`); if (node) node.dataset.held = '' }
function held(tile: Tile, grip: DOMRect): void {
  const ghost = theirs(el('span', 'tile tile-held', el('span', '', tile.forms[tile.shown][0])))
  ghost.style.left = `${grip.left}px`; ghost.style.top = `${grip.top}px`; ghost.style.width = `${grip.width}px`
  document.body.append(ghost); hide(tile)
}
/** The other forms of a word, and the way out for it. */
function card(tile: Tile, node: HTMLElement, draw: () => void): HTMLElement {
  const forms = shuffled(tile.forms.map((form, index) => [form, index] as const), tile.id)
  const sheet = el('div', 'turn', ...forms.map(([[text, meaning], index]) => {
    const press = button('form', () => { tile.shown = index; turning = null; draw(); if (!still) document.querySelector(`.line [data-id="${CSS.escape(tile.id)}"]`)?.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-7px)' }, { transform: 'none' }], { duration: 180 }) },
      theirs(el('strong', '', text)), Object.assign(el('small', '', meaning), { lang: 'en', dir: 'ltr' }))
    press.setAttribute('aria-pressed', String(index === tile.shown))
    return press
  }), button('out', () => { turning = null; glide(() => { placed = placed.filter(other => other !== tile); draw() }) }, 'Put it back'))
  sheet.addEventListener('pointerdown', event => event.stopPropagation())
  requestAnimationFrame(() => {
    const own = node.getBoundingClientRect(), line = $('.line').getBoundingClientRect(), width = sheet.offsetWidth
    const left = Math.max(line.left, Math.min(own.left + own.width / 2 - width / 2, $('.way-body').getBoundingClientRect().right - 10 - width))
    sheet.style.left = `${left - line.left}px`; sheet.style.top = `${own.bottom - line.top + 9}px`
  })
  return sheet
}
addEventListener('pointerdown', event => { if (turning && !(event.target as Element).closest('.turn, .line > .tile')) { turning = null; redraw() } })
function sendBuilt(): void {
  const words = placed.map(tile => tile.forms[tile.shown][0]), off = placed.filter(tile => tile.shown !== 0)
  const right = finished(placed.map(tile => tile.forms[0][0]), ''), line = known(right)
  const sets = understood(words.join(' ')) ?? understood(right)
  if (!sets) { puzzled(); return }
  turning = null
  void answer('build', line ? turned(line.text) : finished(words, talk.spaced ? '.' : '。'), sets, 3, off.length ? { kind: 'fix', words: `To fix: ${off.map(tile => tile.forms[0][0]).join(', ')}` } : line ? { kind: 'clean', words: 'Clean' } : { kind: 'got', words: 'Understood' })
}

/** A line of the book with the forms that were chosen in it, so that it keeps its commas. */
function turned(text: string): string {
  let from = 0
  for (const { forms, shown } of placed) {
    const right = forms[0][0], begins = text.toLocaleLowerCase(talk.tag).indexOf(right.toLocaleLowerCase(talk.tag), from)
    if (begins < 0) continue
    const chosen = begins === 0 ? forms[shown][0].charAt(0).toLocaleUpperCase(talk.tag) + forms[shown][0].slice(1) : forms[shown][0]
    text = text.slice(0, begins) + chosen + text.slice(begins + right.length); from = begins + chosen.length
  }
  return text
}

// ── When it is over ────────────────────────────────────────────────────────
function sum(): void {
  const unsaid = made.filter(line => line.way !== 'say'), brought = made.reduce((total, { coins }) => total + coins, 0)
  delete $('.answer').dataset.way; shut(); key()
  const later = button('world-button primary', () => void aloud(unsaid, later), picture(sign('mic'), 2), `Say them now: +${ALOUD_LATER} each`)
  if (setup.microphone === 'none') { later.disabled = true; later.title = 'No microphone here' }
  put([el('div', 'sum',
    el('p', '', el('b', '', `${made.length} answers brought ${brought} coins and ${counted(made.reduce((total, line) => total + patchOf(line.way), 0))} patches of thorns.`), ` Spoken, they bring ${5 * made.length} and ${made.length}.`),
    ...(unsaid.length ? [el('p', 'quiet', `${unsaid.length === 1 ? 'One line has' : `${unsaid.length} lines have`} not been said aloud yet. They wait in Practice, for when you can talk.`)] : []),
    el('div', 'row-of', ...(unsaid.length ? [later] : []), button('world-button', begin, 'Again')))])
}
async function aloud(lines: typeof made, press: HTMLButtonElement): Promise<void> {
  const mine = run
  press.disabled = true
  for (const { bubble: row } of lines) {
    row.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); row.dataset.aloud = ''
    await wait(still ? 100 : 900); if (run !== mine) return
    delete row.dataset.aloud
    row.querySelector('.foot')!.append(el('span', 'how', picture(sign('mic'), 1), el('b', '', `+${ALOUD_LATER}`), picture(sign('coin'), 1)))
    pay(ALOUD_LATER, row)
  }
  press.replaceChildren('All said aloud')
}

// ── Beginning ──────────────────────────────────────────────────────────────
function begin(): void {
  run += 1; clearInterval(mouth); mouth = undefined
  talk = TALKS.find(({ id }) => id === setup.language)!
  at = 0; beat = talk.beats[0]; facts = {}; made = []; open = false; purse = 10; cleared = 1; tiles = []; placed = []; turning = null; typed = ''; script = null
  $('.stream').replaceChildren(); $('.way-body').replaceChildren(); $('.ways').hidden = true; $('.room-said').hidden = true
  $('.who-is').replaceChildren(theirs(el('b', '', talk.who)), el('span', '', ' is waiting for your order.'))
  furnish(); showPurse(); showThorns(); allowed(); key()
  $('.way-body').inert = true; $('.answer').dataset.way = way
  const mine = run
  void hear(talk.lines.order).then(() => { if (run === mine) ready() })
}
function settings(): void {
  const again = () => { shut(); if (beat && open) lay(); else key() }
  const group = (label: string, name: 'language' | 'level' | 'microphone', options: readonly (readonly [string, string])[]) => el('div', 'set', el('span', '', label), ...options.map(([value, shown]) => {
    const press = button('world-button', () => {
      Object.assign(setup, { [name]: value }); settings()
      if (name === 'microphone') again(); else begin()
    }, shown)
    press.setAttribute('aria-pressed', String(setup[name] === value))
    return press
  }))
  $('.sets').replaceChildren(
    group('Language', 'language', TALKS.map(({ id, label }) => [id, label] as const)),
    group('Level', 'level', [['first', 'First words'], ['beginner', 'Beginner']]),
    group('Microphone', 'microphone', [['here', 'Here'], ['none', 'Not here']]),
    el('div', 'set', el('span', '', 'Ways'), ...WAYS.map(({ id, label, icon }) => {
      const press = button('world-button', () => { if (setup.ways.has(id) && setup.ways.size > 1) setup.ways.delete(id); else setup.ways.add(id); settings(); again() }, picture(sign(icon), 2))
      press.title = label; press.setAttribute('aria-label', label); press.setAttribute('aria-pressed', String(setup.ways.has(id)))
      return press
    })))
}
$('.purse').prepend(picture(sign('coin'), 2))
$('.more').addEventListener('click', () => { $('.more').setAttribute('aria-expanded', String($('.setup').toggleAttribute('data-open'))) })
for (const [name, value] of new URLSearchParams(location.search)) if (name === 'way') { way = value as Way; used = [way, ...used.filter(id => id !== way)] } else if (name === 'ways') setup.ways = new Set(value.split(',') as Way[]); else if (name in setup) Object.assign(setup, { [name]: value })
settings(); begin()
let was = unit()
addEventListener('resize', () => { if (unit() !== was) { was = unit(); const shown = [facts.drink, facts.food].filter(id => id && made.length > 0); furnish(); for (const id of shown) serve(id) } })
