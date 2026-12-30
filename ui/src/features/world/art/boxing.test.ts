import { expect, it } from 'vitest'
import { BAG, bagSkin, gloveOf, stationPicture } from './boxing'
import { CLEAR } from './palette'
import type { Sprite } from './pixels'

const SIX = [1, 2, 3, 4, 5, 6] as const
const tones = ({ data }: Sprite) => [...data].join(' ')
const mirrored = ({ width, height, data }: Sprite) => Array.from({ length: width * height }, (_, n) => data[Math.floor(n / width) * width + width - 1 - n % width] !== CLEAR)

it('has a sign of its own for each punch, and those of the right hand come from the other side', () => {
  expect(new Set(SIX.map(which => tones(gloveOf(which)))).size).toBe(6)
  for (const [left, right] of [[3, 4], [5, 6]] as const) expect(mirrored(gloveOf(left))).toEqual([...gloveOf(right).data].map(tone => tone !== CLEAR))
})

it('has a picture for each thing in the gym, all of one size', () => {
  const pictures = (['bar', 'bag', 'speed_bag'] as const).map(stationPicture)
  expect(new Set(pictures.map(tones)).size).toBe(3)
  expect(new Set(pictures.map(({ width, height }) => `${width} ${height}`)).size).toBe(1)
})

it('gives way where a fist is in the bag, and comes out around it', () => {
  const wide = (dents: Parameters<typeof bagSkin>[0]) => {
    const { spots } = bagSkin(dents), at: number[] = []
    for (let n = 0; n < spots.length; n += 3) if (Math.abs(spots[n + 2]) < 0.02) at.push(Math.hypot(spots[n], spots[n + 1]))
    return at
  }
  const [whole, dented] = [wide([]), wide([{ turn: 0, up: 0, deep: 0.05 }])]
  expect(Math.min(...whole)).toBeGreaterThan(BAG.thick * 0.96)
  expect(Math.min(...dented)).toBeLessThan(BAG.thick * 0.65)
  expect(Math.max(...dented)).toBeGreaterThan(Math.max(...whole) + 0.005)
})
