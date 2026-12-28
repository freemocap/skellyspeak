import { expect, it } from 'vitest'
import { worldCatalog } from '../../../../tests/fixtures/world'
import { localLooks } from '../overland/local'
import { cityscape, PLAIN, windowsIn, type CityLook, type CitySize } from './cityscape'

const SIZES: readonly CitySize[] = [0, 1, 2, 3, 4, 5]
/** How many pixels are drawn at all. */
const drawn = ({ data }: { data: Uint32Array }) => data.reduce((sum, color) => sum + Number(color >>> 24 > 0), 0)

it('grows with the people who live there', () => {
  const all = SIZES.map(size => cityscape(3, size, PLAIN))
  for (let nth = 1; nth < all.length; nth += 1) {
    expect(all[nth].width).toBeGreaterThan(all[nth - 1].width)
    expect(all[nth].height).toBeGreaterThan(all[nth - 1].height)
    expect(drawn(all[nth])).toBeGreaterThan(drawn(all[nth - 1]))
  }
  // The largest cannot be taken for the one below it, let alone for a village.
  expect(drawn(all[5])).toBeGreaterThan(8 * drawn(all[0]))
})

it('is the same city every time, and not the same as its neighbor', () => {
  expect([...cityscape(3, 4, PLAIN).data]).toEqual([...cityscape(3, 4, PLAIN).data])
  expect([...cityscape(4, 4, PLAIN).data]).not.toEqual([...cityscape(3, 4, PLAIN).data])
})

it('looks like the part of the world it is in', () => {
  const at = localLooks(worldCatalog.regions.regions)
  const [cairo, kyoto, moscow, lima] = [[30.04, 31.24], [35.01, 135.77], [55.75, 37.62], [-12.05, -77.04]].map(([lat, lon]) => at({ lat, lon }))
  expect([cairo, kyoto, moscow].map(({ monument }) => monument)).toEqual(['minaret', 'pagoda', 'onions'])
  const pictures = [cairo, kyoto, moscow, lima].map(look => cityscape(3, 3, look).data.join())
  expect(new Set(pictures).size).toBe(4)
})

it('has windows to look into, and nothing that reaches down into the ground', () => {
  const MONUMENTS = [...new Set(worldCatalog.regions.regions.map(({ coordinates }) => localLooks(worldCatalog.regions.regions)(coordinates).monument))]
  expect(MONUMENTS.length).toBeGreaterThan(6)
  for (const monument of MONUMENTS) {
    const look: CityLook = { ...PLAIN, monument }
    const art = cityscape(7, 5, look)
    expect(windowsIn(art), monument).toBeGreaterThan(10)
    // Only the dark line around everything is below the foot.
    const colors = new Set(art.data.slice((art.height - 1) * art.width))
    expect(colors.size, monument).toBeLessThanOrEqual(3)
  }
})
