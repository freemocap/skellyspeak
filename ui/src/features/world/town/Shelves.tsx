import { askingPrice } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { VillageNpcView, WorldCatalog } from '../../../generated/contracts'
import { Coins } from '../Counters'
import { ItemPicture } from './Goods'

/** The shop's goods, each with two ways to buy it. Asking for something is a real
 * conversation in the village's language and costs less; pointing always works. */
export function Shelves({ catalog, tier, keeper, coins, busy, onAsk, onPoint }: {
  catalog: WorldCatalog
  tier: number
  keeper: VillageNpcView
  coins: number
  busy: boolean
  onAsk: (itemId: string) => void
  onPoint: (itemId: string) => void
}) {
  const tr = useI18n()
  const { shop_items: items } = catalog.templates
  const paidFor = keeper.languageCredits > 0
  return <>
    <p className="world-note">{paidFor
      ? tr('You spoke with {name}, so the next thing you ask for is cheaper.', { name: keeper.displayName })
      : tr('Ask {name} for something in conversation and it costs less.', { name: keeper.displayName })}</p>
    <ul className="shelves">
      {items.filter(item => item.required_shop_tier <= tier).map(item => {
        const asked = askingPrice(catalog.behavioralShaping, item.base_cost)
        const label = tr(item.label)
        return <li key={item.id}>
          <ItemPicture item={item} />
          <strong>{label}</strong>
          <div className="shelf-ways">
            {/* Without a credit this opens the conversation that earns one, so it never needs the coins first. */}
            <button type="button" className="world-button primary" disabled={busy || (paidFor && coins < asked)} aria-label={tr('Ask for it: {item}, {count} coins', { item: label, count: asked })} onClick={() => onAsk(item.id)}>{tr('Ask')}<Coins amount={asked} /></button>
            <button type="button" className="world-button" disabled={busy || coins < item.base_cost} aria-label={tr('Point at it: {item}, {count} coins', { item: label, count: item.base_cost })} onClick={() => onPoint(item.id)}>{tr('Point')}<Coins amount={item.base_cost} /></button>
          </div>
        </li>
      })}
    </ul>
  </>
}
