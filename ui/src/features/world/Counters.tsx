import { useI18n } from '../../components/localization/i18n'
import type { MessageCoins } from '../../generated/contracts'
import { Glyph } from './PixelArt'

/** Beyond this many, hearts are counted rather than drawn. */
const ROW = 5

/** An amount of coins. With a sign it is what comes or goes, and without one what something costs.
 * `small` goes with small writing. */
export function Coins({ amount, signed = false, small = false }: { amount: number; signed?: boolean; small?: boolean }) {
  const tr = useI18n()
  return <span className="world-coins">
    <Glyph name="coin" scale={small ? 1 : undefined} />
    <span>{tr.number(amount, signed ? { signDisplay: 'always' } : undefined)}</span>
  </span>
}

/** What an answer brings, by how it was made. */
export const byWay = (tr: ReturnType<typeof useI18n>, pay: MessageCoins): [string, number][] => [
  [tr('You say your answer aloud'), pay.said],
  [tr('You type your answer'), pay.typed],
  [tr('You build your answer out of words'), pay.built],
  [tr('You pick your answer'), pay.picked],
  [tr('You pick it after a line that did not answer'), pay.picked_after_a_miss],
]

/** How far the thorns have let go of a place: as many patches as did, out of so many.
 * What holds them says so in words. */
export function Patches({ gone, all }: { gone: number; all: number }) {
  const tr = useI18n()
  return <span className="world-patches" aria-hidden="true"><Glyph name="thorn" /><span>{tr.number(gone)}/{tr.number(all)}</span></span>
}

/** Hearts, as many as friendship has gained. What holds them says so in words. */
export function Hearts({ level }: { level: number }) {
  const tr = useI18n()
  return <span className="world-hearts" aria-hidden="true">
    {level > ROW
      ? <><Glyph name="heart" />{tr.number(level)}</>
      : Array.from({ length: ROW }, (_, index) => <Glyph key={index} name={index < level ? 'heart' : 'unfilled'} />)}
  </span>
}

/** Progress towards something named in the text beside it. */
export const Meter = ({ share }: { share: number }) =>
  <span className="world-meter" aria-hidden="true"><span style={{ width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }} /></span>
