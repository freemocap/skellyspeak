import { noise2, seedFrom } from '../../../domain/world/noise'
import type { TownSetting } from '../../../domain/world/town'
import type { PersonLook, RegionLook } from '../../../generated/contracts'
import { building } from './buildings'
import { plant } from './flora'
import { lamp, paperLantern } from './furniture'
import { RAMPS, mix } from './palette'
import { PERSON, person } from './people'
import { crop, put, shade, sprite, stamp, type Sprite } from './pixels'
import { buildingLook, snowed } from './stage'

/** One place at a glance: its house, its trees, its light and the people who live
 * there, framed like a picture postcard. Used wherever a region is offered. */
export const POSTCARD = { width: 112, height: 84 } as const
/** Wide enough for the whole village to line up in. */
export const GROUP_WIDTH = 148

const H = POSTCARD.height
const HORIZON = 51
/** Where the house's front wall meets the ground. */
const DOORSTEP = 71

function sky(target: Sprite, seed: number): void {
  const ramp = RAMPS.sky
  for (let y = 0; y < HORIZON + 6; y += 1) for (let x = 0; x < target.width; x += 1) {
    const t = y / HORIZON + (((x + y) & 1) - 0.5) * 0.07
    put(target, x, y, t < 0.3 ? mix(ramp[3], ramp[4], 0.25) : t < 0.62 ? ramp[4] : mix(ramp[4], ramp[5], 0.7))
    // Flat-bottomed fair-weather clouds.
    const bank = noise2(x / 15, y / 5.5, seed + 11) * 0.7 + noise2(x / 6, y / 3, seed + 12) * 0.3
    if (y > 4 && y < 26 && bank > 0.68) put(target, x, y, noise2(x / 15, (y + 2) / 5.5, seed + 11) * 0.7 + 0.13 < 0.58 ? ramp[5] : RAMPS.white[5])
  }
}

function distance(target: Sprite, setting: TownSetting, look: RegionLook, seed: number, snowy: boolean): void {
  const land = snowy ? RAMPS.snow : RAMPS[look.grass]
  const rock = RAMPS[look.cliff]
  for (let x = 0; x < target.width; x += 1) {
    if (setting === 'harbor') {
      for (let y = HORIZON - 9; y < HORIZON + 8; y += 1) {
        const glint = noise2(x / 5, y * 1.7, seed + 21)
        put(target, x, y, y === HORIZON - 9 ? RAMPS.water[2] : glint > 0.76 ? RAMPS.water[5] : y < HORIZON - 4 ? RAMPS.water[3] : RAMPS.water[4])
      }
      continue
    }
    if (setting === 'hillside') {
      const far = HORIZON - 14 - Math.round(noise2(x / 13, 3, seed + 22) * 19)
      for (let y = far; y < HORIZON + 6; y += 1) put(target, x, y, y - far < 4 && far < HORIZON - 23 ? RAMPS.snow[4] : mix(shade(rock, 0.64 - (noise2(x / 4, y / 5, seed + 23) - 0.4) * 0.5), RAMPS.sky[4], 0.5))
    }
    const near = HORIZON - 3 - Math.round(noise2(x / 24, 5, seed + 24) * 13)
    for (let y = near; y < HORIZON + 8; y += 1) put(target, x, y, mix(land[y === near ? 4 : (x + y) % 5 === 0 ? 2 : 3], RAMPS.sky[4], 0.28))
  }
}

function foreground(target: Sprite, look: RegionLook, seed: number, door: number, snowy: boolean): void {
  const land = snowy ? RAMPS.snow : RAMPS[look.grass]
  const stone = RAMPS[look.stone]
  for (let y = HORIZON; y < H; y += 1) for (let x = 0; x < target.width; x += 1) {
    const edge = HORIZON + 2 + Math.round((noise2(x / 9, 7, seed + 25) - 0.5) * 3)
    if (y < edge) continue
    const broad = noise2(x / 17, y / 9, seed + 26)
    put(target, x, y, broad > 0.6 ? mix(land[3], land[4], 0.6) : broad < 0.34 ? mix(land[3], land[2], 0.4) : land[3])
    if (noise2(x * 0.9, y * 0.9, seed + 27) > 0.86) put(target, x, y, land[2])
    const reach = 7 + (y - DOORSTEP) * 0.75
    const bend = door - (y - DOORSTEP) * 0.5
    if (y >= DOORSTEP && Math.abs(x - bend) < reach + (noise2(x / 2, y / 2, seed + 28) - 0.5) * 2.4) {
      const course = Math.floor(y / 4)
      put(target, x, y, y % 4 === 3 || (x + course * 3) % 7 === 6 ? stone[2] : shade(stone, 0.62 + noise2(Math.floor((x + course * 3) / 7), course, seed) * 0.3))
    }
  }
}

export interface PostcardPlan {
  look: RegionLook
  setting: TownSetting
  /** One stands by the path; more line up along the front. */
  people: readonly PersonLook[]
  id: string
  snowy: boolean
  width?: number
}

export function postcard({ look, setting, people, id, snowy, width = POSTCARD.width }: PostcardPlan): Sprite {
  const seed = seedFrom(id) % 100000
  const card = sprite(width, H)
  sky(card, seed)
  distance(card, setting, look, seed, snowy)
  const house = building('home', 1, buildingLook(look, 'home', seed), seed)
  const left = Math.round(width * 0.64)
  foreground(card, look, seed, left + house.door, snowy)
  const stand = (art: Sprite, x: number, y: number) => stamp(card, art, Math.round(x - art.width / 2), y - art.height + 2)
  const tree = (index: number, size: number) => plant(look.trees[index % look.trees.length], seed + index * 31, size, snowy)
  stand(tree(1, 0.9), width * 0.3, 60)
  stand(tree(2, 0.86), width - 3, 62)
  const front = snowy ? snowed(house.art, seed, 7) : house.art
  stamp(card, front, left - house.anchor.x, DOORSTEP - house.anchor.y)
  stand(tree(0, 1.04), 12, 74)
  const light = look.lamp === 'paper' ? paperLantern(RAMPS[look.accents[0]]) : lamp()
  if (people.length === 1) {
    stand(plant(look.shrubs[0], seed + 5, 1, snowy), 40, 76)
    stamp(card, light.art, width - 11 - light.anchor.x, 78 - light.anchor.y)
    stamp(card, person(people[0], 'down', 0), left - 18 - PERSON.anchorX, 80 - PERSON.anchorY)
    return card
  }
  stamp(card, light.art, width - 9 - light.anchor.x, 72 - light.anchor.y)
  const step = (width - 26) / Math.max(1, people.length - 1)
  people.forEach((look, index) => stamp(card, person(look, 'down', 0), Math.round(13 + index * step) - PERSON.anchorX, 80 + (index % 2) - PERSON.anchorY))
  return card
}

/** The part of a postcard that says most when there is little room: the house and
 * whoever is standing by it. */
export function closeUp(card: Sprite, width: number, height: number): Sprite {
  const left = Math.min(card.width - width, Math.round(card.width * 0.64) - Math.round(width * 0.7))
  return crop(card, left, H - height - 1, width, height)
}
