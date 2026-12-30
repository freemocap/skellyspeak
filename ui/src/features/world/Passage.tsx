import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { OwnName } from '../../components/localization/OwnName'
import { reducedMotion } from '../../platform/appearance/motion'
import { worldIsSeen } from '../../platform/audio/world/world-sound'

export interface PassageHandle {
  /** Says where somebody is going who sees all of the way there. Nothing gets dark. */
  name: (to: Heading) => void
  /** Lets one place go dark, naming where the learner is headed. */
  cover: (to: Heading) => Promise<void>
  /** Lets the next one come out of the dark. */
  clear: () => Promise<void>
}

/** Where a journey leads, and whether one comes closer on the way there or gets farther away. */
export interface Heading { name: string; language: { text: string; tag: string | undefined } | null; farther?: boolean }

const GO = { duration: 380, easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)' }
const COME = { duration: 620, easing: 'cubic-bezier(0.16, 0.7, 0.3, 1)' }
const FADE_MS = 180
/** How long the name of a place stands over it for whoever comes down to it. */
const NAMED_MS = 2600
/** How large a place is as one leaves it, and how large the next one is at first: whoever goes in comes closer all the
 * way through, and whoever goes out gets farther away. */
const SIZES = { closer: { leaving: 1.7, coming: 0.8 }, farther: { leaving: 0.7, coming: 1.35 } } as const

/** From one place to the next in a single movement: the map comes closer until it is a village, or the village goes back
 * until it is a spot on the map. In between it is dark for a moment, and behind that the next scene is drawn. The page
 * starts in the dark, so nothing half-drawn shows. */
export function Passage({ ref, first }: { ref: Ref<PassageHandle>; first: Heading | null }) {
  const root = useRef<HTMLDivElement>(null)
  const [heading, setHeading] = useState<Heading | null>(null)
  const shown = heading ?? first
  const farther = useRef(false)
  /** What is on its way. Whoever is quicker than it turns it around. */
  const moving = useRef<Animation[]>([])
  const opening = useRef<Promise<void>>(Promise.resolve())
  useLayoutEffect(() => { if (root.current) root.current.dataset.state = 'closed' }, [])
  const [naming, setNaming] = useState<Heading | null>(null)
  useEffect(() => {
    if (!naming) return
    const timer = setTimeout(() => setNaming(null), NAMED_MS)
    return () => clearTimeout(timer)
  }, [naming])

  useImperativeHandle(ref, () => {
    async function pass(leaving: boolean): Promise<void> {
      const element = root.current
      if (!element) return
      const [from, to] = leaving ? [0, 1] : [1, 0], halfway = moving.current.length > 0 ? Number(getComputedStyle(element).opacity) : from
      element.dataset.state = leaving ? 'closing' : 'opening'
      if (element.animate) {
        const still = reducedMotion(), size = SIZES[farther.current ? 'farther' : 'closer'], scene = still ? null : element.parentElement?.querySelector(':scope > .world-scene')
        const before = moving.current, running = [
          element.animate([{ opacity: halfway }, { opacity: to }], { ...(still ? { duration: FADE_MS } : leaving ? GO : COME), fill: 'both' }),
          ...(scene ? [scene.animate(leaving ? [{ scale: 1 }, { scale: size.leaving }] : [{ scale: size.coming }, { scale: 1 }], { ...(leaving ? GO : COME), fill: 'both' })] : []),
        ]
        moving.current = running
        before.forEach(animation => animation.cancel())
        try { await Promise.all(running.map(animation => animation.finished)) } catch { return }
        if (moving.current !== running) return
        moving.current = []
        element.dataset.state = leaving ? 'closed' : 'open'
        running.forEach(animation => animation.cancel())
      } else element.dataset.state = leaving ? 'closed' : 'open'
    }
    return {
      name: setNaming,
      cover: async to => { farther.current = to.farther === true; setHeading(to); await pass(true) },
      clear: () => {
        worldIsSeen()
        // Whoever is out of the dark already, or on the way, is not put back into it.
        const state = root.current?.dataset.state
        if (state !== 'open' && state !== 'opening') opening.current = pass(false)
        return opening.current
      },
    }
  }, [])

  return <>
    <div ref={root} className="passage">{shown && !naming && <Name of={shown} />}</div>
    {naming && <div className="passage-over"><Name of={naming} /></div>}
  </>
}

const Name = ({ of: { name, language } }: { of: Heading }) => <p className="passage-name" role="status"><strong dir="auto">{name}</strong>{language && <OwnName lang={language.tag}>{language.text}</OwnName>}</p>
