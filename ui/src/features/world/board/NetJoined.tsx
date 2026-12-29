import { useRef } from 'react'
import { useOverlayLayer } from '../../../components/dialogs/useOverlayLayer'
import { useI18n } from '../../../components/localization/i18n'
import type { SkellyNetNodeView, SkellyNetSnapshot } from '../../../state/world/board'
import { Glyph } from '../PixelArt'
import { linkedTo, missOf, townNames, type Net } from './net'

/** The hubs that were not on the network `before`, which holds the ids of their villages. */
export const newHubs = (before: ReadonlySet<string>, now: SkellyNetSnapshot | null): SkellyNetNodeView[] => now?.nodes.filter(({ villageId }) => !before.has(villageId)) ?? []

/** The moment in which a town joins, in words: which towns it is linked to by now, or which one it is still short of. The
 * first town of all has neither, and the ring around it is how far its links reach.
 * A press ends the moment, on this or on anything else, and so do Escape and going back on a phone. */
export default function NetJoined({ node, snapshot, onDone }: { node: SkellyNetNodeView; snapshot: Net; onDone: () => void }) {
  const tr = useI18n(), box = useRef<HTMLDivElement>(null)
  useOverlayLayer(box, onDone, true)
  const towns = linkedTo(snapshot, node.villageId).map(link => link.node.name), miss = missOf(snapshot, node.villageId)
  return <div ref={box} role="status">
    <button type="button" className="overland-panel world-frame net-joined" onClick={onDone}>
      <Glyph name="strand" scale={3} />
      <strong>{tr('{village} is on SkellyNet', { village: townNames(tr, [node.name]) })}</strong>
      <span>{towns.length > 0 ? tr('Linked to {towns}', { towns: townNames(tr, towns) })
        : miss ? tr('{km} km short of {town}', { km: miss.shortKm, town: townNames(tr, [miss.otherName]) })
          : tr('Links reach {km} km', { km: node.maxLinkKm })}</span>
    </button>
  </div>
}
