/** Where on a way he walks, and where he takes the boat. The whole way is looked through before he sets off, so that he
 * does not hop in and out of it for a river, for a bay or for an island that hardly anybody can see from up there. */

/** A part of a way that is all land or all water, in kilometers from where the way begins. */
export interface Stretch { from: number; to: number; wet: boolean }

/** Goes along a way of `far` kilometers in steps, and finds every coast between two of them. */
export function stretchesOf(far: number, step: number, wet: (km: number) => boolean): Stretch[] {
  const list: Stretch[] = [{ from: 0, to: far, wet: wet(0) }], steps = Math.ceil(far / step)
  for (let nth = 1; nth <= steps; nth += 1) {
    const last = list[list.length - 1], here = far * nth / steps
    if (wet(here) === last.wet) continue
    let [before, after] = [far * (nth - 1) / steps, here]
    for (let halves = 0; halves < 4; halves += 1) { const middle = (before + after) / 2; if (wet(middle) === last.wet) before = middle; else after = middle }
    last.to = after
    list.push({ from: after, to: far, wet: !last.wet })
  }
  return list
}

/** How often he may change at all on one way. */
const MOST = 7

/** Leaves out what is shorter than `least` kilometers, the shortest first: he goes over it as over what lies around it. */
export function lasting(stretches: readonly Stretch[], least: number): Stretch[] {
  const list = [...stretches]
  while (list.length > 1) {
    let short = 0
    for (let nth = 1; nth < list.length; nth += 1) if (list[nth].to - list[nth].from < list[short].to - list[short].from) short = nth
    const { from, to, wet } = list[short]
    if (to - from >= least && list.length <= MOST) break
    const [before, after] = [list[short - 1], list[short + 1]]
    list.splice(before ? short - 1 : short, 1 + Number(before !== undefined) + Number(after !== undefined), { from: before?.from ?? from, to: after?.to ?? to, wet: !wet })
  }
  return list
}
