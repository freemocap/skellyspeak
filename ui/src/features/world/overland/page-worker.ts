import type { Globe } from '../../../domain/world/globe-grid'
import type { At } from '../../../domain/world/land'
import { decodeOutlines, landIn, type Outline, type Window } from '../../../domain/world/outlines'
import { paced } from '../../../domain/world/work'
import { countsFor } from '../../../platform/diagnostics/resources'
import { breathe } from '../art/canvas'
import { paintLeaf, type Leaf, type LeafAsk } from './leaf'
import { PH, PW, onPage, pageAt, paintSurvey, surveyPage, type Page, type Survey } from './page'

/** Paints overland map pages, and the finer leaves of them, off the main thread in a module Web Worker,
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
  | { kind: 'leaf'; job: PageJob; ask: LeafAsk }
  | { kind: 'coast'; id: number; window: Window }

export type PageDone =
  | { kind: 'ready' }
  | { kind: 'page'; id: number; page: Page; /** How much memory its surveys take. */ surveyed: number }
  | { kind: 'leaf'; id: number; leaf: Leaf; surveyed: number }
  | { kind: 'coast'; id: number; coast: Coast }
  | { kind: 'late'; id: number }
  | { kind: 'failed'; id: number; message: string }

/** Where the land is in a part of the globe, finer than its grid: how much of each cell, from 0 to 255. */
export interface Coast { window: Window; land: Uint8Array }
const coastIn = (outlines: readonly Outline[], window: Window): Coast => ({ window, land: Uint8Array.from(landIn(outlines, window), share => Math.round(share * 255)) })

/** How many surveys are kept: a page and all of its leaves are painted from the same one. */
const SURVEYS = 3
/** Whoever paints pages and leaves, on either side: it looks at the land of a page once. */
function createPainter(globe: Land, outlines: readonly Outline[], places: readonly At[]) {
  const surveys = new Map<string, Survey>()
  function* surveyed({ row, col }: PageJob): Generator<void, Survey, void> {
    const at = pageAt(row, col), known = surveys.get(at.key)
    const survey = known ?? (yield* surveyPage(at, globe, outlines, places.map(p => onPage(at, p.lat, p.lon)).filter(p => p.x > -2 && p.y > -2 && p.x < PW + 2 && p.y < PH + 2)))
    surveys.delete(at.key)
    surveys.set(at.key, survey)
    if (surveys.size > SURVEYS) surveys.delete(surveys.keys().next().value!)
    return survey
  }
  return {
    *page(job: PageJob): Generator<void, Page, void> { return yield* paintSurvey(yield* surveyed(job)) },
    *leaf(job: PageJob, ask: LeafAsk): Generator<void, Leaf, void> { return yield* paintLeaf(yield* surveyed(job), ask) },
    get bytes(): number { return [...surveys.values()].reduce((sum, { bytes }) => sum + bytes, 0) },
  }
}

interface Pending {
  job: PageJob
  /** The leaf that is wanted, or the whole page. */
  ask: LeafAsk | null
  steps: Generator<void, Page | Leaf, void> | null
}

/** Runs queued page jobs in ~14 ms slices so incoming cancellations supersede stale jobs. */
export function createPageWorkshop(post: (done: PageDone, transfer: ArrayBuffer[]) => void): (order: PageOrder) => void {
  let painter: ReturnType<typeof createPainter> | null = null
  let outlines: Outline[] = []
  let running = false
  const queue: Pending[] = []
  const channel = new MessageChannel()
  channel.port1.onmessage = () => step()

  function step(): void {
    if (!painter || !queue.length) {
      running = false
      return
    }
    const next = queue[0]
    try {
      next.steps ??= next.ask ? painter.leaf(next.job, next.ask) : painter.page(next.job)
      const until = performance.now() + 14
      let res = next.steps.next()
      while (!res.done && performance.now() < until) res = next.steps.next()
      if (res.done) {
        queue.shift()
        const made = res.value, surveyed = painter.bytes
        if ('wet' in made) post({ kind: 'leaf', id: next.job.id, leaf: made, surveyed }, [made.pixels.buffer, made.wet.buffer] as ArrayBuffer[])
        else post(
          { kind: 'page', id: next.job.id, page: made, surveyed },
          [made.tones.buffer, made.live.buffer, made.pale.buffer, made.rag.buffer] as ArrayBuffer[],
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
      outlines = decodeOutlines(order.outlines)
      painter = createPainter(order.land, outlines, order.places)
      post({ kind: 'ready' }, [])
      return
    }
    if (order.kind === 'coast') {
      const coast = coastIn(outlines, order.window)
      post({ kind: 'coast', id: order.id, coast }, [coast.land.buffer as ArrayBuffer])
      return
    }
    if (order.kind === 'leaf') queue.push({ job: order.job, ask: order.ask, steps: null })
    else {
      // Drop unstarted older jobs when the camera moves on.
      for (let i = queue.length - 1; i >= 0; i -= 1) {
        if (!queue[i].steps && !queue[i].ask) {
          const dropped = queue.splice(i, 1)[0]
          post({ kind: 'late', id: dropped.job.id }, [])
        }
      }
      // Its leaves can wait: without the page there is nothing to be seen at all.
      queue.splice(queue[0]?.steps ? 1 : 0, 0, { job: order.job, ask: null, steps: null })
    }
    if (!running && painter) {
      running = true
      channel.port2.postMessage(null)
    }
  }
}

export interface PageClient {
  request: (row: number, col: number) => Promise<Page | null>
  /** A part of a page from closer by. */
  leaf: (row: number, col: number, ask: LeafAsk) => Promise<Leaf | null>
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
  let painter: ReturnType<typeof createPainter> | null = null
  let surveyed = 0
  let uncount = () => {}
  const waiting = new Map<number, (page: Page | null) => void>()
  const leaves = new Map<number, (leaf: Leaf | null) => void>()
  const coasts = new Map<number, (coast: Coast | null) => void>()
  /** Whoever paints here, where there is no worker. */
  const onPageItself = () => painter ??= createPainter(globe, outlines ??= decodeOutlines(packed), places)

  const switchToFallback = () => {
    if (fallbackMode) return
    fallbackMode = true
    uncount()
    if (worker) {
      worker.terminate()
      worker = null
    }
    letDown()
  }
  /** Nobody is going to answer any more. */
  const letDown = () => {
    for (const resolve of [...waiting.values(), ...leaves.values(), ...coasts.values()]) resolve(null)
    waiting.clear()
    leaves.clear()
    coasts.clear()
  }

  if (typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./page-worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (event: MessageEvent<PageDone>) => {
        const done = event.data
        if (done.kind === 'ready') return
        if (done.kind === 'coast') { coasts.get(done.id)?.(done.coast); coasts.delete(done.id); return }
        if (done.kind === 'failed') console.error(done.message)
        if ('surveyed' in done) surveyed = done.surveyed
        waiting.get(done.id)?.(done.kind === 'page' ? done.page : null)
        leaves.get(done.id)?.(done.kind === 'leaf' ? done.leaf : null)
        waiting.delete(done.id)
        leaves.delete(done.id)
      }
      worker.onerror = () => switchToFallback()
      // It has a copy of its own, for as long as it is there.
      const { ground, relief, offshore } = globe
      uncount = countsFor('map worker', () => ground.byteLength + relief.byteLength + offshore.byteLength + packed.byteLength + surveyed)
      worker.postMessage({ kind: 'init', land: { ground, relief, offshore }, outlines: packed, places: places.map(p => ({ lat: p.lat, lon: p.lon })) } satisfies PageOrder)
    } catch {
      switchToFallback()
    }
  } else {
    fallbackMode = true
  }

  return {
    request(row: number, col: number): Promise<Page | null> {
      if (fallbackMode || !worker) return paced(onPageItself().page({ id: 0, row, col }), breathe, 8)
      return new Promise(resolve => {
        const id = ++nextId
        waiting.set(id, resolve)
        worker!.postMessage({ kind: 'job', job: { id, row, col } } satisfies PageOrder)
      })
    },
    leaf(row: number, col: number, ask: LeafAsk): Promise<Leaf | null> {
      if (fallbackMode || !worker) return paced(onPageItself().leaf({ id: 0, row, col }, ask), breathe, 8)
      return new Promise(resolve => {
        const id = ++nextId
        leaves.set(id, resolve)
        worker!.postMessage({ kind: 'leaf', job: { id, row, col }, ask } satisfies PageOrder)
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
      letDown()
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
