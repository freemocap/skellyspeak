import type { CafeItem } from '../../../generated/contracts'
import type { Standing } from './counter'

/** What stands on the tray, and who gets it. Nothing here knows of a screen. */

/** What stays on a tray that somebody has sent back: whatever they did order. The rest of it has to be another thing. */
export function kept(tray: readonly string[], wants: readonly CafeItem[]): string[] {
  const left = new Map(wants.map(({ good, count }) => [good, count]))
  return tray.filter(good => { const many = left.get(good) ?? 0; left.set(good, many - 1); return many > 0 })
}

const isAll = (tray: readonly string[], wants: readonly CafeItem[]) => tray.length === wants.reduce((sum, { count }) => sum + count, 0) && kept(tray, wants).length === tray.length

/** Whom he goes to with it, if nobody has said so: somebody who has ordered just that, and otherwise whoever has waited longest. */
export function whose(tray: readonly string[], standing: readonly Standing[]): number | undefined {
  const waiting = standing.filter(({ mood }) => mood !== 'glad').sort((one, other) => one.guest.nth - other.guest.nth)
  return (waiting.find(({ guest }) => isAll(tray, guest.wants)) ?? waiting[0])?.guest.nth
}
