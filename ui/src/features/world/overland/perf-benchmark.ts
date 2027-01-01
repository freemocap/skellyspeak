import { GH, GW, type Globe } from '../../../domain/world/globe-grid'
import {
  globeRendererPreference,
  probeWebGLCapability,
  registerRenderBenchmark,
  registerWebGLShaderTest,
  setGlobeRendererPreference,
  type BenchmarkResult,
} from '../../../platform/diagnostics/render-perf'
import { testGlobeShader } from './globe-gl'
import { GlobePainter } from './globe-painter'
import { PH, PW } from './page'
import { RingScene, Stage } from './ring-painter'

/** Registers the on-device rendering benchmark and WebGL 1.0 shader probe with
 * `platform/diagnostics/render-perf` so Settings -> Data -> Performance can measure
 * real hardware performance without any cross-feature imports. */

let registered = false

function syntheticGlobe(): Globe {
  const size = GW * GH
  const ground = new Uint8Array(size)
  const relief = new Uint8Array(size)
  const offshore = new Uint8Array(size)
  const river = new Uint8Array(size)
  for (let y = 0; y < GH; y += 1) {
    const row = y * GW
    const latBand = y > GH * 0.2 && y < GH * 0.8
    for (let x = 0; x < GW; x += 1) {
      const land = latBand && ((x + y) & 63) < 28
      ground[row + x] = land ? ((x + y) % 8) + 1 : 0
      relief[row + x] = land ? ((x * 5 + y * 3) & 255) : 0
      offshore[row + x] = land ? 0 : Math.min(60, ((x ^ y) & 31))
    }
  }
  return { width: GW, height: GH, ground, relief, offshore, river }
}

function syntheticRingScene(): RingScene {
  const w = PW, h = PH
  const pw = w * 16, ph = h * 16
  const tones = new Uint16Array(pw * ph)
  const live = new Uint32Array(16).fill(0xff66aa55)
  const pale = new Uint32Array(16).fill(0xff332244)
  const wet = new Uint8Array(w * h)
  const rag = new Float32Array((w * 2 + 1) * (h * 2 + 1))
  for (let i = 0; i < tones.length; i += 1) tones[i] = i & 15
  const scene = new RingScene({ w, h, tones, live, pale, wet, rag, things: [], tall: 4 })
  scene.lay(
    [{ x: 40, y: 40, r: 16, ring: 0 }, { x: 25, y: 30, r: 10, ring: 0 }],
    [{ power: 1, flare: 0.1, dry: 0 }],
    true,
  )
  return scene
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function installOverlandBenchmark(getGlobe: () => Globe): void {
  if (registered) return
  registered = true
  registerWebGLShaderTest(testGlobeShader)
  registerRenderBenchmark(async (): Promise<BenchmarkResult> => {
    const notes: string[] = []
    const webgl = probeWebGLCapability(testGlobeShader)
    const prevPref = globeRendererPreference()
    let cpuGlobeSpinMs: number | null = null
    let cpuGlobeZoomMs: number | null = null
    let ringSceneMs: number | null = null

    try {
      // Force CPU mode during the CPU benchmark regardless of user preference.
      if (prevPref !== 'cpu') setGlobeRendererPreference('cpu')
      const globe = getGlobe() ?? syntheticGlobe()
      const painter = new GlobePainter(globe)
      painter.moment = new Date('2026-06-21T14:00:00Z')
      painter.lay([
        { lat: 4.71, lon: -74.07, r: 18, power: 0.9, flare: 0.1 },
        { lat: 33.51, lon: 36.29, r: 18, power: 0.9, flare: 0.1 },
      ])
      const W = 480, H = 300, N = 10
      // Warmup
      painter.paint({ width: W, height: H, cx: W / 2, cy: H / 2, radius: 135, eye: { lat: 10, lon: -74 } }, 0.5, 0.4, true)
      let t0 = performance.now()
      for (let i = 0; i < N; i += 1) {
        painter.paint({ width: W, height: H, cx: W / 2, cy: H / 2, radius: 135, eye: { lat: 10, lon: -74 + i * 2 } }, 0.6 + i * 0.05, 0.4, false)
      }
      cpuGlobeSpinMs = round2((performance.now() - t0) / N)

      t0 = performance.now()
      for (let i = 0; i < N; i += 1) {
        const r = 220 + i * 110
        painter.paint({ width: W, height: H, cx: W / 2, cy: H / 2, radius: r, eye: { lat: 4.71, lon: -74.07 } }, 1.2 + i * 0.05, 0.1, false)
      }
      cpuGlobeZoomMs = round2((performance.now() - t0) / N)
      painter.rest()

      // RingScene panning benchmark
      const scene = syntheticRingScene()
      const stage = new Stage()
      stage.fit(W, H)
      scene.paint(stage, 300, 300, W, H, 0.1, [])
      t0 = performance.now()
      for (let i = 0; i < N; i += 1) {
        scene.paint(stage, 300 + i * 4, 300 + i * 2, W, H, 0.2 + i * 0.07, [])
      }
      ringSceneMs = round2((performance.now() - t0) / N)
      stage.rest()
    } catch (err) {
      notes.push(`benchmark error: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      if (prevPref !== 'cpu') setGlobeRendererPreference(prevPref)
    }

    if (!webgl.supported) notes.push(`WebGL 1.0 probe failed: ${webgl.error ?? 'unavailable'}`)
    return {
      ranAt: new Date().toISOString(),
      cpuGlobeSpinMs,
      cpuGlobeZoomMs,
      ringSceneMs,
      webgl,
      notes,
    }
  })
}
