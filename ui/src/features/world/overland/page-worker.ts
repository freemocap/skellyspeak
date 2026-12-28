import type { Globe } from '../../../domain/world/globe-grid'
import type { At } from '../../../domain/world/land'
import { decodeOutlines, landIn, type Outline, type Window } from '../../../domain/world/outlines'
import { paced } from '../../../domain/world/work'
import { countsFor } from '../../../platform/diagnostics/resources'
import { breathe } from '../art/canvas'
import { PH, PW, onPage, pageAt, paintPage, type Page } from './page'

/** Paints overland map pages off the main thread in a module Web Worker,
 * falling back cleanly to sliced `paced()` execution on the page if workers fail. */

export interface PageJob {
  id: number
  row: number
  col: number
}

/** What of the globe a page is painted from. */
type Land = Pick<Globe, 'ground' | 'relief' | 'offshore'>

export type PageOrder =
  | { kind: 'init'; land: Land; /** Where every coast and river runs, as it lies in its file. */ outlines: Uint8Array; places: At[] }
  | { kind: 'job'; job: PageJob }
  | { kind: 'coast'; id: number; window: Window }

export type PageDone =
  | { kind: 'ready' }
  | { kind: 'page'; id: number; page: Page }
  | { kind: 'coast'; id: number; coast: Coast }
  | { kind: 'late'; id: number }
  | { kind: 'failed'; id: number; message: string }

/** Where the land is in a part of the globe, finer than its grid: how much of each cell, from 0 to 255. */
export interface Coast { window: Window; land: Uint8Array }
const coastIn = (outlines: readonly Outline[], window: Window): Coast => ({ window, land: Uint8Array.from(landIn(outlines, window), share => Math.round(share * 255)) })

interface Pending {
  job: PageJob
  steps: Generator<void, Page, void> | null
}

/** Runs queued page jobs in ~14 ms slices so incoming cancellations supersede stale jobs. */
export function createPageWorkshop(post: (done: PageDone, transfer: ArrayBuffer[]) => void): (order: PageOrder) => void {
  let globe: Land | null = null
  let outlines: Outline[] = []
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
    return paintPage(at, globe!, outlines, on)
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
          [page.tones.buffer, page.live.buffer, page.pale.buffer, page.rag.buffer] as ArrayBuffer[],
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
      globe = order.land
      outlines = decodeOutlines(order.outlines)
      places = order.places
      post({ kind: 'ready' }, [])
      return
    }
    if (order.kind === 'coast') {
      const coast = coastIn(outlines, order.window)
      post({ kind: 'coast', id: order.id, coast }, [coast.land.buffer as ArrayBuffer])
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
  /** Where exactly the land is in a part of the globe. */
  coast: (window: Window) => Promise<Coast | null>
  dispose: () => void
}

/** Creates a page painter client using a module Web Worker when supported, or
 * falling back to sliced `paced()` execution on the page. */
export function createPageClient(globe: Globe, packed: Uint8Array, places: readonly At[]): PageClient {
  let nextId = 0
  let worker: Worker | null = null
  let fallbackMode = false
  let outlines: Outline[] | null = null
  let uncount = () => {}
  const waiting = new Map<number, (page: Page | null) => void>()
  const coasts = new Map<number, (coast: Coast | null) => void>()

  const runOnPage = (row: number, col: number): Promise<Page | null> => {
    const at = pageAt(row, col)
    const on = places
      .map(p => onPage(at, p.lat, p.lon))
      .filter(p => p.x > -2 && p.y > -2 && p.x < PW + 2 && p.y < PH + 2)
    outlines ??= decodeOutlines(packed)
    return paced(paintPage(at, globe, outlines, on), breathe, 8)
  }

  const switchToFallback = () => {
    if (fallbackMode) return
    fallbackMode = true
    uncount()
    if (worker) {
      worker.terminate()
      worker = null
    }
    for (const resolve of [...waiting.values(), ...coasts.values()]) resolve(null)
    waiting.clear()
    coasts.clear()
  }

  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./page-worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<PageDone>) => {
        const done = event.data
        if (done.kind === 'ready') return
        if (done.kind === 'coast') { coasts.get(done.id)?.(done.coast); coasts.delete(done.id); return }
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
      // It has a copy of its own, for as long as it is there.
      const { ground, relief, offshore } = globe
      uncount = countsFor('map worker', () => ground.byteLength + relief.byteLength + offshore.byteLength + packed.byteLength)
      worker.postMessage({ kind: 'init', land: { ground, relief, offshore }, outlines: packed, places: places.map(p => ({ lat: p.lat, lon: p.lon })) } satisfies PageOrder)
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
    coast(window: Window): Promise<Coast | null> {
      if (fallbackMode || !worker) return Promise.resolve(coastIn(outlines ??= decodeOutlines(packed), window))
      return new Promise(resolve => {
        const id = ++nextId
        coasts.set(id, resolve)
        worker!.postMessage({ kind: 'coast', id, window } satisfies PageOrder)
      })
    },
    dispose(): void {
      uncount()
      if (worker) {
        worker.terminate()
        worker = null
      }
      for (const resolve of [...waiting.values(), ...coasts.values()]) resolve(null)
      waiting.clear()
      coasts.clear()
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
