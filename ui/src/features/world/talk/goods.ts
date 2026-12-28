import { itemIcon } from '../art/icons'
import type { Sprite } from '../art/pixels'

const drawn = new Map<string, Sprite>()
/** The picture of something from a shop. */
export function pictureOf({ id, category }: { id: string; category: string }): Sprite {
  const art = drawn.get(id) ?? itemIcon(id, category)
  drawn.set(id, art)
  return art
}
