import { unpackGlobe, type Globe } from '../../../domain/world/globe-grid'
import type { At } from '../../../domain/world/land'
import { paced } from '../../../domain/world/work'
import { breathe } from '../art/canvas'
import { PH, PW, onPage, pageAt, paintPage, type Page } from './page'

/** Paints overland map pages off the main thread in a module Web Worker,
 * falling back cleanly to sliced `paced()` execution on the page if workers fail. */

export interface PageJob {
  id: number
  row: number
  col: number
}

export type PageOrder =
  | { kind: 'init'; globe: Uint8Array; places: At[] }
  | { kind: 'job'; job: PageJob }

export type PageDone =
  | { kind: 'ready' }
  | { kind: 'page'; id: number; page: Page }
  | { kind: 'late'; id: number }
  | { kind: 'failed'; id: number; message: string }

interface Pending {
  job: PageJob
  steps: Generator<void, Page, void> | null
}

/** Runs queued page jobs in ~14 ms slices so incoming cancellations supersede stale jobs. */
export function createPageWorkshop(post: (done: PageDone, transfer: ArrayBuffer[]) => void): (order: PageOrder) => void {
  let globe: Globe | null = null
  let places: At[] = []
  let running = false
  const queue: Pending[] = []
  const channel = new MessageChannel()
  channel.port1.onmessage = () => step()

  function start(row: number, col: number): Generator<void, Page, void> {
    const at = pageAt(row, col)
    const on = places
      .map(p => onPage(at, p.lat, p.lon))
      .filter(p => p.x > -2 && p.y > -2 && p.x < PW + 2 && p.y < PH + 2)
    return paintPage(at, globe!, on)
  }

  function step(): void {
    if (!globe || !queue.length) {
      running = false
      return
    }
    const next = queue[0]
    try {
      next.steps ??= start(next.job.row, next.job.col)
      const until = performance.now() + 14
      let res = next.steps.next()
      while (!res.done && performance.now() < until) res = next.steps.next()
      if (res.done) {
        queue.shift()
        const page = res.value
        post(
          { kind: 'page', id: next.job.id, page },
          [page.live.buffer, page.pale.buffer, page.rag.buffer] as ArrayBuffer[],
        )
      }
    } catch (error) {
      queue.shift()
      post({ kind: 'failed', id: next.job.id, message: String((error as Error).stack ?? error) }, [])
    }
    if (queue.length) channel.port2.postMessage(null)
    else running = false
  }

  return order => {
    if (order.kind === 'init') {
      globe = unpackGlobe(order.globe)
      places = order.places
      post({ kind: 'ready' }, [])
      return
    }
    // Drop unstarted older jobs when the camera moves on.
    for (let i = queue.length - 1; i >= 0; i -= 1) {
      if (!queue[i].steps) {
        const dropped = queue.splice(i, 1)[0]
        post({ kind: 'late', id: dropped.job.id }, [])
      }
    }
    queue.push({ job: order.job, steps: null })
    if (!running && globe) {
      running = true
      channel.port2.postMessage(null)
    }
  }
}

export interface PageClient {
  request: (row: number, col: number) => Promise<Page | null>
  dispose: () => void
}

/** Creates a page painter client using a module Web Worker when supported, or
 * falling back to sliced `paced()` execution on the page. */
export function createPageClient(globe: Globe, packedGlobe: Uint8Array, places: readonly At[]): PageClient {
  let nextId = 0
  let worker: Worker | null = null
  let fallbackMode = false
  const waiting = new Map<number, (page: Page | null) => void>()

  const runOnPage = (row: number, col: number): Promise<Page | null> => {
    const at = pageAt(row, col)
    const on = places
      .map(p => onPage(at, p.lat, p.lon))
      .filter(p => p.x > -2 && p.y > -2 && p.x < PW + 2 && p.y < PH + 2)
    return paced(paintPage(at, globe, on), breathe, 8)
  }

  const switchToFallback = () => {
    if (fallbackMode) return
    fallbackMode = true
    if (worker) {
      worker.terminate()
      worker = null
    }
    for (const resolve of waiting.values()) resolve(null)
    waiting.clear()
  }

  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./page-worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<PageDone>) => {
        const done = event.data
        if (done.kind === 'ready') return
        const resolve = waiting.get(done.id)
        waiting.delete(done.id)
        if (!resolve) return
        if (done.kind === 'page') resolve(done.page)
        else {
          if (done.kind === 'failed') console.error(done.message)
          resolve(null)
        }
      }
      worker.onerror = () => switchToFallback()
      const copy = packedGlobe.slice()
      worker.postMessage(
        { kind: 'init', globe: copy, places: places.map(p => ({ lat: p.lat, lon: p.lon })) } satisfies PageOrder,
        [copy.buffer],
      )
    } catch {
      switchToFallback()
    }
  } else {
    fallbackMode = true
  }

  return {
    request(row: number, col: number): Promise<Page | null> {
      if (fallbackMode || !worker) return runOnPage(row, col)
      return new Promise(resolve => {
        const id = ++nextId
        waiting.set(id, resolve)
        worker!.postMessage({ kind: 'job', job: { id, row, col } } satisfies PageOrder)
      })
    },
    dispose(): void {
      if (worker) {
        worker.terminate()
        worker = null
      }
      for (const resolve of waiting.values()) resolve(null)
      waiting.clear()
    },
  }
}

// Worker global bootstrap: only runs inside a dedicated Web Worker, never on the page.
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) {
  const send = (done: PageDone, transfer: ArrayBuffer[]) => {
    ;(self as unknown as { postMessage: (msg: unknown, transfer: ArrayBuffer[]) => void }).postMessage(done, transfer)
  }
  const take = createPageWorkshop(send)
  ;(self as unknown as { onmessage: (event: MessageEvent<PageOrder>) => void }).onmessage = event => take(event.data)
}
