// A throwaway: every language on the planned map, how far it is supported, and what is known about it. See README.md.
import { picture, sign } from '../../answering-without-a-microphone/sketch-source/art'
import { toCanvas } from '../../../../../ui/src/features/world/art/canvas'
import { BY_CODE, DATA, LANGUAGES, LEVELS, bySupport, levelOf, people, type Language, type Level } from './data'
import { heardAt, labels, paintPlace, paintWorld, type Colors } from './map'
import { described, different, many, short, supports } from './words'

type Sort = 'support' | 'people' | 'name'
const state = { language: null as string | null, sort: 'support' as Sort, level: null as Level | null, query: '', colors: 'languages' as Colors }
const $ = <T extends HTMLElement = HTMLElement>(query: string) => document.querySelector<T>(query)!
function el<K extends keyof HTMLElementTagNameMap>(kind: K, className = '', ...inside: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(kind)
  if (className) node.className = className
  node.append(...inside.filter(one => one !== null))
  return node
}
function button(className: string, press: () => void, ...inside: (Node | string | null)[]) {
  const node = el('button', className, ...inside); node.type = 'button'; node.addEventListener('click', press); return node
}
const theirs = <T extends HTMLElement>(node: T, one: Language): T => { node.lang = one.code; node.dir = 'auto'; return node }
const link = (href: string, ...inside: (Node | string)[]) => { const node = el('a', '', ...inside); node.href = href; node.target = '_blank'; node.rel = 'noreferrer'; return node }
const section = (title: string, ...inside: (Node | string | null)[]) => el('section', '', el('h2', '', title), ...inside)

// ── The list ───────────────────────────────────────────────────────────────
/** The three small signs of a row are drawn once and used as backgrounds: a thousand canvases would be slow. */
for (const name of ['mic', 'voice', 'pen']) document.documentElement.style.setProperty(`--sign-${name}`, `url(${toCanvas(sign(name)).toDataURL()})`)
const three = (one: Language) => {
  const found = supports(one), node = el('span', 'three', ...found.map(({ sign: name, state: how }) => { const spot = el('i'); spot.dataset.sign = name; spot.dataset.state = how; return spot }))
  node.setAttribute('role', 'img'); node.setAttribute('aria-label', found.map(({ about, state: how }) => `${about}: ${how === 'yes' ? 'yes' : how === 'half' ? 'poorly' : 'no'}`).join(', '))
  return node
}
const first = (text: string) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)][0].segment
const badge = (one: Language) => { const node = theirs(el('span', 'badge', first(one.own)), one); node.setAttribute('aria-hidden', 'true'); return node }
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
const sought = new Map(LANGUAGES.map(one => [one.code, plain([one.name, one.own, one.code, one.family[0] ?? '', ...Object.values(one.names)].join(' '))]))
function row(one: Language): HTMLElement {
  const press = button('row', () => open(one.code), badge(one), el('span', 'names', theirs(el('b', '', one.own), one), el('small', '', people(one) ? `${one.name} · ${short(people(one))}` : one.name)), three(one))
  press.dataset.code = one.code
  return press
}
function list(): void {
  const query = plain(state.query.trim()), shown = LANGUAGES.filter(one => (!state.level || one.level === state.level) && (!query || sought.get(one.code)!.includes(query)))
  const order = { support: bySupport, people: (a: Language, b: Language) => people(b) - people(a), name: (a: Language, b: Language) => a.name.localeCompare(b.name) }[state.sort]
  shown.sort(order)
  const parts: Node[] = []
  if (state.sort === 'support') for (const level of LEVELS) { const own = shown.filter(one => one.level === level.id); if (own.length) parts.push(heading(level.id, own.length), ...shelves(own)) } else parts.push(...shown.map(row))
  $('.rows').replaceChildren(...(parts.length ? parts : [el('p', 'nothing', 'No language is called that.')]))
  $('.rows').scrollTop = 0; $('.book').toggleAttribute('data-finding', query !== '')
  $('.only').hidden = !state.level
  if (state.level) $('.only').replaceChildren(swatch(state.level), `Only: ${levelOf(state.level).name}`, el('b', '', '×'))
  for (const press of document.querySelectorAll<HTMLElement>('[data-sort]')) press.setAttribute('aria-pressed', String(press.dataset.sort === state.sort))
  mark()
}
/** What the app teaches comes first, and is told apart from what it could teach. */
function shelves(own: Language[]): Node[] {
  const here = own.filter(one => one.app), rest = own.filter(one => !one.app)
  return here.length ? [el('h4', '', 'In the app'), ...here.map(row), ...(rest.length ? [el('h4', '', 'Not in the app yet'), ...rest.map(row)] : [])] : rest.map(row)
}
const swatch = (level: Level) => { const node = el('i', 'swatch'); node.dataset.level = level; return node }
const heading = (level: Level, amount: number) => el('h3', '', swatch(level), levelOf(level).name, el('span', '', String(amount)))
function mark(): void { for (const node of document.querySelectorAll<HTMLElement>('.row')) if (node.dataset.code === state.language) node.setAttribute('aria-current', 'true'); else node.removeAttribute('aria-current') }

// ── What is seen before a language is chosen ───────────────────────────────
function overview(): Node[] {
  const canvas = el('canvas', 'world'), tip = el('p', 'tip'), names = el('div', 'names-on'), stage = el('div', 'stage', canvas, names, tip)
  const turns = ([['languages', 'Languages'], ['support', 'Support']] as const).map(([id, name]) => { const press = button('world-button', () => { state.colors = id; if (id === 'languages' && state.level) { state.level = null; list(); marks() } paint() }, name); press.dataset.colors = id; return press })
  const paint = () => {
    paintWorld(canvas, state.colors, state.level)
    for (const press of turns) press.setAttribute('aria-pressed', String(press.dataset.colors === state.colors))
    names.replaceChildren(...(state.colors === 'languages' ? labels(canvas.clientWidth || 760).map(({ one, x, y, size }) => { const name = theirs(el('span', '', one.own.split(' · ')[0]), one); name.style.cssText = `left:${x * 100}%;top:${y * 100}%;font-size:${size}px`; return name }) : []))
    canvas.setAttribute('aria-label', state.colors === 'languages' ? 'The land of the world, with a color for every language. The list has their names.' : 'The land of the world. The brighter it is, the better the language is supported that is spoken there. The list has the same in words.')
  }
  canvas.setAttribute('role', 'img')
  const under = (event: PointerEvent | MouseEvent) => { const box = canvas.getBoundingClientRect(); return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height, box } }
  canvas.addEventListener('pointermove', event => {
    const { x, y, box } = under(event), heard = heardAt(x, y)
    tip.hidden = heard.length === 0; canvas.style.cursor = heard.length ? 'pointer' : ''
    if (!heard.length) return
    tip.replaceChildren(...heard.map(one => el('span', '', swatch(one.level), one.name)))
    tip.style.left = `${Math.min(x * box.width + 14, box.width - tip.offsetWidth - 4)}px`; tip.style.top = `${Math.min(y * box.height + 16, box.height - tip.offsetHeight - 2)}px`
  })
  canvas.addEventListener('pointerleave', () => { tip.hidden = true })
  canvas.addEventListener('click', event => { const { x, y } = under(event), [one] = heardAt(x, y); if (one) open(one.code) })
  tip.hidden = true; repaint = paint; requestAnimationFrame(paint)
  const next = LANGUAGES.filter(one => one.level === 'full' && !one.app).sort(bySupport)
  const share = DATA.land_share
  return [
    el('h1', '', `${LANGUAGES.length} languages`),
    el('div', 'color-by', el('span', '', 'Color the map by'), ...turns), stage,
    el('ul', 'levels', ...LEVELS.map(({ id, name, means }) => {
      const own = LANGUAGES.filter(one => one.level === id), press = button('level', () => { state.level = state.level === id ? null : id; state.colors = 'support'; list(); paint(); marks(); if (state.level && narrow.matches) $('.rows').scrollIntoView({ behavior: 'smooth' }) }, swatch(id), el('span', '', el('b', '', name), el('small', '', means)), el('b', 'amount', String(own.length)))
      press.dataset.level = id
      return el('li', '', press)
    })),
    el('p', 'note', `On ${Math.round(share.full)} percent of the land at least one language with full support is spoken. On ${Math.round(share.unsupported)} percent none is supported at all.`),
    el('p', 'note', 'How far each language is supported is worked out from what the services list, and from a test of our own.'), rules(),
    section('Next in line', el('p', 'note', `${next.length} languages have full support and nothing written for them yet. These have the most speakers:`), el('p', 'kin', ...next.slice(0, 14).map(one => button('kin-one', () => open(one.code), one.name)))),
  ]
}
let repaint = () => {}
const narrow = matchMedia('(max-width: 760px)')
const marks = () => { for (const press of document.querySelectorAll<HTMLElement>('.level')) press.setAttribute('aria-pressed', String(press.dataset.level === state.level)) }
function rules(): HTMLElement {
  const node = el('details', '', el('summary', '', 'How the level is worked out'), el('dl', 'facts',
    el('dt', '', 'Hears you'), el('dd', '', 'One of the two speech recognitions the app uses lists it, and gets at least 75 of 100 words right. These are its own figures, for people who read aloud in their first language.'),
    el('dt', '', 'Speaks'), el('dd', '', 'ElevenLabs lists it for one of the two voice models the app uses.'),
    el('dt', '', 'Reads and writes'), el('dd', '', 'Google lists it for the AI that plays the villagers. Where it does not, the AI has to understand 7 of 10 sentences by speakers or translators, and to write as well as it does in the weakest listed languages.'),
    el('dt', '', 'The level'), el('dd', '', 'Without reading and writing there is no support, whatever else there is. With it, and with both of the others, support is full. With one it is partial, with none it is text only.')))
  return node
}

// ── A language's own page ──────────────────────────────────────────────────
const WAYS = [['mic', 'Say it'], ['keys', 'Type it'], ['tiles', 'Build it'], ['lines', 'Pick it']] as const
function page(one: Language): Node[] {
  const level = levelOf(one.level), found = supports(one), talks = one.level !== 'unsupported', own = theirs(el('h1', '', one.own), one)
  const place = el('canvas', 'place'), ring = el('i', 'ring'), where = el('div', 'where', place, ring), draw = () => { const small = paintPlace(place, one, 176, 88); ring.hidden = !small; if (small) { ring.style.left = `${small.x * 100}%`; ring.style.top = `${small.y * 100}%` } }; draw(); repaint = draw
  place.setAttribute('role', 'img'); place.setAttribute('aria-label', `Where ${one.name} is spoken`)
  const ways = el('ul', 'ways-open', ...WAYS.map(([icon, name], index) => { const free = talks && (index > 0 || found[0].state === 'yes'), item = el('li', '', picture(sign(icon), 2), name); if (!free) item.dataset.closed = ''; return item }))
  const facts: [string, string | Node][] = []
  if (one.speakers) facts.push(['Speakers', `${many(one.speakers[0])}${one.speakers[1] ? ` (${one.speakers[1]})` : ''}`])
  if (one.script.length) facts.push(['Written in', one.script.join(', ')])
  facts.push(['Family', one.family.length ? one.family[0] : one.glottolog ? 'On its own: no relatives are known' : 'Not known'])
  if (one.kin.length) facts.push(['Related to', el('span', 'kin', ...one.kin.map(code => BY_CODE.get(code)!).map(kin => { const press = button('kin-one', () => open(kin.code), swatch(kin.level), kin.name); return press }))])
  const book = described(one); if (book) facts.push(['Books about it', book])
  facts.push(['Wikipedia', article(one)])
  const notices = different(one, BY_CODE.get('en')!)
  return [
    el('header', 'head', badge(one), el('div', '', own, el('p', '', `${one.name} · ${one.app ? one.app.villages ? 'in the app, with villages' : 'in the app' : talks ? 'not in the app yet' : 'not in the app'}`)), el('p', 'level-is', swatch(one.level), el('span', '', el('b', '', level.name), el('small', '', level.means)))),
    el('div', 'top', wikipedia(one), where),
    section('At a glance', el('dl', 'facts', ...facts.flatMap(([name, value]) => [el('dt', '', name), el('dd', '', value)]))),
    section('What works in the app', el('ul', 'supports', ...found.map(({ sign: icon, about, state: how, says }) => { const item = el('li', '', picture(sign(icon), 2), el('span', '', el('b', '', `${about}:`), ` ${says}`)); item.dataset.state = how; return item })), talks ? el('div', 'answer-with', el('b', '', 'You answer with'), ways) : null),
    notices.length ? section('What is different from English', el('ul', 'notices', ...notices.map(text => el('li', '', text))), one.facts.as ? el('p', 'note', `Taken from ${one.facts.as}.`) : null) : null,
    one.app ? section('First phrases', el('dl', 'phrases', ...[[one.app.greeting, one.app.romanized ? `${one.app.romanized}, a greeting` : 'A greeting'], ...one.app.examples.map(([, text, meaning]) => [text, meaning])].flatMap(([text, meaning]) => [theirs(el('dt', '', text), one), el('dd', '', meaning)])), el('p', 'note', 'From the guides that are in the app.')) : null,
    el('p', 'sources', 'Speakers and scripts: ', link(`https://www.wikidata.org/wiki/${one.wikidata}`, 'Wikidata'), '. Grammar: ', link('https://wals.info', 'World Atlas of Language Structures'), ', CC BY 4.0. Family and books: ', one.glottolog ? link(`https://glottolog.org/resource/languoid/id/${one.glottolog}`, 'Glottolog') : 'Glottolog', ', CC BY 4.0.'),
  ].filter(node => node !== null)
}

// ── Wikipedia, read when the page is opened ────────────────────────────────
const TONGUES: Record<string, string> = { en: 'English', es: 'Español', ar: 'العربية', fr: 'Français', de: 'Deutsch', pt: 'Português', zh: '中文', yue: '粵語' }
let edition = 'en'
const known = new Map<string, Promise<{ text: string; parts: { line: string; anchor: string }[] }>>()
const address = (code: string, title: string) => `https://${code === 'yue' ? 'zh-yue' : code}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`
/** Every language has an article in English, so there is always one to go to. */
function found(one: Language): { code: string; title: string; there: string[] } {
  const there = Object.keys(TONGUES).filter(code => one.wikipedia[code]), code = there.includes(edition) ? edition : 'en'
  return { code, title: one.wikipedia[code], there }
}
/** The link among the standard facts. It is there without a connection as well. */
function article(one: Language): HTMLElement {
  const { code, title } = found(one), to = link(address(code, title), title), node = el('span', 'article', to, code === 'en' ? null : ` · ${TONGUES[code]}`)
  to.lang = code
  return node
}
async function read(code: string, title: string) {
  const host = `https://${code === 'yue' ? 'zh-yue' : code}.wikipedia.org`
  const words = fetch(`${host}/api/rest_v1/page/summary/${encodeURIComponent(title.replaceAll(' ', '_'))}`).then(answer => answer.ok ? answer.json() : Promise.reject(new Error(String(answer.status))))
  // The headings come from another address, which turns away whoever asks often. Without them the paragraph stands alone.
  const headings = fetch(`${host}/w/api.php?format=json&formatversion=2&origin=*&redirects=1&action=parse&prop=sections&page=${encodeURIComponent(title)}`).then(answer => answer.json()).then(found => found.parse?.sections ?? []).catch(() => [])
  const [{ extract = '' }, parts] = await Promise.all([words, headings]) as [{ extract?: string }, { line: string; anchor: string; toclevel: number; number: string }[]]
  // Headings with something below them are the ones that say something. Notes and links stand at the end and have nothing.
  return { text: extract, parts: parts.filter(part => part.toclevel === 1 && parts.some(other => other.number.startsWith(`${part.number}.`))).slice(0, 8) }
}
function wikipedia(one: Language): HTMLElement {
  const { code, title, there } = found(one), text = el('p', 'said', 'Asking Wikipedia…'), parts = el('p', 'parts')
  const key = `${code} ${title}`
  if (!known.has(key)) known.set(key, read(code, title))
  void known.get(key)!.then(({ text: words, parts: list }) => {
    text.textContent = words || 'The article has no first paragraph.'; text.lang = code; text.dir = 'auto'
    parts.replaceChildren(...list.map(({ line, anchor }) => link(`${address(code, title)}#${anchor}`, new DOMParser().parseFromString(line, 'text/html').body.textContent ?? '')))
  }).catch(() => { known.delete(key); text.textContent = 'Wikipedia does not answer just now.' })
  const node = el('section', '', text, parts, el('p', 'note', link(address(code, title), 'The whole article on Wikipedia'), ' · CC BY-SA 4.0'),
    there.length > 1 ? el('p', 'editions', ...there.map(other => { const press = button('kin-one', () => { edition = other; $('.wikipedia').replaceWith(wikipedia(one)); $('.article').replaceWith(article(one)) }, TONGUES[other]); press.lang = other; press.setAttribute('aria-pressed', String(other === code)); return press })) : null)
  node.classList.add('wikipedia')
  return node
}

// ── Going from one to the other ────────────────────────────────────────────
/** On a phone: how far down the list was, to come back to. */
let wasAt = 0
function open(code: string | null): void {
  state.language = code
  const one = code ? BY_CODE.get(code)! : null
  $('.page > div').replaceChildren(...(one ? page(one) : overview())); const from = $('.book').hasAttribute('data-open'); if (!from) wasAt = $('.book').scrollTop
  $('.page').scrollTop = 0; $('.book').toggleAttribute('data-open', Boolean(one)); $('.book').scrollTop = one ? 0 : wasAt; $('.back').hidden = !one
  mark(); if (!one) marks()
  if (one) document.querySelector(`.row[data-code="${CSS.escape(one.code)}"]`)?.scrollIntoView({ block: 'nearest' })
}
$('.search').addEventListener('input', event => { state.query = (event.target as HTMLInputElement).value; list() })
$('.search').addEventListener('keydown', event => { if (event.key === 'Enter') document.querySelector<HTMLElement>('.row')?.click(); if (event.key === 'ArrowDown') { event.preventDefault(); document.querySelector<HTMLElement>('.row')?.focus() } })
$('.rows').addEventListener('keydown', event => {
  const rows = [...document.querySelectorAll<HTMLElement>('.row')], at = rows.indexOf(document.activeElement as HTMLElement), next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[event.key]
  if (next === undefined || at < 0) return
  event.preventDefault(); if (next < 0) $('.search').focus(); else rows[Math.min(next, rows.length - 1)].focus()
})
addEventListener('keydown', event => { if (event.key === 'Escape' && state.language) { const was = state.language; open(null); document.querySelector<HTMLElement>(`.row[data-code="${CSS.escape(was)}"]`)?.focus() } })
for (const press of document.querySelectorAll<HTMLElement>('[data-sort]')) press.addEventListener('click', () => { state.sort = press.dataset.sort as Sort; list() })
$('.only').addEventListener('click', () => { state.level = null; list(); marks(); if (!state.language) repaint() })
$('.back').addEventListener('click', () => open(null))
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => repaint())
addEventListener('resize', () => repaint())
for (const [name, value] of new URLSearchParams(location.search)) if (name === 'language') state.language = BY_CODE.has(value) ? value : null; else if (name === 'sort') state.sort = value as Sort; else if (name === 'level') { state.level = value as Level; state.colors = 'support' } else if (name === 'colors') state.colors = value as Colors; else if (name === 'wikipedia') edition = value; else if (name === 'find') { state.query = value; ($('.search') as HTMLInputElement).value = value }
list(); open(state.language)
