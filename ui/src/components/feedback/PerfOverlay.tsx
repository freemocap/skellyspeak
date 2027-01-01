import { useEffect, useState } from 'react'
import { useI18n } from '../localization/i18n'
import {
  formatRenderPerfReport,
  perfHudEnabled,
  renderPerfSnapshot,
  setPerfHudEnabled,
  subscribePerfHud,
  type RenderPerfSnapshot,
} from '../../platform/diagnostics/render-perf'

/** Compact live rendering diagnostics readout shown only when enabled from Settings -> Data -> Performance. */
export function PerfOverlay() {
  const tr = useI18n()
  const [enabled, setEnabled] = useState(() => perfHudEnabled())
  const [snap, setSnap] = useState<RenderPerfSnapshot | null>(() => enabled ? renderPerfSnapshot() : null)
  const [copied, setCopied] = useState(false)

  useEffect(() => subscribePerfHud(next => {
    setEnabled(next)
    setSnap(next ? renderPerfSnapshot() : null)
  }), [])

  useEffect(() => {
    if (!enabled) return
    setSnap(renderPerfSnapshot())
    const id = window.setInterval(() => setSnap(renderPerfSnapshot()), 350)
    return () => window.clearInterval(id)
  }, [enabled])

  if (!enabled || !snap) return null

  const n1 = (v: number) => tr.number(v, { maximumFractionDigits: 1 })
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(formatRenderPerfReport())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      setCopied(false)
    }
  }

  return <aside className="perf-overlay" aria-label={tr('Performance')}>
    <div className="perf-overlay-head one-row">
      <strong>{snap.renderer.activeMode}</strong>
      <span>{snap.scene.scene}</span>
      <span>{snap.scene.globeSize !== '0x0' ? snap.scene.globeSize : snap.scene.viewport}</span>
      <button type="button" className="btn" onClick={() => { void copy() }}>
        {copied ? tr('Copied') : tr('Copy report')}
      </button>
      <button type="button" className="btn" aria-label={tr('Close')} onClick={() => setPerfHudEnabled(false)}>×</button>
    </div>
    <div className="perf-overlay-grid">
      <span>{`${tr('Frame')} ${snap.stalls.fpsEstimate !== null ? n1(snap.stalls.fpsEstimate) : '–'}`}</span>
      <span>{`${tr('P95')} ${n1(snap.phases.frame.p95Ms)}`}</span>
      <span>{`${tr('Peak')} ${n1(snap.phases.frame.maxMs)}`}</span>
      <span>{`${tr('Globe')} ${n1(snap.phases.globe.lastMs)}`}</span>
      <span>{`${tr('Sky')} ${n1(snap.phases.sky.lastMs)}`}</span>
      <span>{`${tr('Terrain')} ${n1(snap.phases.sheet.lastMs)}`}</span>
      <span>{`${tr('Network')} ${n1(snap.phases.network.lastMs)}`}</span>
      <span>{`${tr('Stalls')} ${tr.number(snap.stalls.over100ms)}`}</span>
    </div>
  </aside>
}
