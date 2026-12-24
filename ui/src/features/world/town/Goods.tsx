import { useI18n } from '../../../components/localization/i18n'
import type { InventoryItemView, ShopItemArchetype, WorldCatalog } from '../../../generated/contracts'
import { itemIcon } from '../art/icons'
import type { Sprite } from '../art/pixels'
import { PixelArt } from '../PixelArt'

const drawn = new Map<string, Sprite>()
export function ItemPicture({ item, scale = 2 }: { item: Pick<ShopItemArchetype, 'id' | 'category'>; scale?: number }) {
  const art = drawn.get(item.id) ?? itemIcon(item.id, item.category)
  drawn.set(item.id, art)
  return <span className="item-picture"><PixelArt art={art} scale={scale} /></span>
}

/** What is in the bag, one square per kind of thing. With `onPick`, each square is
 * a button. */
export function Goods({ items, catalog, busy = false, label, empty, onPick }: {
  items: readonly InventoryItemView[]
  catalog: WorldCatalog
  busy?: boolean
  label: string
  empty: string
  onPick?: (item: InventoryItemView) => void
}) {
  const tr = useI18n()
  const kinds = new Map<string, { item: ShopItemArchetype; held: InventoryItemView; count: number }>()
  for (const held of items) {
    const item = catalog.templates.shop_items.find(entry => entry.id === held.itemId)
    const known = kinds.get(held.itemId)
    if (known) known.count += held.quantity
    else if (item) kinds.set(held.itemId, { item, held, count: held.quantity })
  }
  if (kinds.size === 0) return <p className="world-note">{empty}</p>
  return <ul className="goods" aria-label={label}>
    {[...kinds.values()].map(({ item, held, count }) => {
      const contents = <><ItemPicture item={item} /><span className="goods-name">{tr(item.label)}</span>{count > 1 && <span className="goods-count">×{tr.number(count)}</span>}</>
      return <li key={item.id}>{onPick
        ? <button type="button" className="world-button goods-square" disabled={busy} onClick={() => onPick(held)}>{contents}</button>
        : <span className="goods-square">{contents}</span>}</li>
    })}
  </ul>
}
