/** Every request of the interface to the core, counted by its command until the next record is made of them. Only how
 * often, how long and how much: never what was asked or answered. */
interface Uses { times: number[]; count: number; sent: number; received: number }
const uses = new Map<string, Uses>()
const listeners = new Set<() => void>()
/** The median is taken from so many of a command's requests. */
const SAMPLES = 256

/** About how long this is as JSON. A long list is judged by some of what is in it, so that it costs next to nothing. */
export function aboutBytes(value: unknown): number {
  if (typeof value === 'string') return value.length + 2
  if (typeof value === 'number') return Number.isInteger(value) ? 4 : 18
  if (value === null || typeof value !== 'object') return value === undefined ? 0 : 4
  if (Array.isArray(value) || ArrayBuffer.isView(value)) {
    const list = value as ArrayLike<unknown>, step = Math.max(1, Math.floor(list.length / 16))
    let sum = 0, seen = 0
    for (let at = 0; at < list.length; at += step) { sum += aboutBytes(list[at]) + 1; seen += 1 }
    return seen ? 2 + Math.round(sum / seen * list.length) : 2
  }
  let sum = 2
  for (const [name, item] of Object.entries(value)) sum += name.length + 4 + aboutBytes(item)
  return sum
}

/** A record of what happened is no happening of its own: such a request is counted without being announced. */
export function noteRequest(command: string, took: number, asked: unknown, answered: unknown, announce = true): void {
  const own = uses.get(command) ?? { times: [], count: 0, sent: 0, received: 0 }
  own.count += 1
  own.times[(own.count - 1) % SAMPLES] = took
  own.sent += asked === undefined ? 0 : aboutBytes(asked)
  own.received += aboutBytes(answered)
  uses.set(command, own)
  if (announce) for (const listener of listeners) listener()
}

export function onRequest(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export interface RequestSummary { count: number; median_ms: number; longest_ms: number; about_bytes_received: number; about_bytes_sent: number }

/** What was asked since the last time this was called, the most often asked first. */
export function takeRequests(): Record<string, RequestSummary> {
  const found = [...uses].sort((a, b) => b[1].count - a[1].count)
  uses.clear()
  return Object.fromEntries(found.map(([command, { times, count, sent, received }]) => {
    const sorted = [...times].sort((a, b) => a - b)
    return [command.replace(/[^\w.-]/g, '.'), { count, median_ms: Math.round(sorted[Math.floor(sorted.length / 2)]), longest_ms: Math.round(sorted.at(-1)!), about_bytes_received: received, about_bytes_sent: sent }]
  }))
}
