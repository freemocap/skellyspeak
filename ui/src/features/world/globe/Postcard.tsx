import { useEffect, useState } from 'react'
import type { WorldCatalog, WorldRegion } from '../../../generated/contracts'
import type { Sprite } from '../art/pixels'
import { GROUP_WIDTH, POSTCARD } from '../art/postcard'
import { PixelArt, crispScale } from '../PixelArt'
import { CLOSE_UP, drawPostcard, type Framing } from './postcards'

const SIZE: Record<Framing, { width: number; height: number }> = { close: CLOSE_UP, group: { width: GROUP_WIDTH, height: POSTCARD.height } }

/** A place at a glance. It holds its room while it waits its turn to be drawn. */
export function Postcard({ region, people = region, catalog, now, framing, scale = 2 }: {
  region: WorldRegion
  /** Whose residents to show, when a village here will speak another language. */
  people?: WorldRegion
  catalog: WorldCatalog
  now: Date
  framing: Framing
  scale?: number
}) {
  const [art, setArt] = useState<Sprite | null>(null)
  const { width, height } = SIZE[framing]
  const size = crispScale(scale)
  const month = now.getMonth()
  useEffect(() => {
    let gone = false
    void drawPostcard(region, people, catalog, now, framing).then(drawn => { if (!gone) setArt(drawn) })
    return () => { gone = true }
    // Only the season changes the picture; the minute hand does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region, people, catalog, month, framing])
  return <span className="postcard-picture" data-drawn={art ? '' : undefined} style={{ width: width * size, aspectRatio: `${width} / ${height}` }}>
    {art && <PixelArt art={art} scale={scale} />}
  </span>
}
