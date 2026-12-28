/** Whatever sounds is started here, so that it is known when nothing does. */
export interface Sounding {
  /** Has something begin at a moment of the context's clock, and end at another where it does not end by itself. `from` is
   * how many seconds into it, and `done` puts away what was made for it alone. */
  play: (source: AudioScheduledSourceNode, at: number, how?: { until?: number; from?: number; done?: () => void }) => void
  /** Whether anything sounds or is about to. */
  any: () => boolean
}

export function createSounding(): Sounding {
  const all = new Set<AudioScheduledSourceNode>()
  return {
    play(source, at, { until, from, done } = {}) {
      all.add(source)
      source.onended = () => { all.delete(source); done?.() }
      if (from === undefined) source.start(at); else (source as AudioBufferSourceNode).start(at, from)
      if (until !== undefined) source.stop(until)
    },
    any: () => all.size > 0,
  }
}
