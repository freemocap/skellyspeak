/** Goes from the globe down to the map, into a village and back, in the real app on its in-memory workspace, and looks how
 * much memory the drawn world has at each of them: counted from outside, and as the app says itself (`countsFor()`).
 *
 *   npm run memory:check
 *
 * It needs an installed Chrome, Edge or Chromium (or its path in SPACE_BROWSER), so it is no part of the fast check. */
import react from '@vitejs/plugin-react'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { openBrowser, type Tab } from '../space/browser.ts'

const VIEWS = { desktop: { width: 1280, height: 860, ratio: 1 }, phone: { width: 412, height: 900, ratio: 3 } } as const
type Size = keyof typeof VIEWS
/** How many megabytes all canvases may have, and everything together that the app counts for the drawn world. Measured on
 * 27 December 2026, with a little room. A budget gets smaller. It grows only when somebody has agreed to it. */
const BUDGETS: Record<string, Record<Size, { canvases: number; counted: number }>> = {
  globe: { desktop: { canvases: 8, counted: 76 }, phone: { canvases: 9, counted: 78 } },
  map: { desktop: { canvases: 16, counted: 84 }, phone: { canvases: 16, counted: 84 } },
  village: { desktop: { canvases: 32, counted: 48 }, phone: { canvases: 32, counted: 48 } },
  'globe again': { desktop: { canvases: 20, counted: 92 }, phone: { canvases: 20, counted: 92 } },
}
/** What belongs to the drawn world among all that the app counts. */
const DRAWN = /^(globe|map|village|sprites|languages|opening)/
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2' }

const COUNT = `(() => { const made = [], create = Document.prototype.createElement; Document.prototype.createElement = function (name, ...rest) { const element = create.call(this, name, ...rest); if (String(name).toLowerCase() === 'canvas') made.push(new WeakRef(element)); return element }; window.canvases = () => made.flatMap(one => one.deref() ?? []).map(({ width, height }) => width * height * 4) })()`
/** The engine of the map, which moves the view where the check wants it. Nothing keeps it afterwards. */
const map = (what: string) => `(() => { const root = document.querySelector('.overland-root'); if (!root) return false; let at = root[Object.keys(root).find(key => key.startsWith('__reactFiber$'))]; while (typeof at.type !== 'function') at = at.return; for (let hook = at.memoizedState; hook; hook = hook.next) { const engine = hook.memoizedState?.current; if (engine?.flyTo) { const world = at.memoizedProps.world, base = Math.max(1, Math.ceil(document.querySelector('.overland-canvas').width / 992), Math.ceil(document.querySelector('.overland-canvas').height / 768)) * 16; ${what}; return true } } return false })()`

const mb = (bytes: number) => bytes / 1048576
const faults: string[] = []

async function walk(tab: Tab, address: string, size: Size): Promise<void> {
  const look = async (scene: string) => {
    await tab.sleep(3500)
    await tab.tidy()
    // The browser tells who counts sprites a moment after it has let go of them.
    await tab.sleep(300)
    const canvases = await tab.run<number[]>('window.canvases()'), counted = (await tab.run<{ name: string; bytes: number }[]>('window.resources()')).filter(({ name }) => DRAWN.test(name))
    const drawn = mb(canvases.reduce((sum, bytes) => sum + bytes, 0)), known = mb(counted.reduce((sum, { bytes }) => sum + bytes, 0)), budget = BUDGETS[scene][size]
    console.log(`  ${size}, ${scene}: ${canvases.filter(Boolean).length} canvases with ${drawn.toFixed(1)} MB (${budget.canvases} at most), counted by the app ${known.toFixed(1)} MB (${budget.counted} at most)\n      ${counted.filter(({ bytes }) => bytes > 50_000).map(({ name, bytes }) => `${name} ${mb(bytes).toFixed(1)}`).join(', ')}`)
    if (drawn > budget.canvases) faults.push(`${size}, ${scene}: canvases have ${drawn.toFixed(1)} MB, ${budget.canvases} at most`)
    if (known > budget.counted) faults.push(`${size}, ${scene}: the app counts ${known.toFixed(1)} MB, ${budget.counted} at most`)
  }
  await tab.size(VIEWS[size].width, VIEWS[size].height, size === 'phone', VIEWS[size].ratio)
  await tab.before(COUNT)
  await tab.go(`${address}/tools/app-preview.html?language=spanish&title&villages=oaxaca-valley`)
  const down = () => tab.until(map(''), 'the globe')
  await down()
  await look('globe')
  await tab.run(map('engine.flyTo({ lat: 17, lon: -96.7 }, base * 1.5)'))
  await tab.sleep(2500)
  await look('map')
  await tab.run(map(`engine.goIn(world.get('oaxaca-valley'))`))
  await tab.until('document.querySelector(".town-map:not(:disabled)")', 'the village')
  await look('village')
  await tab.run('document.querySelector(".town-map").click()')
  await down()
  await tab.run(map('engine.flyGlobe()'))
  await tab.sleep(3000)
  await look('globe again')
}

const ui = resolve(import.meta.dirname, '../..'), bundle = mkdtempSync(join(tmpdir(), 'skellyspeak-memory-app-'))
await build({ root: ui, base: './', configFile: false, plugins: [react()], logLevel: 'error', build: { target: 'es2022', outDir: bundle, emptyOutDir: true, minify: false, chunkSizeWarningLimit: 9000, rollupOptions: { input: join(ui, 'tools/app-preview.html') } } })
const server = createServer((asked, answer) => {
  const file = join(bundle, decodeURIComponent(new URL(asked.url ?? '/', 'http://localhost').pathname))
  try { answer.setHeader('content-type', TYPES[file.split('.').at(-1) ?? ''] ?? 'application/octet-stream'); answer.end(readFileSync(file)) } catch { answer.statusCode = 404; answer.end() }
})
await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
const browser = await openBrowser()
try { for (const size of Object.keys(VIEWS) as Size[]) await walk(await browser.tab(), `http://127.0.0.1:${(server.address() as AddressInfo).port}`, size) } finally {
  await browser.close()
  server.close()
  rmSync(bundle, { recursive: true, force: true })
}
if (faults.length) { console.error(`\n${faults.join('\n')}\nLet go of something (ui/README.md, "Globe and village").`); process.exitCode = 1 }
