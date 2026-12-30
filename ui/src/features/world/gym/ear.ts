import { CONTINUOUS_RECORDING_POLICY, type InspectionSpectrogram } from '../../../generated/contracts'

/** Listens to somebody who says one thing after the other, and counts what is over. It goes by nothing but how loud it is, so it
 * knows of no language, and what was said is found out later. What a voice is it tells by the room, as the recorder does that
 * ends a take by itself (native/src/speech/recording/segmentation.rs). */

const { defaultThresholdDb: UNKNOWN_ROOM, overTheRoomDb: OVER_THE_ROOM, roomThresholdsDb: [LEAST, MOST] } = CONTINUOUS_RECORDING_POLICY
/** What is so much quieter than the loudest of a word is a pause. It is more than between two takes, because a word has soft ends
 * and a pause is far shorter here. With 25 as there, real voices fell apart in the middle of a phrase, and with 40 a loud room was
 * taken for a voice. */
const PAUSE_BELOW = 32
/** So many pictures of the sound are enough to know a room by, and so many at most are remembered. */
const ROOM = [5, 100] as const
/** Anything shorter is a click or a breath, in seconds. */
const VOICE = 0.1
/** While a device starts it may send nothing at all, which says nothing about the room. */
const [NOTHING, STARTING] = [-99.9, 0.5]

export interface Ear {
  /** Hears whatever is new since the last time. Gives how many things have been said by now. */
  hear: (data: Pick<InspectionSpectrogram, 'frameStartSeconds' | 'bins'>) => number
  /** Somebody is saying something right now. */
  readonly speaking: boolean
}

/** How loud all of one picture is together. */
const loudness = (bins: readonly (number | null)[]) => 10 * Math.log10(bins.reduce<number>((sum, db) => sum + (db === null ? 0 : 10 ** (db / 10)), 1e-12))

/** `pause` is how long it has to be quiet before something is over, in seconds. */
export function createEar(pause: number): Ear {
  let [last, first, count, loudest]: [number, number | null, number, number] = [-1, null, 0, -Infinity]
  const room: number[] = []
  /** Since when somebody may be speaking, whether that is a voice by now, and since when it has been quiet again. */
  let [since, voice, quiet]: [number | null, boolean, number | null] = [null, false, null]
  const threshold = () => {
    const quieter = [...room].sort((a, b) => a - b)[Math.floor((room.length - 1) / 5)]
    const over = room.length < ROOM[0] ? UNKNOWN_ROOM : Math.min(MOST, Math.max(LEAST, quieter + OVER_THE_ROOM))
    return voice ? Math.max(over, Math.min(loudest - PAUSE_BELOW, MOST)) : over
  }
  return {
    get speaking() { return voice },
    hear({ frameStartSeconds, bins }) {
      for (let nth = 0; nth < bins.length; nth += 1) {
        const at = frameStartSeconds[nth]
        if (at <= last) continue
        const loud = loudness(bins[nth]), speaks = loud > threshold()
        last = at
        first ??= at
        if (!voice) {
          if (at - first >= STARTING || bins[nth].some(db => db !== null && db > NOTHING)) { room.push(loud); if (room.length > ROOM[1]) room.shift() }
          if (!speaks) { since = null; continue }
          since ??= at
          loudest = since === at ? loud : Math.max(loudest, loud)
          if (at - since >= VOICE) [voice, quiet] = [true, null]
          continue
        }
        loudest = Math.max(loudest, loud)
        if (speaks) { quiet = null; continue }
        quiet ??= at
        if (at - quiet < pause) continue
        count += 1;
        [since, voice, quiet] = [null, false, null]
      }
      return count
    },
  }
}
