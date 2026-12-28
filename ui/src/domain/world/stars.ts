import catalog from './stars.json'

/** Every star that can be seen without a telescope, from the Yale Bright Star Catalogue: where it stands in
 * the sky, how bright it is, and its color. Written by `tools/world-gazetteer/build_stars.py`. */
export interface Star {
  /** On a sphere around the Earth: toward the point of spring, a quarter turn east of it, and north. */
  readonly x: number
  readonly y: number
  readonly z: number
  /** Its magnitude: the smaller, the brighter. */
  readonly bright: number
  /** Its color index: blue below nothing, yellow like the sun at 0.65, red from 1.4 on. */
  readonly tint: number
  readonly name: string | null
}

const BYTES = 6

/** The brightest first. */
export const STARS: readonly Star[] = (() => {
  const packed = Uint8Array.from(atob(catalog.stars), letter => letter.charCodeAt(0))
  const view = new DataView(packed.buffer)
  const names = catalog.names as Readonly<Record<string, string>>
  return Array.from({ length: packed.length / BYTES }, (_, nth) => {
    const at = nth * BYTES
    const [turn, up] = [view.getUint16(at, true) / 65536 * Math.PI * 2, view.getInt16(at + 2, true) / 32767 * Math.PI / 2]
    return { x: Math.cos(up) * Math.cos(turn), y: Math.cos(up) * Math.sin(turn), z: Math.sin(up), bright: packed[at + 4] / 10 - 2, tint: packed[at + 5] / 10 - 0.4, name: names[nth] ?? null }
  })
})()
