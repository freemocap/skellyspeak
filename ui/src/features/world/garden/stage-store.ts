import { bytesIn, letGo, sheetOf } from '../art/canvas'
import type { Sprite } from '../art/pixels'

/** Finished pictures by name, with whatever is known of them, as many as are looked at again soon. The oldest one goes when there are too many. */
export type Kept<T> = Omit<T, 'art'> & { art: HTMLCanvasElement }
export interface Store {
  get: <T extends { art: Sprite }>(name: string, make: () => T) => Kept<T>
  /** The same for something that is put into the light of the hour: it is drawn once, and only lit again when the hour is another one. */
  lit: <T extends { art: Sprite }>(name: string, hour: string, make: () => T, light: (art: Sprite) => Sprite) => Kept<T>
  /** Something large that will be looked at before long is drawn while there is time for it, one with each `step`. */
  ahead: <T extends { art: Sprite }>(name: string, make: () => T) => void
  step: () => void
  bytes: () => number
  clear: () => void
}

/** Whatever was not asked for in the longest time goes first. */
function shelf<V>(most: number, goes: (value: V) => void) {
  const kept = new Map<string, V>()
  return {
    kept,
    get(name: string): V | undefined { const known = kept.get(name); if (known !== undefined) { kept.delete(name); kept.set(name, known) } return known },
    put(name: string, value: V): V {
      kept.set(name, value)
      if (kept.size > most) { const [oldest, gone] = kept.entries().next().value!; kept.delete(oldest); goes(gone) }
      return value
    },
  }
}

export function createStore(most: number): Store {
  const ready = shelf<{ art: HTMLCanvasElement }>(most, ({ art }) => letGo(art)), drawn = shelf<{ art: Sprite }>(most, () => {})
  let soon: { name: string; make: () => { art: Sprite } }[] = []
  const painted = <T extends { art: Sprite }>(made: T): Kept<T> => ({ ...made, art: sheetOf(made.art) })
  const get: Store['get'] = <T extends { art: Sprite }>(name: string, make: () => T) => (ready.get(name) ?? ready.put(name, painted(make()))) as Kept<T>
  return {
    get,
    lit: (name, hour, make, light) => get(
      `${name} ${hour}`,
      () => { const made = (drawn.get(name) ?? drawn.put(name, make())) as ReturnType<typeof make>; return { ...made, art: light(made.art) } }
    ),
    ahead(name, make) { soon.push({ name, make }) },
    step() { const next = soon.shift(); if (next && !drawn.kept.has(next.name)) drawn.put(next.name, next.make()) },
    bytes: () => bytesIn(...[...ready.kept.values()].map(({ art }) => art)) + [...drawn.kept.values()].reduce((sum, { art }) => sum + art.data.byteLength, 0),
    clear() { letGo(...[...ready.kept.values()].map(({ art }) => art)); ready.kept.clear(); drawn.kept.clear(); soon = [] },
  }
}
