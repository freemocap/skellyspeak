import { RAMPS, type Color } from './palette'
import { fromRows, outline, sprite, stamp, type Sprite } from './pixels'

/** A pigeon as they walk about on every square: standing, with its head forward for a step, picking something up, and in the air. */

const KEY: Record<string, Color> = {
  g: RAMPS.slate[3], s: RAMPS.slate[4], S: RAMPS.slate[5], d: RAMPS.slate[1], v: RAMPS.violet[2], t: RAMPS.teal[3], k: RAMPS.black[0], b: RAMPS.black[3], r: RAMPS.red[3], w: RAMPS.white[5],
}
const STANDS = [
  '............ggg...',
  '...........ggwkg..',
  '...........gggggb.',
  '...........tvtg...',
  '.....sssss.vtvt...',
  '...sSSSSSssstvs...',
  '..sSSssSSSSsssss..',
  '.gsdssdSSSSsssss..',
  'gggsdssdssssssg...',
  'dggggsssssssgg....',
  '.dd..ggggggg......',
  '......r..r........',
  '.....rr.rr........',
]
const STEPS = [
  '.............ggg..',
  '............ggwkg.',
  '...........gggggb.',
  '...........tvtg...',
  '.....sssss.vtvt...',
  '...sSSSSSssstvs...',
  '..sSSssSSSSsssss..',
  '.gsdssdSSSSsssss..',
  'gggsdssdssssssg...',
  'dggggsssssssgg....',
  '.dd..ggggggg......',
  '.....r....r.......',
  '....rr...rr.......',
]
const PICKS = [
  '..................',
  '..................',
  '..................',
  '.....ssss.........',
  '...sSSSSSsss......',
  '..sSSssSSSSssv....',
  '.gsdssdSSSSsstv...',
  'gggsdssdssssvtvt..',
  'dggggsssssssgtgg..',
  '.dd..gggggggggwkg.',
  '......r..r..ggggg.',
  '.....rr.rr.....bb.',
]
const UP = [
  '......ss..........',
  '.....sSSs.........',
  '.....sSSSs........',
  '.....dsSSSs..ggg..',
  '......dsSSs.ggwkg.',
  '.......sSSssggggb.',
  '....sssssSstvg....',
  '.ggggssssssstv....',
  'dgggsssssssss.....',
  '.dd..ggggggg......',
]
const DOWN = [
  '.............ggg..',
  '............ggwkg.',
  '....sssssss.ggggb.',
  '.ggggssssSSstvg...',
  'dgggsssSSSSSstv...',
  '.dd..gsSSSSSss....',
  '......sSSSSs......',
  '......sSSSd.......',
  '.....sSSSd........',
  '.....sdd..........',
]
const POSES = { stands: STANDS, steps: STEPS, picks: PICKS, up: UP, down: DOWN } as const
export type PigeonPose = keyof typeof POSES
/** Its feet are at the lower edge of the picture. */
export function pigeon(pose: PigeonPose, left = false): Sprite {
  const inner = fromRows(POSES[pose], KEY), art = sprite(inner.width + 2, inner.height + 2)
  stamp(art, inner, 1, 1, left)
  outline(art, RAMPS.black[0], RAMPS.shingle[0])
  return art
}
