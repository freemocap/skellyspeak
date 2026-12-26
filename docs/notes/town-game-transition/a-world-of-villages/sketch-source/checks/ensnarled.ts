import { RAMPS } from '@art/palette'
import { sprite, stamp } from '@art/pixels'
import { hamlet } from '@globe/ornaments'
import { sight, twice } from '../sights'
import { snare } from '../world/snared'
/** Free, caught, and on the way from the one to the other. */
export default () => {
  const all = [twice(hamlet('white', 'clay', 3, false)), twice(hamlet('cobalt', 'thatch', 1, false)), sight('bus'), sight('cenote'), sight('ceiba'), sight('volcano'), sight('lighthouse')], sheet = sprite(80 * 7, 68 * 4)
  sheet.data.fill(RAMPS.meadow[3])
  all.forEach((art, i) => [null, { grown: 1 }, { bloom: RAMPS.pink, grown: 1 }, { bloom: RAMPS.gold, grown: .45 }].forEach((o, row) => { const s = o ? snare(art, i + 4, o) : { art, dx: 0, dy: 0 }; stamp(sheet, s.art, i * 80 + 40 - s.dx - (art.width >> 1), row * 68 + 62 + (o ? 4 : 0) - s.art.height) }))
  return { ensnarled: { art: sheet, scale: 2 } }
}
