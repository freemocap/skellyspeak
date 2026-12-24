import { useI18n } from '../../components/localization/i18n'
import { Glyph } from './PixelArt'

/** Beyond this many, hearts are counted rather than drawn. */
const ROW = 5

/** An amount of coins. `was` shows the price before a discount, struck through;
 * `gained` writes it as an addition. */
export function Coins({ amount, was, gained = false }: { amount: number; was?: number; gained?: boolean }) {
  const tr = useI18n()
  return <span className="world-coins">
    <Glyph name="coin" />
    {was !== undefined && was !== amount && <s>{tr.number(was)}</s>}
    <span>{tr.number(amount, gained ? { signDisplay: 'always' } : undefined)}</span>
  </span>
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
