import { useCallback, useEffect, useRef, useState } from 'react'
import type { Globe } from '../../../domain/world/globe-grid'
import type { At } from '../../../domain/world/land'
import type { Tongue } from '../../../domain/world/tongues'
import type { Camera } from './camera'
import { createOverlandEngine, type OverlandEngine } from './engine'
import PlaceCard, { type OverlandLabels } from './PlaceCard'
import { OverlandWorld, type OverlandSpot } from './state'

export interface OverlandSceneProps {
  globe: Globe
  packedGlobe: Uint8Array
  world: OverlandWorld
  labels: OverlandLabels
  initialHero: At
  initialEye?: Partial<Camera>
  skipIntro?: boolean
  still?: boolean
  active?: boolean
  version?: number
  news?: string
  onEnter?: (at: At, spot: OverlandSpot | null) => void
  onClear?: (spot: OverlandSpot) => void
  onAskAround?: (spot: OverlandSpot) => string
  onPushToward?: (spot: OverlandSpot) => void
  onLandHere?: (spot: OverlandSpot) => void
  onNews?: (text: string) => void
  onReady?: () => void
  onEngineReady?: (engine: OverlandEngine) => void
  children?: React.ReactNode
}

export default function OverlandScene({
  globe,
  packedGlobe,
  world,
  labels,
  initialHero,
  initialEye,
  skipIntro = false,
  still = false,
  active = true,
  version = 0,
  news = '',
  onEnter,
  onClear,
  onAskAround,
  onPushToward,
  onLandHere,
  onNews,
  onReady,
  onEngineReady,
  children,
}: OverlandSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tagsRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<OverlandEngine | null>(null)
  const tipRef = useRef<HTMLDivElement>(null)

  const [selected, setSelected] = useState<OverlandSpot | null>(null)
  const [lastSaid, setLastSaid] = useState('')
  const [meter, setMeter] = useState(0)
  const [follow, setFollow] = useState(false)
  const [activeTongue, setActiveTongue] = useState<string | null>(null)
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null)

  const onEnterRef = useRef(onEnter)
  const onNewsRef = useRef(onNews)
  onEnterRef.current = onEnter
  onNewsRef.current = onNews

  useEffect(() => {
    const canvas = canvasRef.current
    const tagsHost = tagsRef.current
    if (!canvas || !tagsHost) return

    const engine = createOverlandEngine({
      canvas,
      tagsHost,
      globe,
      packedGlobe,
      world,
      initialHero,
      initialEye,
      skipIntro,
      coveredRects: () => {
        if (!rootRef.current) return []
        return [...rootRef.current.querySelectorAll<HTMLElement>('.overland-panel')]
          .filter(el => !el.hidden && el.offsetParent !== null)
          .map(el => el.getBoundingClientRect())
      },
      callbacks: {
        onSelect: spot => {
          setSelected(spot)
          setLastSaid('')
        },
        onEnter: (at, spot) => onEnterRef.current?.(at, spot),
        onZoomChange: (nextMeter, nextFollow) => {
          setMeter(prev => (Math.abs(prev - nextMeter) > 0.002 ? nextMeter : prev))
          setFollow(prev => (prev === nextFollow ? prev : nextFollow))
        },
        onNews: text => onNewsRef.current?.(text),
        onTooltip: next => setTip(next),
      },
    })

    engineRef.current = engine
    onEngineReady?.(engine)
    onReady?.()
    return () => {
      engine.dispose()
      engineRef.current = null
    }
    // Mount once for the loaded globe & world instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [globe, world])

  useEffect(() => {
    engineRef.current?.setActive(active)
  }, [active])

  useEffect(() => {
    engineRef.current?.setStill(still)
  }, [still])

  useEffect(() => {
    if (version > 0) engineRef.current?.syncWorld(false)
  }, [version])

  const handleToggleTongue = useCallback((tongue: Tongue) => {
    const now = engineRef.current?.lightTongue(tongue.code) ?? null
    setActiveTongue(now)
    onNewsRef.current?.(now ? labels.litUpTongue(tongue.own) : '')
  }, [labels])

  const handleCardLayout = useCallback((spot: OverlandSpot, rect: DOMRect) => {
    engineRef.current?.makeRoomForCard(spot, rect)
  }, [])

  const handleAskAround = useCallback((spot: OverlandSpot) => {
    if (!onAskAround) return ''
    const quote = onAskAround(spot)
    setLastSaid(quote)
    return quote
  }, [onAskAround])

  const selectedVisibility = selected
    ? (world.visibleSpots().find(v => v.s.place.id === selected.place.id)?.as ?? 'told')
    : null
  const short = selected ? world.short(selected.place) : null

  // Position tooltip clamped inside viewport once rendered
  let tipStyle: React.CSSProperties | undefined
  if (tip) {
    const w = tipRef.current?.offsetWidth ?? 180
    const h = tipRef.current?.offsetHeight ?? 32
    const tx = Math.max(6, Math.min(window.innerWidth - w - 6, tip.x + 14))
    const ty = Math.max(6, Math.min(window.innerHeight - h - 6, tip.y + 18))
    tipStyle = { transform: `translate(${tx}px,${ty}px)` }
  }

  return (
    <div ref={rootRef} className="overland-root">
      <canvas ref={canvasRef} className="overland-canvas" />
      <div ref={tagsRef} className="overland-tags" />

      {children}

      <div className="overland-panel overland-zoom">
        <button
          type="button"
          className="overland-btn overland-zoom-btn"
          aria-label={labels.closer}
          title={labels.closer}
          onClick={() => engineRef.current?.zoomStep(1)}
        >
          +
        </button>
        <div className="overland-where" aria-hidden="true">
          <span className="overland-where-thumb" style={{ bottom: `calc(${meter * 100}% - 3px)` }} />
        </div>
        <button
          type="button"
          className="overland-btn overland-zoom-btn"
          aria-label={labels.farther}
          title={labels.farther}
          onClick={() => engineRef.current?.zoomStep(-1)}
        >
          −
        </button>
        <button
          type="button"
          className="overland-btn overland-zoom-btn"
          aria-label={labels.wholeGlobe}
          title={labels.wholeGlobe}
          onClick={() => engineRef.current?.flyGlobe()}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" />
          </svg>
        </button>
        {!follow ? (
          <button
            type="button"
            className="overland-btn overland-zoom-btn"
            aria-label={labels.backToHero}
            title={labels.backToHero}
            onClick={() => engineRef.current?.flyHome()}
          >
            <svg viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 3a8 8 0 0 0-8 8c0 3 1.5 4.8 3 5.8V20h10v-3.2c1.5-1 3-2.8 3-5.8a8 8 0 0 0-8-8zM8.8 13.5a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm6.4 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" />
            </svg>
          </button>
        ) : null}
      </div>

      {selected && selectedVisibility ? (
        <PlaceCard
          spot={selected}
          visibility={selectedVisibility}
          hero={engineRef.current?.hero ?? initialHero}
          shortKm={short ? short.km : null}
          reachable={engineRef.current?.isReachable(selected) ?? false}
          activeTongue={activeTongue}
          labels={labels}
          lastSaid={lastSaid}
          onClose={() => engineRef.current?.select(null)}
          onEnter={spot => onEnter?.(spot.place, spot)}
          onClear={onClear}
          onAskAround={onAskAround ? handleAskAround : undefined}
          onPushToward={onPushToward}
          onWhoTold={at => {
            const engine = engineRef.current
            if (engine) engine.flyTo(at, Math.max(engine.eye.s, 32), false)
          }}
          onMoveHere={spot => engineRef.current?.walkOrFlyTo(spot)}
          onLandHere={onLandHere}
          onToggleTongue={handleToggleTongue}
          onLayout={handleCardLayout}
        />
      ) : null}

      {news ? <div className="overland-panel overland-news" role="status">{news}</div> : null}
      {tip ? <div ref={tipRef} className="overland-tip" role="tooltip" style={tipStyle}>{tip.text}</div> : null}
    </div>
  )
}
