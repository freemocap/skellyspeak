import { drained, paced } from '../../../domain/world/work'
import { paintingLand, type LandArt, type LandOrder } from './land'

/** Paints the ground of a village beside the page, which goes on moving meanwhile. Where there is no worker, or it fails,
 * the page paints it itself, a little at a time. */

type Asked = { id: number; order: LandOrder }
type Made = { id: number; art: LandArt } | { id: number; failed: string }

/** So long after the last village it is let go. */
const IDLE = 30_000
let worker: Worker | null = null
let broken = false
let ids = 0
let resting = 0
const waiting = new Map<number, (art: LandArt | null) => void>()

function end(): void {
  clearTimeout(resting)
  worker?.terminate()
  worker = null
  for (const answer of waiting.values()) answer(null)
  waiting.clear()
}
function start(): Worker | null {
  if (worker || broken || typeof Worker === 'undefined') return worker
  try {
    worker = new Worker(new URL('./land-worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<Made>) => {
      if ('failed' in data) console.error(data.failed)
      waiting.get(data.id)?.('art' in data ? data.art : null)
      waiting.delete(data.id)
      if (waiting.size === 0) resting = window.setTimeout(end, IDLE)
    }
    worker.onerror = () => { broken = true; end() }
  } catch { broken = true }
  return worker
}

export async function layLand(order: LandOrder, breathe: () => Promise<void>): Promise<LandArt> {
  const painter = start()
  const art = painter && await new Promise<LandArt | null>(answer => {
    clearTimeout(resting)
    const id = ++ids
    waiting.set(id, answer)
    painter.postMessage({ id, order } satisfies Asked)
  })
  return art ?? paced(paintingLand(order), breathe)
}

// Only inside the worker, never on the page.
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) {
  const send = (made: Made, transfer: ArrayBuffer[] = []) => (self as unknown as { postMessage: (made: Made, transfer: ArrayBuffer[]) => void }).postMessage(made, transfer)
  ;(self as unknown as { onmessage: (event: MessageEvent<Asked>) => void }).onmessage = ({ data: { id, order } }) => {
    try { const art = drained(paintingLand(order)); send({ id, art }, [art.land, ...art.waves].map(({ data }) => data.buffer as ArrayBuffer)) }
    catch (error) { send({ id, failed: String((error as Error).stack ?? error) }) }
  }
}
