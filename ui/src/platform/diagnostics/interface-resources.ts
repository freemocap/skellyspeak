import { logEvent } from './log'
import { renderPerfSummary } from './render-perf'
import { onRequest, takeRequests } from './requests'
import { countedResources } from './resources'

/** Where the time and the memory of the interface go, in one record: at most once a minute, only if something has happened,
 * and when the app goes to the background. The core writes it to the same file as everything else that is recorded. */
const EVERY_MS = 60_000
/** Two pictures further apart than this have a rest between them, and no movement. */
const REST_MS = 250
const MOUNTS = 'skellyspeak:mounts'

let since = 0
let timer: ReturnType<typeof setTimeout> | undefined
let longTasks: { count: number; ms: number; longest_ms: number } | null = null
let pictures = 0
let movingMs = 0
let lastPicture = 0

interface HeapPerformance extends Performance { memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number } }

/** The memory of the web view, as far as it says anything about it: only Chromium does. */
export const usedMemory = (): number | null => heap()?.used_bytes ?? null
function heap() {
  const { memory } = performance as HeapPerformance
  return memory ? { used_bytes: memory.usedJSHeapSize, held_bytes: memory.totalJSHeapSize, limit_bytes: memory.jsHeapSizeLimit } : null
}

/** How often the whole app was put on the screen since it was started, counting reloads. */
function mounts(): number | null {
  try { return Number(sessionStorage.getItem(MOUNTS) ?? 0) } catch { return null }
}
export function noteAppMounted(): void {
  try { sessionStorage.setItem(MOUNTS, String((mounts() ?? 0) + 1)) } catch { /* Without storage it stays unknown. */ }
}

function happened(): void {
  timer ??= setTimeout(record, EVERY_MS)
}

function record(): void {
  clearTimeout(timer)
  timer = undefined
  const now = performance.now()
  const counted = countedResources()
  logEvent('application', 'interface_resources', {
    seconds: Math.round((now - since) / 1000),
    requests: takeRequests(),
    heap: heap(),
    elements: document.getElementsByTagName('*').length,
    held: counted,
    held_bytes: counted.reduce((sum, { bytes }) => sum + bytes, 0),
    long_tasks: longTasks,
    pictures_per_second: movingMs > 0 ? Math.round(pictures / movingMs * 10_000) / 10 : null,
    moving_seconds: Math.round(movingMs / 100) / 10,
    app_mounts: mounts(),
    render: renderPerfSummary(),
  })
  since = now
  if (longTasks) longTasks = { count: 0, ms: 0, longest_ms: 0 }
  pictures = 0
  movingMs = 0
}

/** Counts pictures while something asks for them, which is what everything that moves by itself does. */
function countPictures(): () => void {
  const own = window.requestAnimationFrame
  const counting = (work: FrameRequestCallback) => own.call(window, now => {
    if (now !== lastPicture) {
      if (now - lastPicture < REST_MS) { pictures += 1; movingMs += now - lastPicture }
      lastPicture = now
      if (timer === undefined) happened()
    }
    work(now)
  })
  window.requestAnimationFrame = counting
  return () => { if (window.requestAnimationFrame === counting) window.requestAnimationFrame = own }
}

function countLongTasks(): () => void {
  if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('longtask')) return () => {}
  longTasks = { count: 0, ms: 0, longest_ms: 0 }
  const observer = new PerformanceObserver(list => {
    for (const { duration } of list.getEntries()) {
      const { count, ms, longest_ms } = longTasks!
      longTasks = { count: count + 1, ms: Math.round(ms + duration), longest_ms: Math.max(longest_ms, Math.round(duration)) }
    }
    happened()
  })
  observer.observe({ type: 'longtask', buffered: true })
  return () => { observer.disconnect(); longTasks = null }
}

/** Installed once, when the app starts. */
export function installInterfaceResources(): () => void {
  since = 0
  const hidden = () => { if (document.visibilityState === 'hidden' && timer !== undefined) record() }
  const undo = [onRequest(happened), countPictures(), countLongTasks()]
  document.addEventListener('visibilitychange', hidden)
  return () => {
    clearTimeout(timer)
    timer = undefined
    document.removeEventListener('visibilitychange', hidden)
    for (const back of undo) back()
  }
}
