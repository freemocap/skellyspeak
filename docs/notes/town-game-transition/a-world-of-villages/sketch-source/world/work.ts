import { unpackGlobe, type At, type Globe } from './earth'
import { PH, PW, onPage, pageAt, paintPage, type Page } from './page'
import { buffersOf, makeZone, type Ask, type Made } from './zone'

/** Throwaway: everything that takes more than a moment, away from the screen. Land somebody is about to walk into goes before the next page. */
export type Job = { id: number; page: [number, number] } | { id: number; zone: Ask }
export type Order = { globe: Uint8Array; places: At[] } | { job: Job }
export type Done = { id: number; page: Page } | { id: number; zone: Made } | { id: number; failed: string } | { id: number; late: true }

export function workshop(post: (done: Done, give: ArrayBuffer[]) => void): (order: Order) => void {
  let globe: Globe | null = null, places: At[] = [], running = false; const waiting: { job: Job; steps: Generator<void, Page | Made, void> | null }[] = [], turns = new MessageChannel(); turns.port1.onmessage = () => work()
  function work(): void {
    if (!globe) { running = false; return } const next = waiting.find(w => 'zone' in w.job) ?? waiting[0]; if (!next) { running = false; return }
    try {
      next.steps ??= 'page' in next.job ? start(next.job.page) : makeZone(next.job.zone); const until = performance.now() + 14; let step = next.steps.next(); while (!step.done && performance.now() < until) step = next.steps.next()
      if (step.done) { waiting.splice(waiting.indexOf(next), 1); const made = step.value; if ('live' in made && 'at' in made) post({ id: next.job.id, page: made }, [made.live.buffer, made.pale.buffer, made.rag.buffer] as ArrayBuffer[]); else post({ id: next.job.id, zone: made as Made }, buffersOf(made as Made)) }
    } catch (error) { waiting.splice(waiting.indexOf(next), 1); post({ id: next.job.id, failed: String((error as Error).stack ?? error) }, []) }
    turns.port2.postMessage(null)
  }
  function start([row, col]: [number, number]): Generator<void, Page, void> { const at = pageAt(row, col); return paintPage(at, globe!, places.map(p => onPage(at, p.lat, p.lon)).filter(p => p.x > -2 && p.y > -2 && p.x < PW + 2 && p.y < PH + 2)) }
  return order => { if ('globe' in order) { globe = unpackGlobe(order.globe); places = order.places } else {
    // Whoever scrolls on does not need the pages they have passed.
    if ('page' in order.job) for (const w of [...waiting]) if ('page' in w.job && !w.steps) { waiting.splice(waiting.indexOf(w), 1); post({ id: w.job.id, late: true }, []) }
    waiting.push({ job: order.job, steps: null }) } if (!running && waiting.length) { running = true; turns.port2.postMessage(null) } }
}
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) { const take = workshop((done, give) => (self as unknown as { postMessage: (m: unknown, t: ArrayBuffer[]) => void }).postMessage(done, give)); self.onmessage = e => take(e.data) }
