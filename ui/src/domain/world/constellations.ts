import drawn from './constellations.json'

/** The 88 constellations as they are usually joined: every number is a star of `STARS`. Written by
 * `tools/world-gazetteer/build_constellations.py`; the lines come from d3-celestial (see CONSTELLATIONS-LICENSE.txt). */
export interface Constellation {
  /** Its official sign, like `UMa`. */
  readonly id: string
  /** What it is called, by the language of the app. The English ones are the official Latin names. */
  readonly names: Readonly<Record<string, string>>
  readonly lines: readonly (readonly number[])[]
}

export const CONSTELLATIONS: readonly Constellation[] = drawn.figures
