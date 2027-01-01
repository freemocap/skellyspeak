import { countedResources } from './resources'

/** Lightweight, zero-allocation-in-hot-path rendering performance and hang diagnostics.
 * Tracks per-phase frame timings (globe, sky, terrain sheet, leaves, places, network,
 * labels, town), stall counts, worker latencies, WebGL capability/errors, and a rolling
 * breadcrumb trail so sluggish frames or freezes on older hardware are immediately
 * diagnosable from Settings -> Data -> Performance or the durable log. */

export type RenderPhase = 'frame' | 'globe' | 'sky' | 'sheet' | 'leaves' | 'places' | 'network' | 'tags' | 'town'
export type WorkerKind = 'page' | 'leaf' | 'coast'
export type GlobeRendererPreference = 'cpu' | 'webgl'
export type ActiveGlobeMode = 'cpu-2d' | 'webgl-1' | 'none'

const WINDOW = 60
const MAX_EVENTS = 48
const LONG_FRAME_MS = 33
const STALL_FRAME_MS = 100
const SEVERE_FRAME_MS = 250
const RENDERER_KEY = 'skellyspeak:globe-renderer'
const HUD_KEY = 'skellyspeak:perf-hud'

interface PhaseRing {
  samples: Float32Array
  index: number
  count: number
  total: number
  max: number
  last: number
}

function makeRing(): PhaseRing {
  return { samples: new Float32Array(WINDOW), index: 0, count: 0, total: 0, max: 0, last: 0 }
}

const PHASES: readonly RenderPhase[] = ['frame', 'globe', 'sky', 'sheet', 'leaves', 'places', 'network', 'tags', 'town']
const rings: Record<RenderPhase, PhaseRing> = {
  frame: makeRing(),
  globe: makeRing(),
  sky: makeRing(),
  sheet: makeRing(),
  leaves: makeRing(),
  places: makeRing(),
  network: makeRing(),
  tags: makeRing(),
  town: makeRing(),
}

const workerRings: Record<WorkerKind, PhaseRing> = {
  page: makeRing(),
  leaf: makeRing(),
  coast: makeRing(),
}

export interface RenderBreadcrumb {
  atMs: number
  kind: string
  detail?: Record<string, unknown>
}

export interface WebGLProbeResult {
  supported: boolean
  renderer: string | null
  vendor: string | null
  version: string | null
  maxTextureSize: number | null
  maxTextureUnits: number | null
  shaderCompiled: boolean | null
  error: string | null
}

export interface RenderSceneState {
  scene: 'overland' | 'town' | 'none'
  viewport: string
  dpr: number
  globeSize: string
  globeGrain: number
  zoomScale: number
  diving: boolean
  sheetLoaded: boolean
  clouds: number
  thunder: number
  tongues: number
  discs: number
  rimBlocks: number
}

export interface PhaseSummary {
  count: number
  lastMs: number
  avgMs: number
  p95Ms: number
  maxMs: number
}

export interface RenderPerfSnapshot {
  capturedAt: string
  uptimeSec: number
  environment: {
    userAgent: string
    hardwareConcurrency: number | null
    deviceMemoryGb: number | null
    screen: string
    dpr: number
  }
  renderer: {
    preference: GlobeRendererPreference
    activeMode: ActiveGlobeMode
    gpuCpuSwitches: number
    contextLostCount: number
    lastError: string | null
    webgl: WebGLProbeResult | null
  }
  stalls: {
    framesRecorded: number
    over33ms: number
    over100ms: number
    over250ms: number
    fpsEstimate: number | null
  }
  scene: RenderSceneState
  phases: Record<RenderPhase, PhaseSummary>
  workers: Record<WorkerKind, PhaseSummary>
  resources: { name: string; items: number; mb: number }[]
  benchmark: BenchmarkResult | null
  breadcrumbs: RenderBreadcrumb[]
}

export interface BenchmarkResult {
  ranAt: string
  cpuGlobeSpinMs: number | null
  cpuGlobeZoomMs: number | null
  ringSceneMs: number | null
  webgl: WebGLProbeResult
  notes: string[]
}

let activeMode: ActiveGlobeMode = 'none'
let gpuCpuSwitches = 0
let contextLostCount = 0
let lastRendererError: string | null = null
let webglProbeCache: WebGLProbeResult | null = null
let lastBenchmark: BenchmarkResult | null = null

let framesRecorded = 0
let over33ms = 0
let over100ms = 0
let over250ms = 0
let lastFrameStamp = 0
let fpsSamples = makeRing()

const sceneState: RenderSceneState = {
  scene: 'none',
  viewport: '0x0',
  dpr: 1,
  globeSize: '0x0',
  globeGrain: 0,
  zoomScale: 0,
  diving: false,
  sheetLoaded: false,
  clouds: 0,
  thunder: 0,
  tongues: 0,
  discs: 0,
  rimBlocks: 0,
}

const breadcrumbs: RenderBreadcrumb[] = []
const hudListeners = new Set<(enabled: boolean) => void>()
let benchmarkRunner: (() => Promise<BenchmarkResult>) | null = null
let shaderTester: ((gl: WebGLRenderingContext) => string | null) | null = null

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function pushSample(ring: PhaseRing, ms: number): void {
  if (!Number.isFinite(ms) || ms < 0) return
  ring.samples[ring.index] = ms
  ring.index = (ring.index + 1) % WINDOW
  ring.count += 1
  ring.total += ms
  ring.last = ms
  if (ms > ring.max) ring.max = ms
}

function summarize(ring: PhaseRing): PhaseSummary {
  const n = Math.min(ring.count, WINDOW)
  if (n === 0) return { count: 0, lastMs: 0, avgMs: 0, p95Ms: 0, maxMs: 0 }
  const copy = new Float32Array(n)
  for (let i = 0; i < n; i += 1) copy[i] = ring.samples[i]
  copy.sort()
  let sum = 0
  for (let i = 0; i < n; i += 1) sum += copy[i]
  const p95Idx = Math.min(n - 1, Math.floor((n - 1) * 0.95))
  return {
    count: ring.count,
    lastMs: round2(ring.last),
    avgMs: round2(sum / n),
    p95Ms: round2(copy[p95Idx]),
    maxMs: round2(ring.max),
  }
}

export function noteRenderPhase(phase: RenderPhase, ms: number): void {
  pushSample(rings[phase], ms)
}

export function noteRenderFrame(
  totalMs: number,
  parts?: Partial<Record<Exclude<RenderPhase, 'frame'>, number>>,
): void {
  pushSample(rings.frame, totalMs)
  if (parts) {
    for (const key of PHASES) {
      if (key === 'frame') continue
      const val = parts[key]
      if (val !== undefined) pushSample(rings[key], val)
    }
  }
  framesRecorded += 1
  const now = performance.now()
  if (lastFrameStamp > 0) {
    const gap = now - lastFrameStamp
    if (gap > 0 && gap < 500) pushSample(fpsSamples, 1000 / gap)
  }
  lastFrameStamp = now
  if (totalMs > LONG_FRAME_MS) over33ms += 1
  if (totalMs > STALL_FRAME_MS) {
    over100ms += 1
    noteRenderEvent('long_frame', {
      ms: round1(totalMs),
      mode: activeMode,
      scene: sceneState.scene,
      zoom: round2(sceneState.zoomScale),
      diving: sceneState.diving,
      globeMs: parts?.globe !== undefined ? round1(parts.globe) : undefined,
      sheetMs: parts?.sheet !== undefined ? round1(parts.sheet) : undefined,
      networkMs: parts?.network !== undefined ? round1(parts.network) : undefined,
    })
  }
  if (totalMs > SEVERE_FRAME_MS) over250ms += 1
}

export function noteWorkerTiming(kind: WorkerKind, ms: number): void {
  pushSample(workerRings[kind], ms)
}

export function noteRenderScene(patch: Partial<RenderSceneState>): void {
  Object.assign(sceneState, patch)
}

export function noteGlobeMode(mode: ActiveGlobeMode): void {
  if (activeMode !== 'none' && mode !== 'none' && activeMode !== mode) {
    gpuCpuSwitches += 1
    noteRenderEvent('renderer_switch', { from: activeMode, to: mode })
  }
  activeMode = mode
}

export function noteWebGLStatus(status: {
  renderer?: string | null
  vendor?: string | null
  version?: string | null
  maxTextureSize?: number | null
  maxTextureUnits?: number | null
  shaderCompiled?: boolean | null
  error?: string | null
  contextLost?: boolean
}): void {
  if (status.contextLost) contextLostCount += 1
  if (status.error) lastRendererError = status.error
  webglProbeCache = {
    supported: status.shaderCompiled !== false && !status.error,
    renderer: status.renderer ?? webglProbeCache?.renderer ?? null,
    vendor: status.vendor ?? webglProbeCache?.vendor ?? null,
    version: status.version ?? webglProbeCache?.version ?? null,
    maxTextureSize: status.maxTextureSize ?? webglProbeCache?.maxTextureSize ?? null,
    maxTextureUnits: status.maxTextureUnits ?? webglProbeCache?.maxTextureUnits ?? null,
    shaderCompiled: status.shaderCompiled ?? webglProbeCache?.shaderCompiled ?? null,
    error: status.error ?? null,
  }
}

export function noteRenderEvent(kind: string, detail?: Record<string, unknown>): void {
  breadcrumbs.push({ atMs: Math.round(performance.now()), kind, detail })
  if (breadcrumbs.length > MAX_EVENTS) breadcrumbs.shift()
}

export function setBenchmarkResult(result: BenchmarkResult): void {
  lastBenchmark = result
  noteRenderEvent('benchmark_done', {
    cpuSpinMs: result.cpuGlobeSpinMs,
    cpuZoomMs: result.cpuGlobeZoomMs,
    ringMs: result.ringSceneMs,
    webglOk: result.webgl.supported,
  })
}

export function registerWebGLShaderTest(fn: (gl: WebGLRenderingContext) => string | null): void {
  shaderTester = fn
}

export function registerRenderBenchmark(fn: () => Promise<BenchmarkResult>): void {
  benchmarkRunner = fn
}

export async function runRenderBenchmark(): Promise<BenchmarkResult> {
  if (benchmarkRunner) {
    const result = await benchmarkRunner()
    setBenchmarkResult(result)
    return result
  }
  const webgl = probeWebGLCapability(shaderTester ?? undefined)
  const fallback: BenchmarkResult = {
    ranAt: new Date().toISOString(),
    cpuGlobeSpinMs: null,
    cpuGlobeZoomMs: null,
    ringSceneMs: null,
    webgl,
    notes: ['World renderer not yet loaded; open the World tab first for globe and terrain timings.'],
  }
  setBenchmarkResult(fallback)
  return fallback
}

export function globeRendererPreference(): GlobeRendererPreference {
  try {
    return localStorage.getItem(RENDERER_KEY) === 'cpu' ? 'cpu' : 'webgl'
  } catch {
    return 'webgl'
  }
}

export function setGlobeRendererPreference(pref: GlobeRendererPreference): void {
  try {
    localStorage.setItem(RENDERER_KEY, pref)
  } catch { /* Ignore storage unavailability. */ }
  noteRenderEvent('renderer_pref_changed', { pref })
}

export function perfHudEnabled(): boolean {
  try {
    return localStorage.getItem(HUD_KEY) === '1'
  } catch {
    return false
  }
}

export function setPerfHudEnabled(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(HUD_KEY, '1')
    else localStorage.removeItem(HUD_KEY)
  } catch { /* Ignore storage unavailability. */ }
  for (const listener of hudListeners) listener(enabled)
}

export function subscribePerfHud(listener: (enabled: boolean) => void): () => void {
  hudListeners.add(listener)
  return () => { hudListeners.delete(listener) }
}

/** Probes WebGL 1.0 capability without uploading large textures or blocking the UI. */
export function probeWebGLCapability(shaderTest?: (gl: WebGLRenderingContext) => string | null): WebGLProbeResult {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 4
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false }) as WebGLRenderingContext | null
    if (!gl || typeof gl.getParameter !== 'function') {
      const result: WebGLProbeResult = {
        supported: false,
        renderer: null,
        vendor: null,
        version: null,
        maxTextureSize: null,
        maxTextureUnits: null,
        shaderCompiled: false,
        error: 'WebGL 1.0 context unavailable',
      }
      webglProbeCache = result
      return result
    }
    const debugInfo = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_debug_renderer_info') : null
    const renderer = String(debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) ?? '')
    const vendor = String(debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR) ?? '')
    const version = String(gl.getParameter(gl.VERSION) ?? '')
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || null
    const maxTextureUnits = Number(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)) || null
    const shaderErr = shaderTest ? shaderTest(gl) : null
    const glErr = typeof gl.getError === 'function' ? gl.getError() : 0
    const error = shaderErr ?? (glErr !== 0 ? `gl.getError()=${glErr}` : null)
    const lose = typeof gl.getExtension === 'function' ? gl.getExtension('WEBGL_lose_context') : null
    lose?.loseContext()
    const result: WebGLProbeResult = {
      supported: error === null,
      renderer: renderer || null,
      vendor: vendor || null,
      version: version || null,
      maxTextureSize,
      maxTextureUnits,
      shaderCompiled: shaderTest ? shaderErr === null : null,
      error,
    }
    webglProbeCache = result
    if (error) lastRendererError = error
    return result
  } catch (err) {
    const result: WebGLProbeResult = {
      supported: false,
      renderer: null,
      vendor: null,
      version: null,
      maxTextureSize: null,
      maxTextureUnits: null,
      shaderCompiled: false,
      error: err instanceof Error ? err.message : String(err),
    }
    webglProbeCache = result
    lastRendererError = result.error
    return result
  }
}

export function renderPerfSummary(): Record<string, unknown> {
  const frame = summarize(rings.frame)
  const globe = summarize(rings.globe)
  const sheet = summarize(rings.sheet)
  return {
    mode: activeMode,
    pref: globeRendererPreference(),
    frames: framesRecorded,
    over_33ms: over33ms,
    over_100ms: over100ms,
    over_250ms: over250ms,
    frame_p95_ms: frame.p95Ms,
    frame_max_ms: frame.maxMs,
    globe_p95_ms: globe.p95Ms,
    sheet_p95_ms: sheet.p95Ms,
    switches: gpuCpuSwitches,
    webgl_error: lastRendererError,
  }
}

export function renderPerfSnapshot(): RenderPerfSnapshot {
  const nav = typeof navigator !== 'undefined' ? navigator as Navigator & { deviceMemory?: number } : null
  const scr = typeof window !== 'undefined' && window.screen ? `${window.screen.width}x${window.screen.height}` : 'unknown'
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  const fpsSum = summarize(fpsSamples)
  return {
    capturedAt: new Date().toISOString(),
    uptimeSec: round1(performance.now() / 1000),
    environment: {
      userAgent: nav?.userAgent ?? 'unknown',
      hardwareConcurrency: typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
      deviceMemoryGb: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
      screen: scr,
      dpr,
    },
    renderer: {
      preference: globeRendererPreference(),
      activeMode,
      gpuCpuSwitches,
      contextLostCount,
      lastError: lastRendererError,
      webgl: webglProbeCache,
    },
    stalls: {
      framesRecorded,
      over33ms,
      over100ms,
      over250ms,
      fpsEstimate: fpsSum.count > 0 ? round1(fpsSum.avgMs) : null,
    },
    scene: { ...sceneState },
    phases: {
      frame: summarize(rings.frame),
      globe: summarize(rings.globe),
      sky: summarize(rings.sky),
      sheet: summarize(rings.sheet),
      leaves: summarize(rings.leaves),
      places: summarize(rings.places),
      network: summarize(rings.network),
      tags: summarize(rings.tags),
      town: summarize(rings.town),
    },
    workers: {
      page: summarize(workerRings.page),
      leaf: summarize(workerRings.leaf),
      coast: summarize(workerRings.coast),
    },
    resources: countedResources().map(({ name, items, bytes }) => ({ name, items, mb: round2(bytes / 1_000_000) })),
    benchmark: lastBenchmark,
    breadcrumbs: [...breadcrumbs],
  }
}

export function formatRenderPerfReport(): string {
  return JSON.stringify(renderPerfSnapshot(), null, 2)
}

export function resetRenderPerf(): void {
  for (const key of PHASES) rings[key] = makeRing()
  workerRings.page = makeRing()
  workerRings.leaf = makeRing()
  workerRings.coast = makeRing()
  fpsSamples = makeRing()
  framesRecorded = over33ms = over100ms = over250ms = lastFrameStamp = 0
  activeMode = 'none'
  gpuCpuSwitches = contextLostCount = 0
  lastRendererError = null
  webglProbeCache = null
  lastBenchmark = null
  breadcrumbs.length = 0
}

/** Exposes a read-only handle on `window` for quick console/DevTools inspection. */
if (typeof window !== 'undefined') {
  ;(window as unknown as Record<string, unknown>).__skellyPerf = {
    snapshot: renderPerfSnapshot,
    report: formatRenderPerfReport,
    probeWebGL: () => probeWebGLCapability(shaderTester ?? undefined),
    runBenchmark: runRenderBenchmark,
    setRenderer: setGlobeRendererPreference,
    setHud: setPerfHudEnabled,
    reset: resetRenderPerf,
  }
}
