import { askingPrice } from '../../../domain/world/economy'
import { useI18n } from '../../../components/localization/i18n'
import type { LocalPhrases } from '../../../domain/world/phrasebook'
import type { VillageNpcView, WorldCatalog } from '../../../generated/contracts'
import type { LanguageInfo } from '../../../platform/ipc/tauri'
import { Coins } from '../Counters'
import { calledIn } from '../residents'
import { ItemPicture } from './Goods'

/** The shop's goods, which are presents for people here, each with two ways to get it. Asking
 * for something is a real conversation in the village's language and costs less; it can always
 * just be bought. Things go by the name people here have for them, with what that means
 * underneath. */
export function Shelves({ catalog, tier, keeper, language, goods, coins, busy, onAsk, onPoint }: {
  catalog: WorldCatalog
  tier: number
  keeper: VillageNpcView
  language: LanguageInfo
  goods: LocalPhrases['goods']
  coins: number
  busy: boolean
  onAsk: (itemId: string) => void
  onPoint: (itemId: string) => void
}) {
  const tr = useI18n()
  const { shop_items: items } = catalog.templates
  const paidFor = keeper.languageCredits > 0
  const name = calledIn(language.code, keeper, tr.locale)
  return <>
    <p className="world-note">{paidFor
      ? tr('You spoke with {name}, so the next thing you ask for is cheaper.', { name })
      : tr('Presents for people here. Ask {name} for one in conversation and it costs less.', { name })}</p>
    <ul className="shelves">
      {items.filter(item => item.required_shop_tier <= tier).map(item => {
        const asked = askingPrice(catalog.behavioralShaping, item.base_cost)
        const label = tr(item.label)
        const local = goods[item.id]
        return <li key={item.id}>
          <ItemPicture item={item} />
          <div className="shelf-name">
            {local && <strong lang={language.languageTag} dir={language.direction}>{local.text}</strong>}
            {local ? <span className="world-note">{local.romanized && `${local.romanized} · `}{label}</span> : <strong>{label}</strong>}
          </div>
          <div className="shelf-ways">
            {/* Without a credit this opens the conversation that earns one, so it never needs the coins first. */}
            <button type="button" className="world-button primary" disabled={busy || (paidFor && coins < asked)} aria-label={tr('Ask for it: {item}, {count} coins', { item: label, count: asked })} onClick={() => onAsk(item.id)}>{tr('Ask')}<Coins amount={asked} /></button>
            <button type="button" className="world-button" disabled={busy || coins < item.base_cost} aria-label={tr('Buy it: {item}, {count} coins', { item: label, count: item.base_cost })} onClick={() => onPoint(item.id)}>{tr('Buy')}<Coins amount={item.base_cost} /></button>
          </div>
        </li>
      })}
    </ul>
  </>
}
