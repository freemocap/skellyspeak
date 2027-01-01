/** Looks at the real app at the size of a phone and of a desktop window, on its in-memory workspace, and measures what the
 * screens do with their room: whether heads and bars are thin rows that hold what stands in them, how many words there
 * are to read, and how much of a talk belongs to its messages (budgets.ts).
 *
 *   npm run space:check                      English on a phone and a desktop, German and Arabic on a small phone
 *   npm run space:check -- --pictures DIR    keeps a picture of every screen as well
 *   npm run space:check -- --only garden,bag only these parts of the walk (walk.ts)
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
import { openBrowser } from './browser.ts'
import { faultsOf, type Measured } from './budgets.ts'
import { PARTS, walk } from './walk.ts'

const VIEWS = [
  { locale: 'english', size: 'phone', width: 390, height: 844 },
  { locale: 'english', size: 'desktop', width: 1280, height: 860 },
  { locale: 'german', size: 'phone', width: 360, height: 780 },
  { locale: 'arabic', size: 'phone', width: 360, height: 780 },
] as const
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' }

/** Chance is the same each time: whoever measures a screen again finds the same things on it. */
const CHANCE = `{ let nth = 0; Math.random = () => { let mixed = nth = nth + 0x6D2B79F5 | 0; mixed = Math.imul(mixed ^ mixed >>> 15, mixed | 1); mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61); return ((mixed ^ mixed >>> 14) >>> 0) / 2 ** 32 } }`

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
  // The names on a map stand where the places are, whatever is in front of them, and beetles go where they like.
  const covered = [...on.querySelectorAll('button, select, input')].filter(e => seen(e) && !scrolled(e) && !e.closest('.town-labels, .overland-tags, .bug-sign')).filter(e => {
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
  const texts = [], broken = [], outOfBox = [], range = document.createRange()
  for (const walk = document.createTreeWalker(on, NodeFilter.SHOW_TEXT); walk.nextNode();) {
    const { data, parentElement: e } = walk.currentNode
    if (!data.trim() || !seen(e) || e.closest('[aria-hidden=true], .sr-only, option')) continue
    // The number of a version and the time of day are one thing to read, whatever stands between their figures. A word with
    // marks on its letters is one word.
    const words = data.match(/[\\p{L}\\p{M}\\p{N}]+(?:[.:]\\p{N}+)*(?:-[\\p{L}\\p{M}]+)?/gu)?.length
    if (words) texts.push({ text: data.trim().replace(/\\s+/g, ' '), words })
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
  const talk = document.querySelector('.conversation-holder.visiting'), stream = talk?.querySelector('.stream'), recorder = on.querySelector('.voice-field:not([data-phase=ready])') ?? (talk ?? document.querySelector('.gym'))?.querySelector('.voice-grid'), face = recorder?.querySelector('.voice-face').getBoundingClientRect()
  return { rows, covered, broken, outOfBox, cut: lying, uneven: uneven.length > 1 ? uneven : [], words: texts.reduce((sum, { words }) => sum + words, 0), texts, picture: face ? { height: face.height, share: face.width / recorder.getBoundingClientRect().width } : null, messages: stream ? stream.getBoundingClientRect().height / talk.getBoundingClientRect().height : null, over: document.documentElement.scrollWidth - innerWidth }
})()`

const { values } = parseArgs({ options: { pictures: { type: 'string' }, only: { type: 'string' } } })
const only = values.only?.split(',') ?? Object.keys(PARTS), unknown = only.filter(part => !(part in PARTS))
if (unknown.length) throw new Error(`There is no part ${unknown.join(', ')} of the walk. These are there: ${Object.keys(PARTS).join(', ')}.`)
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
    await tab.before(CHANCE)
    await walk(tab, `http://127.0.0.1:${(servers[nth].address() as AddressInfo).port}`, locale, async screen => {
      const missing = await tab.run<string[]>('[...unanswered]')
      if (missing.length) throw new Error(`The preview has no answer to ${missing.join(', ')}, so ${screen} is not what somebody sees (ui/tests/fixtures).`)
      const seen = await tab.run<Measured>(LOOK), found = faultsOf(screen, size, seen, locale === 'english')
      faults += found.length
      lines.push(`  ${found.length ? '✖' : '✔'} ${screen}: ${seen.words} words${seen.messages === null ? '' : `, messages ${Math.round(seen.messages * 100)} %`}`, ...found.map(one => `      ${one}`))
      await keep(screen)
    }, only).catch(async error => { await keep('stuck'); throw error })
    console.log([`${locale}, ${width} × ${height}`, ...lines].join('\n'))
  }))
} finally {
  await browser.close()
  for (const server of servers) server.close()
  rmSync(bundle, { recursive: true, force: true })
}
if (faults) { console.error(`\n${faults} faults. Take something out of the screen, or let a row scroll (ui/README.md, "Space").`); process.exitCode = 1 }
