import { hash2 } from '../../../domain/world/noise'
import type { Plot } from './garden'
import type { Prop } from './furniture'
import { thicket } from './thorns'

/** The brambles at the end of the rows. In each row there is one that the beetles come out from behind, and one before it. */
export interface Bramble { row: number; before: boolean; x: number; foot: number; prop: Prop }

export function bramblesOf({ width, rows, hedge }: Plot): Bramble[] {
  return rows.flatMap((foot, row): Bramble[] => {
    const aside = (nth: number, most: number) => Math.round((hash2(row, nth, 41) - 0.5) * most)
    return [
      { row, before: false, x: width - Math.round(hedge * 0.42) + aside(1, 9), foot: foot - 9 + aside(2, 4), prop: thicket('high', row * 3 + 2) },
      {
        row, before: true, x: width + (width < 300 ? 11 : 4) + aside(3, 8), foot: foot + 9 + aside(4, 4),
        prop: thicket(row % 2 ? 'high' : 'low', row * 2 + 1),
      },
    ]
  })
}
