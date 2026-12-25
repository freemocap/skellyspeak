// node checks/browser.mjs <script.mjs> [width] [height] [scale]: runs a script against the sketch in a browser without a window.
mkdirSync(new URL('../out', import.meta.url), { recursive: true })
// BROWSER is another browser than Edge, BASE another address than ../ring-sketch.html.
import { mkdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const [script, w = '1280', h = '820', scale = '1'] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), 'skelly-sketch-'))
const edge = spawn(process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${dir}`, '--remote-debugging-port=0', `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms)), portFile = join(dir, 'DevToolsActivePort')
for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100)
const port = readFileSync(portFile, 'utf8').split('\n')[0], [target] = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(t => t.type === 'page'), ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise(r => { ws.onopen = r }); let id = 0; const waiting = new Map(), errors = []
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { waiting.get(m.id)(m); waiting.delete(m.id) } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text) }
const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++id, m => m.error ? no(new Error(JSON.stringify(m.error))) : ok(m.result)); ws.send(JSON.stringify({ id, method, params })) })
await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: +scale, mobile: false })
const page = {
  sleep, errors, send,
  until: async (code, ms = 9000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await page.run(code)) return Date.now() - end + ms; await sleep(40) } throw new Error('never: ' + code) },
  go: async q => { await send('Page.navigate', { url: `${process.env.BASE ?? pathToFileURL(resolve(import.meta.dirname, '../../ring-sketch.html')).href}?${q}` }); for (let i = 0; i < 100; i++) { await sleep(100); if (await page.run('!!window.toy')) return } throw new Error('not ready') },
  run: async code => { const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value },
  shot: async (name, clip) => { const r = await send('Page.captureScreenshot', { format: 'png', ...clip ? { clip: { ...clip, scale: 1 } } : {} }); writeFileSync(join(import.meta.dirname, '../out', `${name}.png`), Buffer.from(r.data, 'base64')); return Buffer.from(r.data, 'base64') },
  click: async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }) },
  frames: ms => page.run(`(async()=>{const t=[];let last=performance.now(),end=last+${ms};while(last<end){await new Promise(r=>requestAnimationFrame(r));const n=performance.now();t.push(n-last);last=n}t.sort((a,b)=>a-b);return {n:t.length,middle:+t[t.length>>1].toFixed(1),slowest:+t[t.length-1].toFixed(1)}})()`),
}
try { await (await import(pathToFileURL(resolve(script)))).default(page) } catch (e) { console.log('FAILED', e.message) } finally { if (errors.length) console.log('page errors', errors); ws.close(); edge.kill(); await sleep(300); try { rmSync(dir, { recursive: true, force: true }) } catch { /* still closing */ } }
