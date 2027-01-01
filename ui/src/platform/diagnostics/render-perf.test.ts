// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  formatRenderPerfReport,
  globeRendererPreference,
  noteGlobeMode,
  noteRenderEvent,
  noteRenderFrame,
  noteRenderScene,
  noteWorkerTiming,
  perfHudEnabled,
  renderPerfSnapshot,
  resetRenderPerf,
  setGlobeRendererPreference,
  setPerfHudEnabled,
} from './render-perf'

describe('render-perf diagnostics', () => {
  beforeEach(() => {
    localStorage.clear()
    resetRenderPerf()
  })

  it('defaults globe renderer to WebGL and persists preference and HUD toggles', () => {
    expect(globeRendererPreference()).toBe('webgl')
    expect(perfHudEnabled()).toBe(false)

    setGlobeRendererPreference('cpu')
    expect(globeRendererPreference()).toBe('cpu')
    setGlobeRendererPreference('webgl')
    expect(globeRendererPreference()).toBe('webgl')

    setPerfHudEnabled(true)
    expect(perfHudEnabled()).toBe(true)
    setPerfHudEnabled(false)
    expect(perfHudEnabled()).toBe(false)
  })

  it('summarizes frame phases, stalls, worker latencies, switches, and JSON export', () => {
    noteGlobeMode('cpu-2d')
    noteGlobeMode('webgl-1')
    noteRenderScene({ scene: 'overland', viewport: '1440x900', globeSize: '720x450', globeGrain: 2, zoomScale: 1.5, diving: true })
    noteRenderFrame(12, { globe: 6, sky: 1.5, sheet: 2.5 })
    noteRenderFrame(140, { globe: 90, sky: 2, sheet: 30 })
    noteWorkerTiming('page', 42.5)
    noteRenderEvent('dive_start', { place: 'bogota' })

    const snap = renderPerfSnapshot()
    expect(snap.renderer.activeMode).toBe('webgl-1')
    expect(snap.renderer.gpuCpuSwitches).toBe(1)
    expect(snap.stalls.framesRecorded).toBe(2)
    expect(snap.stalls.over33ms).toBe(1)
    expect(snap.stalls.over100ms).toBe(1)
    expect(snap.phases.frame.maxMs).toBe(140)
    expect(snap.phases.globe.lastMs).toBe(90)
    expect(snap.workers.page.lastMs).toBe(42.5)
    expect(snap.scene.diving).toBe(true)
    expect(snap.breadcrumbs.some(b => b.kind === 'long_frame')).toBe(true)
    expect(snap.breadcrumbs.some(b => b.kind === 'dive_start')).toBe(true)

    const parsed = JSON.parse(formatRenderPerfReport())
    expect(parsed.renderer.activeMode).toBe('webgl-1')
  })
})
