import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import { reducedMotion } from '../../platform/appearance/motion'
import { cloudFront, CLOUD_FRONT } from './art/clouds'
import { css, toCanvas } from './art/canvas'
import { crispScale } from './PixelArt'

export interface PassageHandle {
  /** Close the clouds over the scene, naming where the learner is headed. */
  cover: (to: Heading) => Promise<void>
  /** Part them again. */
  clear: () => Promise<void>
}

/** Where a journey leads, and whether it is dark there, so the clouds match. */
export interface Heading { name: string; language: { text: string; tag: string | undefined } | null; night: boolean }

/** Enough of the repeating front to stand taller than any window while it drifts.
 * The `cloud-drift` keyframes move it by one of these. */
const TILES = 6
const SCALE = 3
/** The far bank sets out first and leaves last; the near one catches it up. */
const BANKS = [
  { depth: 'far', side: 'left', wait: 0 }, { depth: 'far', side: 'right', wait: 40 },
  { depth: 'near', side: 'left', wait: 110 }, { depth: 'near', side: 'right', wait: 150 },
] as const
const CLOSE = { duration: 580, easing: 'cubic-bezier(0.3, 0.1, 0.2, 1)' }
const OPEN = { duration: 920, easing: 'cubic-bezier(0.6, 0, 0.24, 1)' }
const FADE_MS = 180

const away = (side: 'left' | 'right') => `translateX(${side === 'left' ? '-104%' : '104%'})`

/** Clouds or a closing circle over one place before opening on the next, while it is
 * being drawn behind them. The page starts closed, so nothing half-drawn shows. */
export function Passage({ ref, first, mode = 'clouds' }: { ref: Ref<PassageHandle>; first: Heading | null; mode?: 'clouds' | 'circle' }) {
  const root = useRef<HTMLDivElement>(null)
  const [heading, setHeading] = useState<Heading | null>(null)
  const shown = heading ?? first
  const night = shown?.night ?? false
  useLayoutEffect(() => { if (root.current) root.current.dataset.state = 'closed' }, [])

  useImperativeHandle(ref, () => {
    async function slide(closing: boolean): Promise<void> {
      const element = root.current
      if (!element) return
      element.dataset.state = closing ? 'closing' : 'opening'
      if (element.animate) {
        const running = reducedMotion()
          ? [element.animate(closing ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, fill: 'both' })]
          : mode === 'circle'
            ? [element.animate(
                closing
                  ? [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(150% at 50% 50%)' }]
                  : [{ clipPath: 'circle(150% at 50% 50%)' }, { clipPath: 'circle(0% at 50% 50%)' }],
                { duration: closing ? 320 : 380, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'both' },
              )]
            : BANKS.map(({ depth, side, wait }) => {
              const bank = element.querySelector(`.${depth}.${side}`)!
              const path = [{ transform: away(side) }, { transform: 'none' }]
              // Leaving, the near bank goes first.
              return bank.animate(closing ? path : path.reverse(), closing ? { ...CLOSE, delay: wait, fill: 'both' } : { ...OPEN, delay: 150 - wait, fill: 'both' })
            })
        await Promise.all(running.map(animation => animation.finished))
        element.dataset.state = closing ? 'closed' : 'open'
        running.forEach(animation => animation.cancel())
      } else element.dataset.state = closing ? 'closed' : 'open'
    }
    return {
      cover: async to => { setHeading(to); await slide(true) },
      clear: () => slide(false),
    }
  }, [mode])

  return <div ref={root} className={`passage${mode === 'circle' ? ' passage-circle' : ''}`} data-night={night ? '' : undefined}>
    {mode === 'clouds' ? BANKS.map(({ depth, side }) => <CloudBank key={depth + side} depth={depth} side={side} night={night} />) : null}
    {shown && <p className="passage-name" role="status"><strong dir="auto">{shown.name}</strong>{shown.language && <span lang={shown.language.tag}>{shown.language.text}</span>}</p>}
  </div>
}

function CloudBank({ depth, side, night }: { depth: 'far' | 'near'; side: 'left' | 'right'; night: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const art = useMemo(() => cloudFront(depth === 'far' ? 3 : 8, depth === 'far', night), [depth, night])
  const scale = crispScale(SCALE)
  const height = CLOUD_FRONT.height * TILES
  useLayoutEffect(() => {
    const paint = canvas.current?.getContext('2d')
    if (!paint) return
    paint.clearRect(0, 0, art.width, height)
    // Each bank starts at its own height, so the two sides do not mirror each other.
    const shift = side === 'left' ? 0 : CLOUD_FRONT.height / 2
    for (let tile = 0; tile <= TILES; tile += 1) paint.drawImage(toCanvas(art), 0, tile * CLOUD_FRONT.height - shift)
  }, [art, side, height])
  return <div className={`cloud-bank ${depth} ${side}`}>
    <span style={{ background: css(art.data[0]) }} />
    <canvas ref={canvas} className="pixel-art" width={art.width} height={height} style={{ width: art.width * scale, height: height * scale }} />
  </div>
}
