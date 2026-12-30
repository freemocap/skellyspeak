import type { WorldCatalog } from '../../../generated/contracts'
import { choicePicture } from '../art/choices'
import { dish } from '../art/dishes'
import { nounPicture } from '../art/nouns'
import type { Sprite } from '../art/pixels'
import { pictureOf } from '../talk/goods'

/** The picture of what a word is the name of, as the core tells where there is one: a thing in somebody's room, something from the
 * shop or from the café, or something that one can choose. Without one the meaning in words is enough. */
export function pictureOfThing(thing: string | null, catalog: WorldCatalog): Sprite | null {
  const [kind, id] = thing?.split(':') ?? []
  if (!kind || !id) return null
  if (kind === 'thing') return nounPicture(id)
  if (kind === 'cafe') return dish(id)
  if (kind === 'phrase') return choicePicture(id)
  const item = catalog.templates.shop_items.find(entry => entry.id === id)
  return item ? pictureOf(item) : null
}
