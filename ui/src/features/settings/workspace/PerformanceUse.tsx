import { useState } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import { messageKey } from '../../../domain/localization'
import {
  formatRenderPerfReport,
  globeRendererPreference,
  perfHudEnabled,
  renderPerfSnapshot,
  resetRenderPerf,
  runRenderBenchmark,
  setGlobeRendererPreference,
  setPerfHudEnabled,
  type GlobeRendererPreference,
  type RenderPerfSnapshot,
  type RenderPhase,
} from '../../../platform/diagnostics/render-perf'
import { UsageFold } from './UsageFold'

const PHASE_ROWS: readonly { key: RenderPhase; name: string }[] = [
  { key: 'frame', name: messageKey('Frame') },
  { key: 'globe', name: messageKey('Globe') },
  { key: 'sky', name: messageKey('Sky') },
  { key: 'sheet', name: messageKey('Terrain') },
  { key: 'network', name: messageKey('Network') },
  { key: 'tags', name: messageKey('Labels') },
  { key: 'town', name: messageKey('Town') },
]

/** Live rendering timings, stall counts, WebGL probe, on-device benchmark, and one-click diagnostic export. */
export function PerformanceUse() {
  const tr = useI18n()
  const [hud, setHud] = useState(() => perfHudEnabled())
  const [pref, setPref] = useState<GlobeRendererPreference>(() => globeRendererPreference())
  const [running, setRunning] = useState(false)
  const [copied, setCopied] = useState(false)

  const read = async (): Promise<RenderPerfSnapshot> => renderPerfSnapshot()
  const ms = (value: number) => tr.number(value, { maximumFractionDigits: 1 })

  const toggleHud = () => {
    const next = !hud
    setHud(next)
    setPerfHudEnabled(next)
  }

  const changeRenderer = (next: GlobeRendererPreference, again: () => void) => {
    setPref(next)
    setGlobeRendererPreference(next)
    again()
  }

  const copyReport = async () => {
    const text = formatRenderPerfReport()
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const benchmark = async (again: () => void) => {
    setRunning(true)
    try {
      await runRenderBenchmark()
      again()
    } finally {
      setRunning(false)
    }
  }

  return <UsageFold
    name={tr('Performance')}
    read={read}
    sum={snap => snap.phases.frame.count > 0 ? `${ms(snap.phases.frame.p95Ms)} ms` : null}
  >
    {(snap, again) => <div className="perf-panel">
      <div className="perf-actions">
        <button type="button" className="btn" aria-pressed={hud} onClick={toggleHud}>{tr('Live overlay')}</button>
        <button type="button" className="btn" disabled={running} onClick={() => { void benchmark(again) }}>
          {running ? tr('Running…') : tr('Run benchmark')}
        </button>
        <button type="button" className="btn" onClick={() => { void copyReport() }}>
          {copied ? tr('Copied') : tr('Copy report')}
        </button>
        <button type="button" className="btn" onClick={again}>{tr('Refresh')}</button>
        <button type="button" className="btn" onClick={() => { resetRenderPerf(); again() }}>{tr('Reset counters')}</button>
      </div>

      <label className="perf-renderer">
        <span>{tr('Globe renderer')}</span>
        <select
          className="field"
          value={pref}
          onChange={e => changeRenderer(e.target.value === 'webgl' ? 'webgl' : 'cpu', again)}
        >
          <option value="cpu">{tr('Standard')}</option>
          <option value="webgl">{tr('WebGL')}</option>
        </select>
      </label>

      <table className="usage-table usage-times">
        <thead>
          <tr>
            <th scope="col">{tr('Frame')}</th>
            <th scope="col">{tr('Average')}</th>
            <th scope="col">{tr('P95')}</th>
            <th scope="col">{tr('Peak')}</th>
          </tr>
        </thead>
        <tbody>
          {PHASE_ROWS.map(({ key, name }) => {
            const p = snap.phases[key]
            return <tr key={key}>
              <th scope="row">{tr(name)}</th>
              <td>{p.count > 0 ? ms(p.avgMs) : '–'}</td>
              <td>{p.count > 0 ? ms(p.p95Ms) : '–'}</td>
              <td>{p.count > 0 ? ms(p.maxMs) : '–'}</td>
            </tr>
          })}
          <tr>
            <th scope="row">{tr('Stalls')}</th>
            <td>{tr.number(snap.stalls.over33ms)}</td>
            <td>{tr.number(snap.stalls.over100ms)}</td>
            <td>{tr.number(snap.stalls.over250ms)}</td>
          </tr>
        </tbody>
      </table>

      {snap.benchmark && <pre className="perf-summary">{JSON.stringify({
        mode: snap.renderer.activeMode,
        cpuSpinMs: snap.benchmark.cpuGlobeSpinMs,
        cpuZoomMs: snap.benchmark.cpuGlobeZoomMs,
        ringSceneMs: snap.benchmark.ringSceneMs,
        webgl: snap.benchmark.webgl,
      }, null, 2)}</pre>}
    </div>}
  </UsageFold>
}
