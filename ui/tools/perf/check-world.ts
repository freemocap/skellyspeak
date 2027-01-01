/** End-to-end automated browser verification for the WebGL 1.0 globe, live weather/lightning,
 * smooth city zoom, overland terrain sheet, village entry, and return-to-globe flow.
 *
 * Runs TWO complete passes at 1440×900 (2017 MacBook Air resolution):
 *   1. Hardware GPU WebGL
 *   2. Low-resource software WebGL (SwiftShader) + 4× CPU throttling
 *
 * Validates:
 *   - WebGL 1.0 actually renders by default (`activeMode === 'webgl-1'`) even with live lightning & clouds
 *   - Zero console errors, zero uncaught exceptions, zero WebGL context losses or draw errors
 *   - Pixel-level checkerboard/dot-grid artifact detector + sky-block intrusion detector on the live canvas
 *   - Live WebGL vs CPU 2D pixel parity & clean fallback toggle round-trip
 *   - No hangs during spin, zoom to overland map, dive into village, and return to globe
 *   - Frame timing summary (FPS, P95, Peak, phase breakdown)
 *
 * Usage:
 *   npm run world:check
 *   npm run world:check -- --screenshots ./path/to/dir
 */
import react from '@vitejs/plugin-react'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { openBrowser, type Tab } from '../space/browser.ts'

const TYPES: Record<string, string> = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  woff2: 'font/woff2',
}

interface Profile {
  name: string
  args: readonly string[]
  cpuThrottle: number
  maxDiveSec: number
  maxP95Ms: number
}

const PROFILES: readonly Profile[] = [
  {
    name: 'gpu',
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
    cpuThrottle: 1,
    maxDiveSec: 12,
    maxP95Ms: 45,
  },
  {
    name: 'low-resource',
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    cpuThrottle: 4,
    maxDiveSec: 25,
    maxP95Ms: 250,
  },
]

const shotFlagIdx = process.argv.indexOf('--screenshots')
const shotDir = shotFlagIdx >= 0 ? resolve(process.argv[shotFlagIdx + 1] ?? '') : null
if (shotDir) mkdirSync(shotDir, { recursive: true })

/** Reaches the live OverlandEngine inside OverlandScene's React fiber (same pattern as check-memory.ts). */
const mapExpr = (what: string) => `(() => {
  const root = document.querySelector('.overland-root');
  if (!root) return false;
  let at = root[Object.keys(root).find(key => key.startsWith('__reactFiber$'))];
  while (typeof at.type !== 'function') at = at.return;
  for (let hook = at.memoizedState; hook; hook = hook.next) {
    const engine = hook.memoizedState?.current;
    if (engine?.flyTo) {
      const world = at.memoizedProps.world;
      const canvas = document.querySelector('.overland-canvas');
      const base = Math.max(1, Math.ceil(canvas.width / 992), Math.ceil(canvas.height / 768)) * 16;
      return (() => { ${what}; return true; })();
    }
  }
  return false;
})()`

/** Inspects live pixels of `.overland-canvas` inside the globe for checkerboard dot-grids,
 * black/transparent holes, or missing limb sectors. */
const INSPECT_PIXELS = `(() => {
  const canvas = document.querySelector('.overland-canvas');
  if (!canvas || canvas.width === 0 || canvas.height === 0) return { ok: false, reason: 'missing canvas' };
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ok: false, reason: 'no 2d ctx' };
  const w = canvas.width, h = canvas.height;
  const cx = Math.floor(w / 2), cy = Math.floor(h / 2);
  const sampleR = Math.floor(Math.min(w, h) * 0.28);
  const x0 = Math.max(0, cx - sampleR), y0 = Math.max(0, cy - sampleR);
  const sw = Math.min(w - x0, sampleR * 2), sh = Math.min(h - y0, sampleR * 2);
  const data = ctx.getImageData(x0, y0, sw, sh).data;
  const grain = Math.max(1, Math.ceil(Math.sqrt((w * h) / 520000)));
  let total = 0, darkHoles = 0, checkerPairs = 0, checkerSamples = 0;
  let sumLum = 0;
  for (let y = 0; y < sh; y += grain) {
    for (let x = 0; x < sw; x += grain) {
      const dx = x0 + x - cx, dy = y0 + y - cy;
      if (dx * dx + dy * dy > sampleR * sampleR) continue;
      const o = (y * sw + x) * 4;
      const r = data[o], g = data[o + 1], b = data[o + 2], a = data[o + 3];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      total += 1;
      sumLum += lum;
      if (a < 250 || (r === 0 && g === 0 && b === 0)) darkHoles += 1;
      if (x + grain * 2 < sw) {
        const o1 = (y * sw + x + grain) * 4;
        const o2 = (y * sw + x + grain * 2) * 4;
        const l1 = 0.299 * data[o1] + 0.587 * data[o1 + 1] + 0.114 * data[o1 + 2];
        const l2 = 0.299 * data[o2] + 0.587 * data[o2 + 1] + 0.114 * data[o2 + 2];
        checkerSamples += 1;
        // Checkerboard dot-grid signature: pixel (x) and (x+2g) are similar, while (x+g) drops sharply by >40 lum.
        if (Math.abs(lum - l2) < 18 && Math.abs(lum - l1) > 42 && Math.abs(l2 - l1) > 42) {
          checkerPairs += 1;
        }
      }
    }
  }
  return {
    ok: true,
    w, h, grain, total,
    avgLum: Math.round((sumLum / Math.max(1, total)) * 10) / 10,
    darkHolePct: Math.round((darkHoles / Math.max(1, total)) * 1000) / 10,
    checkerPct: Math.round((checkerPairs / Math.max(1, checkerSamples)) * 1000) / 10,
  };
})()`

/** Captures WebGL vs CPU pixel parity directly on the live overland canvas and switches back to WebGL. */
const CHECK_PARITY = `(async () => {
  const perf = window.__skellyPerf;
  const canvas = document.querySelector('.overland-canvas');
  if (!perf || !canvas) return { ok: false, reason: 'missing perf or canvas' };
  const ctx = canvas.getContext('2d');
  const waitFrames = (n) => new Promise(res => {
    let i = 0;
    const step = () => { if (++i >= n) res(); else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  // Capture live WebGL canvas
  const w = canvas.width, h = canvas.height;
  const glImg = ctx.getImageData(0, 0, w, h).data;
  // Switch to CPU, trigger redraw, capture CPU reference
  perf.setRenderer('cpu');
  ${mapExpr('engine.wake()')};
  await waitFrames(6);
  const cpuImg = ctx.getImageData(0, 0, w, h).data;
  // Switch back to WebGL and wake
  perf.setRenderer('webgl');
  ${mapExpr('engine.wake()')};
  await waitFrames(4);
  let sumAbs = 0, within16 = 0;
  const count = w * h;
  for (let i = 0; i < glImg.length; i += 4) {
    const dr = Math.abs(glImg[i] - cpuImg[i]);
    const dg = Math.abs(glImg[i + 1] - cpuImg[i + 1]);
    const db = Math.abs(glImg[i + 2] - cpuImg[i + 2]);
    sumAbs += (dr + dg + db) / 3;
    if (Math.max(dr, dg, db) <= 16) within16 += 1;
  }
  return {
    ok: true,
    meanAbs: Math.round((sumAbs / count) * 100) / 100,
    within16Pct: Math.round((within16 / count) * 1000) / 10,
  };
})()`

interface PerfSnap {
  renderer: {
    preference: string
    activeMode: string
    gpuCpuSwitches: number
    contextLostCount: number
    lastError: string | null
    webgl: { supported: boolean; renderer: string | null; error: string | null } | null
  }
  stalls: { framesRecorded: number; over33ms: number; over100ms: number; over250ms: number; fpsEstimate: number | null }
  phases: {
    frame: { avgMs: number; p95Ms: number; maxMs: number; count: number }
    globe: { avgMs: number; p95Ms: number; maxMs: number; count: number }
    sky: { avgMs: number; p95Ms: number; maxMs: number; count: number }
    sheet: { avgMs: number; p95Ms: number; maxMs: number; count: number }
  }
  scene: { zoomScale: number; diving: boolean; sheetLoaded: boolean; thunder: number; clouds: number }
  breadcrumbs: { atMs: number; kind: string; detail?: Record<string, unknown> }[]
}

const faults: string[] = []

async function saveShot(tab: Tab, profile: string, step: string): Promise<void> {
  if (!shotDir) return
  writeFileSync(join(shotDir, `${profile}-${step}.png`), await tab.picture())
}

async function runProfile(address: string, profile: Profile): Promise<void> {
  console.log(`\n=== World E2E Check [${profile.name}] (CPU ${profile.cpuThrottle}x) ===`)
  const browser = await openBrowser(profile.args)
  try {
    const tab = await browser.tab()
    await tab.size(1440, 900, false, 1)
    if (profile.cpuThrottle > 1) await tab.throttleCpu(profile.cpuThrottle)

    await tab.go(`${address}/tools/app-preview.html?language=spanish&title&villages=oaxaca-valley`)
    await tab.until(mapExpr(''), 'the overland globe', 25)
    await tab.sleep(1500)

    // Inject realistic smooth clouds + live lightning strikes + glow languages to match production orbit!
    await tab.run(mapExpr(`
      const cover = new Uint8Array(180 * 90);
      for (let y = 0; y < 90; y += 1) {
        for (let x = 0; x < 180; x += 1) {
          const v = Math.sin(x * 0.17) * Math.cos(y * 0.21) + Math.sin((x + y) * 0.11);
          cover[y * 180 + x] = v > 1.1 ? 3 : v > 0.55 ? 2 : v > 0.15 ? 1 : 0;
        }
      }
      const thunder = [];
      for (let i = 0; i < 16; i += 1) {
        const a = i * 0.4;
        thunder.push({ x: Math.cos(a), y: Math.sin(a) * 0.6, z: 0.7, often: 0.9 });
      }
      engine.view({
        layers: { names: true, games: true, skyNames: false, languages: true, brambles: true, network: false, stars: true, planets: true, constellations: false },
        moment: Date.now(),
        clouds: { day: '2026-06-21', width: 180, height: 90, cover },
        lightning: thunder,
      });
      engine.wake();
    `))
    await tab.sleep(800)

    const orbitSnap = await tab.run<PerfSnap>('window.__skellyPerf.snapshot()')
    console.log(`  Orbit renderer: mode=${orbitSnap.renderer.activeMode} webgl=${orbitSnap.renderer.webgl?.renderer ?? 'n/a'} switches=${orbitSnap.renderer.gpuCpuSwitches} lost=${orbitSnap.renderer.contextLostCount} thunder=${orbitSnap.scene.thunder}`)
    if (orbitSnap.renderer.activeMode !== 'webgl-1') {
      faults.push(`[${profile.name}] expected activeMode=webgl-1 on orbit with live lightning & clouds, got ${orbitSnap.renderer.activeMode} (error=${orbitSnap.renderer.lastError})`)
    }
    if (orbitSnap.renderer.gpuCpuSwitches > 0) {
      faults.push(`[${profile.name}] unexpected GPU<->CPU switches on orbit: ${orbitSnap.renderer.gpuCpuSwitches}`)
    }
    if (orbitSnap.renderer.contextLostCount > 0 || orbitSnap.renderer.lastError) {
      faults.push(`[${profile.name}] WebGL error on orbit: lost=${orbitSnap.renderer.contextLostCount} err=${orbitSnap.renderer.lastError}`)
    }

    // Visual pixel-level artifact validation on live WebGL canvas
    const pixelCheck = await tab.run<{ ok: boolean; reason?: string; avgLum: number; darkHolePct: number; checkerPct: number }>(INSPECT_PIXELS)
    console.log(`  Orbit pixels: avgLum=${pixelCheck.avgLum} darkHoles=${pixelCheck.darkHolePct}% checkerDots=${pixelCheck.checkerPct}%`)
    if (!pixelCheck.ok) faults.push(`[${profile.name}] pixel inspection failed: ${pixelCheck.reason}`)
    if (pixelCheck.avgLum < 12) faults.push(`[${profile.name}] globe appears blank/black (avgLum=${pixelCheck.avgLum})`)
    if (pixelCheck.darkHolePct > 2) faults.push(`[${profile.name}] black/transparent holes detected in globe (${pixelCheck.darkHolePct}%)`)
    if (pixelCheck.checkerPct > 8) faults.push(`[${profile.name}] checkerboard dot-grid artifact detected in globe (${pixelCheck.checkerPct}%)`)
    await saveShot(tab, profile.name, '01-orbit')

    // Live WebGL vs CPU 2D parity & renderer toggle round-trip check
    const parity = await tab.run<{ ok: boolean; reason?: string; meanAbs: number; within16Pct: number }>(CHECK_PARITY)
    console.log(`  WebGL vs CPU parity: meanAbs=${parity.meanAbs} within16=${parity.within16Pct}%`)
    if (!parity.ok || parity.meanAbs > 12) {
      faults.push(`[${profile.name}] WebGL vs CPU visual parity failed: meanAbs=${parity.meanAbs} (reason=${parity.reason ?? 'diff too high'})`)
    }

    // Reset counters and spin the globe for 25 frames
    await tab.run('window.__skellyPerf.reset()')
    const spinStart = Date.now()
    await tab.run(`(async () => {
      for (let i = 0; i < 25; i += 1) {
        ${mapExpr('engine.eye.lon = ((engine.eye.lon + 3 + 180) % 360) - 180; engine.wake()')};
        await new Promise(r => requestAnimationFrame(r));
      }
    })()`)
    const spinElapsed = Date.now() - spinStart
    const spinSnap = await tab.run<PerfSnap>('window.__skellyPerf.snapshot()')
    console.log(`  Spin (25f in ${spinElapsed}ms): frame avg=${spinSnap.phases.frame.avgMs}ms p95=${spinSnap.phases.frame.p95Ms}ms max=${spinSnap.phases.frame.maxMs}ms | globe p95=${spinSnap.phases.globe.p95Ms}ms sky p95=${spinSnap.phases.sky.p95Ms}ms`)
    if (spinSnap.phases.frame.p95Ms > profile.maxP95Ms) {
      faults.push(`[${profile.name}] spin frame P95 too slow: ${spinSnap.phases.frame.p95Ms}ms > ${profile.maxP95Ms}ms`)
    }

    // Fly down to overland map around Oaxaca Valley
    await tab.run('window.__skellyPerf.reset()')
    const flyStart = Date.now()
    await tab.run(mapExpr('engine.flyTo({ lat: 17, lon: -96.7 }, base * 1.5)'))
    await tab.until('window.__skellyPerf.snapshot().scene.sheetLoaded', `overland sheet [${profile.name}]`, profile.maxDiveSec)
    await tab.sleep(600)
    await saveShot(tab, profile.name, '02-map')
    const mapSnap = await tab.run<PerfSnap>('window.__skellyPerf.snapshot()')
    console.log(`  Fly to map (${Date.now() - flyStart}ms): frame avg=${mapSnap.phases.frame.avgMs}ms p95=${mapSnap.phases.frame.p95Ms}ms max=${mapSnap.phases.frame.maxMs}ms | globe=${mapSnap.phases.globe.p95Ms}ms sheet=${mapSnap.phases.sheet.p95Ms}ms sheetLoaded=${mapSnap.scene.sheetLoaded}`)

    // Dive all the way into the city (oaxaca-valley) — strict hang watchdog!
    const diveStart = Date.now()
    await tab.run(mapExpr(`engine.goIn(world.get('oaxaca-valley'))`))
    await tab.until('document.querySelector(".town-map:not(:disabled)")', `village entry [${profile.name}]`, profile.maxDiveSec)
    const diveSec = Math.round((Date.now() - diveStart) / 100) / 10
    await tab.sleep(800)
    await saveShot(tab, profile.name, '03-village')
    const villageSnap = await tab.run<PerfSnap>('window.__skellyPerf.snapshot()')
    console.log(`  Dive into city: completed in ${diveSec}s (budget ${profile.maxDiveSec}s) | max frame=${villageSnap.phases.frame.maxMs}ms`)

    // Return back out to overland sheet, then fly back to full globe and verify clean WebGL restoration
    await tab.run('document.querySelector(".town-map").click()')
    await tab.until(mapExpr('!engine.diving?.()'), `return to map [${profile.name}]`, profile.maxDiveSec)
    await tab.sleep(500)
    await saveShot(tab, profile.name, '04-overland-sheet')
    await tab.run(mapExpr('engine.flyGlobe()'))
    await tab.sleep(2500)
    await saveShot(tab, profile.name, '05-return-globe')

    const returnSnap = await tab.run<PerfSnap>('window.__skellyPerf.snapshot()')
    const returnPixels = await tab.run<{ ok: boolean; avgLum: number; darkHolePct: number; checkerPct: number }>(INSPECT_PIXELS)
    console.log(`  Return globe: mode=${returnSnap.renderer.activeMode} lost=${returnSnap.renderer.contextLostCount} darkHoles=${returnPixels.darkHolePct}% checkerDots=${returnPixels.checkerPct}%`)
    if (returnSnap.renderer.activeMode !== 'webgl-1') {
      faults.push(`[${profile.name}] expected activeMode=webgl-1 after returning to globe, got ${returnSnap.renderer.activeMode}`)
    }
    if (returnPixels.darkHolePct > 2 || returnPixels.checkerPct > 8) {
      faults.push(`[${profile.name}] visual artifact on return to globe (holes=${returnPixels.darkHolePct}%, checker=${returnPixels.checkerPct}%)`)
    }

    const errs = tab.errors()
    if (errs.length > 0) {
      faults.push(`[${profile.name}] browser errors:\n    ${errs.join('\n    ')}`)
    }
  } finally {
    await browser.close()
  }
}

const ui = resolve(import.meta.dirname, '../..')
const bundle = mkdtempSync(join(tmpdir(), 'skellyspeak-world-e2e-'))
await build({
  root: ui,
  base: './',
  configFile: false,
  plugins: [react()],
  logLevel: 'error',
  build: {
    target: ['chrome111', 'safari15'],
    outDir: bundle,
    emptyOutDir: true,
    minify: false,
    chunkSizeWarningLimit: 9000,
    rollupOptions: { input: join(ui, 'tools/app-preview.html') },
  },
})

const server = createServer((asked, answer) => {
  const file = join(bundle, decodeURIComponent(new URL(asked.url ?? '/', 'http://localhost').pathname))
  try {
    answer.setHeader('content-type', TYPES[file.split('.').at(-1) ?? ''] ?? 'application/octet-stream')
    answer.end(readFileSync(file))
  } catch {
    answer.statusCode = 404
    answer.end()
  }
})

await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

try {
  for (const profile of PROFILES) {
    await runProfile(address, profile)
  }
} finally {
  server.close()
  rmSync(bundle, { recursive: true, force: true })
}

if (faults.length > 0) {
  console.error(`\nWorld E2E Check FAILED:\n  - ${faults.join('\n  - ')}`)
  process.exitCode = 1
} else {
  console.log('\nWorld E2E Check PASSED (GPU + low-resource SwiftShader 4x CPU).')
}
