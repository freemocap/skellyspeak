import { isWinter } from '../../../domain/world/sun'
import type { WorldCatalog, WorldRegion } from '../../../generated/contracts'
import { breathe } from '../art/canvas'
import type { Sprite } from '../art/pixels'
import { GROUP_WIDTH, closeUp, postcard } from '../art/postcard'

export type Framing = 'close' | 'group'
export const CLOSE_UP = { width: 76, height: 56 } as const

const drawn = new Map<string, Promise<Sprite>>()
let queue: Promise<unknown> = Promise.resolve()

/** The picture of a region. Two dozen of them line the map, so they are drawn one
 * at a time with a pause between, in the order they were asked for. */
export function drawPostcard(region: WorldRegion, people: WorldRegion, catalog: WorldCatalog, now: Date, framing: Framing): Promise<Sprite> {
  const snowy = region.look.snowy_winter && isWinter(region.coordinates.lat, now)
  const key = `${region.id}:${people.id}:${framing}:${snowy}`
  const known = drawn.get(key)
  if (known) return known
  const template = catalog.templates.templates.find(entry => entry.id === region.default_template)
  if (!template) throw new Error(`${region.label} is laid out from a template that is not bundled.`)
  const shared = { look: region.look, setting: template.setting, id: region.id, snowy }
  const picture = queue.then(breathe).then(() => framing === 'group'
    ? postcard({ ...shared, people: people.residents.map(person => person.look), width: GROUP_WIDTH })
    : closeUp(postcard({ ...shared, people: [(people.residents[1] ?? people.residents[0]).look] }), CLOSE_UP.width, CLOSE_UP.height))
  queue = picture.catch(() => undefined)
  drawn.set(key, picture)
  return picture
}
