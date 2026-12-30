/** Looks at the real app at the size of a phone and of a desktop window, on its in-memory workspace, and measures what the
 * screens do with their room: whether heads and bars are thin rows that hold what stands in them, how many words there
 * are to read, and how much of a talk belongs to its messages (budgets.ts).
 *
 *   npm run space:check                      English on a phone and a desktop, German and Arabic on a small phone
 *   npm run space:check -- --pictures DIR    keeps a picture of every screen as well
 *
 * It needs an installed Chrome, Edge or Chromium (or its path in SPACE_BROWSER), so it is no part of the fast check. */
import react from '@vitejs/plugin-react'
import { createServer, type Server } from 'node:http'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { build } from 'vite'
import { openBrowser, type Tab } from './browser.ts'
import { faultsOf, type Measured } from './budgets.ts'

const VIEWS = [
  { locale: 'english', size: 'phone', width: 390, height: 844 },
  { locale: 'english', size: 'desktop', width: 1280, height: 860 },
  { locale: 'german', size: 'phone', width: 360, height: 780 },
  { locale: 'arabic', size: 'phone', width: 360, height: 780 },
] as const
const WAYS = { 'talk by voice': 'said', 'talk by typing': 'typed', 'talk by building': 'built', 'talk by picking': 'picked' } as const
const VILLAGE = 'villages=levant-hills&tiers=welcome:1,plaza:1,shop:1,home:1,cafe:1&coins=140&words=many'
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' }

const LOOK = `(() => {
  // The room that a finger needs around a key reaches over what stands beside it, and hides nothing.
  const clear = (key, y) => {
    const { backgroundColor, backgroundImage, backgroundClip, paddingTop, paddingBottom } = getComputedStyle(key), { top, bottom } = key.getBoundingClientRect()
    return backgroundImage === 'none' && (/^(transparent|rgba\\(.*, 0\\))$/.test(backgroundColor) || backgroundClip === 'content-box' && (y < top + parseFloat(paddingTop) || y > bottom - parseFloat(paddingBottom)))
  }
  // In the window, and not behind something else.
  const seen = e => {
    const { left, right, top, bottom } = e.getBoundingClientRect(), [x0, x1, y0, y1] = [Math.max(0, left), Math.min(innerWidth, right), Math.max(0, top), Math.min(innerHeight, bottom)]
    if (x1 - x0 < 2 || y1 - y0 < 2 || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false
    if (getComputedStyle(e).pointerEvents === 'none') return !e.closest('[inert]')
    const y = (y0 + y1) / 2, hit = document.elementsFromPoint((x0 + x1) / 2, y).find(over => e.contains(over) || over.contains(e) || !over.matches('button') || !clear(over, y))
    return Boolean(hit) && (e.contains(hit) || hit.contains(e))
  }
  const on = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body
  const inner = e => { const { paddingTop, paddingBottom } = getComputedStyle(e); return Math.round(e.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)) }
  // By how much the parts of a row stick out of it, at either end.
  const over = e => { const { left, right } = e.getBoundingClientRect(); return Math.round(Math.max(0, ...[...e.children].filter(part => getComputedStyle(part).position !== 'absolute').map(part => part.getBoundingClientRect()).filter(r => r.width > 1).map(r => Math.max(left - r.left, r.right - right)))) }
  const rows = [...on.querySelectorAll('.one-row')].filter(seen).map(e => ({ name: [...e.classList].find(name => name !== 'one-row') ?? e.parentElement.className, height: inner(e), over: over(e) }))
  // What is scrolled may be cut off at the edge. Everything else that can be pressed has to be free from end to end.
  const scrolled = e => { for (let at = e.parentElement; at; at = at.parentElement) if (/auto|scroll/.test(getComputedStyle(at).overflow) && (at.scrollWidth > at.clientWidth + 1 || at.scrollHeight > at.clientHeight + 1)) return true; return false }
  const free = (e, x, y) => { const hit = document.elementFromPoint(x, y); return Boolean(hit) && (e.contains(hit) || hit.contains(e)) }
  // The names on a map stand where the places are, whatever is in front of them.
  const covered = [...on.querySelectorAll('button, select, input')].filter(e => seen(e) && !scrolled(e) && !e.closest('.town-labels, .overland-tags')).filter(e => {
    const { left, right, top, bottom } = e.getBoundingClientRect(), y = (top + bottom) / 2, edge = Math.min(6, (right - left) / 4)
    return !free(e, left + edge, y) || !free(e, right - edge, y)
  }).map(e => e.getAttribute('aria-label') ?? e.innerText.trim().replace(/\\s+/g, ' ').slice(0, 30) ?? e.className)
  // A box holds its text when no line of it goes over the edge. What scrolls, or ends in dots, is meant to be longer.
  // Letters have air above and below them, in some scripts more than half their size, which may stand out.
  const outside = (e, text) => {
    const air = 0.7 * parseFloat(getComputedStyle(e).fontSize)
    for (let at = e; at && at !== on; at = at.parentElement) {
      const style = getComputedStyle(at)
      if (style.display === 'inline') continue
      if (/auto|scroll/.test(style.overflow) || style.webkitLineClamp !== 'none') return false
      const edge = at.getBoundingClientRect()
      if (style.overflow !== 'visible' || parseFloat(style.borderTopWidth) > 0 || style.boxShadow !== 'none' || !/^(transparent|rgba\\(.*, 0\\))$/.test(style.backgroundColor))
        return Math.max(edge.top - text.top, text.bottom - edge.bottom, style.textOverflow === 'ellipsis' ? 0 : Math.max(edge.left - text.left, text.right - edge.right)) > air
      if (/absolute|fixed/.test(style.position)) return false
    }
    return false
  }
  let words = 0
  const broken = [], outOfBox = [], range = document.createRange()
  for (const walk = document.createTreeWalker(on, NodeFilter.SHOW_TEXT); walk.nextNode();) {
    const { data, parentElement: e } = walk.currentNode
    if (!data.trim() || !seen(e) || e.closest('[aria-hidden=true], .sr-only, option')) continue
    // The number of a version and the time of day are one thing to read, whatever stands between their figures. A word with
    // marks on its letters is one word.
    words += (data.match(/[\\p{L}\\p{M}\\p{N}]+(?:[.:]\\p{N}+)*(?:-[\\p{L}\\p{M}]+)?/gu) ?? []).length
    for (const { 0: word, index } of data.matchAll(/[\\p{L}\\p{M}\\p{N}]{2,}/gu)) {
      // Where there are no spaces between words, a line may end anywhere.
      if (/[\\p{Ideographic}\\p{Script=Hiragana}\\p{Script=Katakana}]/u.test(word)) continue
      range.setStart(walk.currentNode, index); range.setEnd(walk.currentNode, index + word.length)
      if (new Set([...range.getClientRects()].filter(r => r.width > 1).map(r => Math.round(r.top))).size > 1) broken.push(word)
    }
    range.selectNodeContents(walk.currentNode)
    if (outside(e, range.getBoundingClientRect())) outOfBox.push(data.trim().slice(0, 40))
  }
  // Rows of words and of lines are there as a whole or not at all, and none of them lies over another.
  const lying = [...on.querySelectorAll('.whole-rows')].filter(seen).flatMap(list => {
    const edge = list.getBoundingClientRect(), parts = [...list.querySelectorAll('[data-tile], .pick-line, .answer-ideas > li, .talk-lines > li, .build-goals > button')].filter(e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map(e => ({ e, r: e.getBoundingClientRect() }))
    return parts.filter(({ r }, nth) => r.top < edge.top - 1 || r.bottom > edge.bottom + 1 || parts.some(({ r: other }, at) => at < nth && Math.min(r.right, other.right) - Math.max(r.left, other.left) > 1 && Math.min(r.bottom, other.bottom) - Math.max(r.top, other.top) > 1)).map(({ e }) => e.innerText.trim().replace(/\\s+/g, ' ').slice(0, 30))
  })
  // The lines somebody picks from are all of one size, and so are their boxes.
  const uneven = [...new Set([...on.querySelectorAll('.pick-line')].map(e => { const text = [...e.querySelectorAll('[data-speech-source]')].map(part => getComputedStyle(part).fontSize); return [...new Set(text), Math.round(e.getBoundingClientRect().height)].join(' ') }))]
  const talk = document.querySelector('.conversation-holder.visiting'), stream = talk?.querySelector('.stream'), recorder = (talk ?? document.querySelector('.gym'))?.querySelector('.voice-grid'), face = recorder?.querySelector('.voice-face').getBoundingClientRect()
  return { rows, covered, broken, outOfBox, cut: lying, uneven: uneven.length > 1 ? uneven : [], words, picture: face ? { height: face.height, share: face.width / recorder.getBoundingClientRect().width } : null, messages: stream ? stream.getBoundingClientRect().height / talk.getBoundingClientRect().height : null, over: document.documentElement.scrollWidth - innerWidth }
})()`

/** Goes from screen to screen as somebody would, and hands each one over. */
async function walk(tab: Tab, address: string, locale: string, take: (screen: string) => Promise<void>): Promise<void> {
  // Every screen as somebody finds it who comes there for the first time.
  const open = async (query: string) => {
    await tab.run('location.origin === "null" || localStorage.clear()')
    await tab.go(`${address}/tools/app-preview.html?pace=150&still&language=arabic&locale=${locale}&${query}`)
  }
  const press = (selector: string) => tab.run(`document.querySelector(${JSON.stringify(selector)})?.click()`)
  await open('beginning')
  await tab.until('document.querySelector(".opening-begin:not(:disabled)")', 'the first screen of somebody new')
  await tab.sleep(800)
  await take('title')
  await open(`title&${VILLAGE}`)
  await tab.until('document.querySelector(".overland-welcome .opening-begin")', 'the start of somebody who is back')
  await tab.sleep(1500)
  await take('start')
  await press('.layers-control > button')
  await tab.until('document.querySelector(".layers-panel")', 'the layers')
  await tab.sleep(900)
  await take('layers')
  await open('')
  await tab.until('document.querySelector(".overland-root canvas") && document.querySelector(".beginnings li button")', 'the map')
  await tab.sleep(1500)
  await take('map')
  /** Opens the list of the languages, which has the keys for how many of them the maps show. */
  const list = async (among: 'first' | 'last') => {
    await press('.overland-switches .icon')
    await tab.until('document.querySelector(".atlas .among-keys")', 'the keys for the languages')
    await press(`.among-keys > :${among}-child`)
  }
  await list('last')
  await press('.atlas-close')
  await tab.sleep(900)
  await take('languages on the globe')
  await press('.overland-zoom .world-button:nth-of-type(4)')
  await tab.until('document.querySelector(".flat-page .flat-row button")', 'the flat map')
  await tab.sleep(900)
  await take('flat map')
  await press('.flat-head > .world-button')
  await tab.sleep(300)
  await list('first')
  await press('.atlas-close')
  await tab.sleep(300)
  await press('.beginnings li button')
  await tab.until('document.querySelector(".overland-card")', 'the card of a place')
  await tab.sleep(1500)
  await take('place')
  await press('.overland-card .overland-close')
  await tab.sleep(300)
  await list('last')
  await tab.until('document.querySelector(".atlas-row")', 'the languages')
  await tab.sleep(500)
  await take('languages')
  await press('.atlas-row')
  await tab.sleep(1200)
  await take('language')
  for (const [screen, way] of Object.entries(WAYS)) {
    // The longest name that a level has stands in the head of the talk.
    await open(`${VILLAGE}&way=${way}&stands=2,1`)
    await tab.until('document.querySelector(".dialogue-choices .primary")', 'the card of somebody')
    await tab.sleep(500)
    if (way === 'said') await take('card')
    await press('.dialogue-choices .primary')
    await tab.until('document.querySelector(".talk-top")', 'the talk')
    await tab.sleep(1800)
    await take(screen)
    if (way !== 'said') continue
    await press('.voice-pad')
    await tab.until('document.querySelector(".voice-face .inspection-spectrogram")', 'the picture of what is said')
    await tab.sleep(1500)
    await take('talk while recording')
    await press('.talk-tools .info-tip > button')
    await tab.until('document.querySelector(".pace-quick-more")', 'the quick difficulty popover')
    await tab.sleep(200)
    await press('.pace-quick-more')
    await tab.until('document.querySelector(".pace-side canvas")', 'the difficulty')
    await tab.sleep(600)
    await take('difficulty')
  }
  // Whoever begins has the most to say with, once they ask for it.
  await open(`${VILLAGE}&way=said&stands=0,0&level=absolute_zero`)
  await tab.until('document.querySelector(".dialogue-choices .primary")', 'the card of somebody')
  await tab.sleep(300)
  await press('.dialogue-choices .primary')
  await tab.until('document.querySelector(".ideas-key")', 'the key for ideas')
  await tab.sleep(900)
  await press('.ideas-key')
  await tab.until('document.querySelector(".composer-ideas .answer-idea") && document.querySelector(".composer-ideas .talk-line")', 'what could be said')
  await tab.sleep(300)
  await take('talk with ideas')
  await open(VILLAGE)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await tab.sleep(1200)
  await press('.scene-panel-close')
  await tab.sleep(400)
  await take('town')
  await press('.town-purse')
  await tab.sleep(500)
  await take('bag')
  await press('.scene-panel .world-link')
  await tab.sleep(500)
  await take('rules')
  await press('.scene-panel-close')
  /** Into the gym, to one of the things there. */
  const gym = async (station: number, more = '') => {
    await open(`${VILLAGE}&instead=gym&take=0.7&equipment=bag,speed_bag${more}`)
    await tab.until('document.querySelector(".town-hud")', 'the village')
    await tab.sleep(1200)
    await press('.scene-panel-close')
    await tab.run(`document.querySelector('.town-pin.place button[data-role=gym]').click()`)
    await tab.until('document.querySelector(".gym-hall .primary:not(:disabled)")', 'the gym')
    await press(`.gym-station:nth-child(${station})`)
    await tab.until('document.querySelector(".gym-hall .primary:not(:disabled)")', 'what one does there')
    await tab.sleep(700)
  }
  await gym(1)
  await take('gym')
  await press('.gym-hall .primary')
  await tab.until('document.querySelector(".gym-match .timed-word")', 'a line to lift')
  await tab.sleep(300)
  await press('.voice-pad')
  await tab.until('document.querySelector(".gym .live-recording")', 'the picture of what is said')
  await take('gym while recording')
  await tab.until('document.querySelectorAll(".gym-match .timed-words").length === 2 && document.querySelector(".gym-next:not(:disabled)")', 'what came of it')
  await tab.sleep(1200)
  await take('gym after a take')
  /** Goes on as soon as there is something to go on from. */
  const onward = async (end: string, what: string) => {
    await tab.run(`window.goOn = setInterval(() => document.querySelector('.gym-next:not(:disabled)')?.click(), 120)`)
    // A round takes as long as somebody speaks in it.
    await tab.until(end, what, 120)
    await tab.run('clearInterval(window.goOn)')
    await tab.sleep(600)
  }
  await onward('document.querySelector(".gym-result")', 'the end of a round')
  await take('gym at the end')
  await gym(2)
  await take('punching bag')
  await press('.gym-hall .primary')
  await tab.until('document.querySelector(".ring-cards")', 'the lines on the punches')
  await onward('document.querySelector(".ring-call")', 'the first numbers')
  await tab.until('document.querySelector(".gym-score") && document.querySelector(".gym-next:not(:disabled)")', 'what landed')
  await tab.sleep(1200)
  await take('bag after a combination')
  await gym(3)
  await take('speed bag')
  await press('.gym-hall .primary')
  await tab.until('document.querySelector(".speed-now strong")', 'a word')
  await tab.sleep(400)
  await take('speed bag while recording')
  // Long orders, with everything there to read.
  await open(`${VILLAGE}&step=6`)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await tab.sleep(1200)
  await press('.scene-panel-close')
  await tab.run(`document.querySelector('.town-pin.place button[data-role=cafe]').click()`)
  await tab.until('document.querySelector(".room-bar .primary")', 'the room of the café')
  await press('.room-bar .primary')
  await tab.until('document.querySelector(".cafe-door .primary:not(:disabled)")', 'the counter')
  await tab.sleep(600)
  await take('café')
  await press('.cafe-door .primary')
  await tab.until('document.querySelector(".cafe-bubble")', 'a guest')
  await press('.cafe-keys > button')
  await tab.sleep(900)
  await take('café with a guest')
  await tab.until('document.querySelector(".cafe-keys > button:nth-of-type(2):not(:disabled)")', 'an order to say back')
  await press('.cafe-keys > button:nth-of-type(2)')
  await tab.until('document.querySelector(".cafe .live-recording")', 'the picture of what is said')
  await tab.sleep(300)
  await take('café while recording')
  await tab.run(`window.goOn = setInterval(() => {
    if (document.querySelector('.cafe-says')) return
    const more = document.querySelector('.cafe-many') || !document.querySelector('.cafe-bubble[data-mood=waiting]') ? [] : window.wanted() ?? []
    for (const { good, count } of more) for (let nth = 0; nth < count; nth++) document.querySelector('.cafe-good[data-good="' + good + '"]')?.click()
    document.querySelector('.cafe-keys .primary:not(:disabled)')?.click()
  }, 200)`)
  await tab.until('document.querySelector(".cafe-result")', 'the end of a shift')
  await tab.run('clearInterval(window.goOn)')
  await tab.sleep(600)
  await take('café at the end')
  await open(VILLAGE)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await tab.sleep(600)
  for (const [screen, place] of Object.entries({ chat: 'chat', practice: 'practice', progress: 'skills' })) {
    await press(`.destination[data-place=${place}]`)
    await tab.sleep(1200)
    // What is told once, and then the page itself.
    if (await tab.run('Boolean(document.querySelector("dialog[open]"))')) {
      await take(`${screen} at first`)
      await tab.run('document.querySelector("dialog[open]").requestClose()')
      await tab.sleep(500)
    }
    await take(screen)
  }
  // The same ideas where there is no village around them. No other row of keys has as much in it.
  await open(VILLAGE)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await press('.destination[data-place=chat]')
  await tab.until('document.querySelector(".start-conversation-button:not(:disabled)")', 'the beginning of a chat')
  await press('.start-conversation-button')
  await tab.until('document.querySelector(".ideas-key")', 'the key for ideas in a chat')
  await press('.ideas-key')
  await tab.until('document.querySelector(".composer-ideas .answer-idea")', 'answers to repeat in a chat')
  await tab.sleep(500)
  await take('chat with ideas')
  await open(`${VILLAGE}&cards`)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await press('.destination[data-place=practice]')
  await tab.until('document.querySelector(".drill-card-position")', 'a card')
  await tab.sleep(900)
  await take('practice with cards')
  await tab.run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ',', code: 'Comma', ctrlKey: true, bubbles: true }))`)
  await tab.until('document.querySelector(".settings-modal")', 'the settings')
  await tab.sleep(500)
  await take('settings')
}

const { values } = parseArgs({ options: { pictures: { type: 'string' } } })
const ui = resolve(import.meta.dirname, '../..'), bundle = mkdtempSync(join(tmpdir(), 'skellyspeak-space-app-'))
await build({ root: ui, base: './', configFile: false, plugins: [react()], logLevel: 'error', build: { target: 'es2022', outDir: bundle, emptyOutDir: true, minify: false, chunkSizeWarningLimit: 9000, rollupOptions: { input: join(ui, 'tools/app-preview.html') } } })
/** The app at an address of its own, so that no other view shares what it keeps in the browser. */
async function serve(): Promise<Server> {
  const server = createServer((asked, answer) => {
    const file = join(bundle, decodeURIComponent(new URL(asked.url ?? '/', 'http://localhost').pathname))
    try { answer.setHeader('content-type', TYPES[file.split('.').at(-1) ?? ''] ?? 'application/octet-stream'); answer.end(readFileSync(file)) }
    catch { answer.statusCode = 404; answer.end() }
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  return server
}
const servers = await Promise.all(VIEWS.map(serve)), browser = await openBrowser()
if (values.pictures) mkdirSync(values.pictures, { recursive: true })
let faults = 0
try {
  await Promise.all(VIEWS.map(async ({ locale, size, width, height }, nth) => {
    const tab = await browser.tab(), lines: string[] = []
    const keep = async (name: string) => { if (values.pictures) writeFileSync(join(values.pictures, `${locale}-${width}-${name.replaceAll(' ', '-')}.png`), await tab.picture()) }
    await tab.size(width, height, size === 'phone')
    await walk(tab, `http://127.0.0.1:${(servers[nth].address() as AddressInfo).port}`, locale, async screen => {
      const missing = await tab.run<string[]>('[...unanswered]')
      if (missing.length) throw new Error(`The preview has no answer to ${missing.join(', ')}, so ${screen} is not what somebody sees (ui/tests/fixtures).`)
      const seen = await tab.run<Measured>(LOOK), found = faultsOf(screen, size, seen, locale === 'english')
      faults += found.length
      lines.push(`  ${found.length ? '✖' : '✔'} ${screen}: ${seen.words} words${seen.messages === null ? '' : `, messages ${Math.round(seen.messages * 100)} %`}`, ...found.map(one => `      ${one}`))
      await keep(screen)
    }).catch(async error => { await keep('stuck'); throw error })
    console.log([`${locale}, ${width} × ${height}`, ...lines].join('\n'))
  }))
} finally {
  await browser.close()
  for (const server of servers) server.close()
  rmSync(bundle, { recursive: true, force: true })
}
if (faults) { console.error(`\n${faults} faults. Take something out of the screen, or let a row scroll (ui/README.md, "Space").`); process.exitCode = 1 }
