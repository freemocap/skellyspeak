import { useState } from 'react'
import { useI18n } from '../../components/localization/i18n'
import type { Sprite } from './art/pixels'
import { Glyph, PixelArt } from './PixelArt'

/** One thing after the other that somebody does in a game. */
export interface Step { art: Sprite; text: string; /** How large the picture is, in pixels of the screen for each of its own. */ scale?: number }

/** For so long the way a game goes stands at its door by itself. After that it waits behind its key. */
const SHOWN_FOR = 3

/** Whether the way a game goes is shown at its door, for whoever has played it so often, and the key that changes that. */
export function useHowTo(played: number | null): { shown: boolean; toggle: () => void } {
  const [chosen, setChosen] = useState<boolean | null>(null)
  const shown = chosen ?? (played !== null && played < SHOWN_FOR)
  return { shown, toggle: () => setChosen(!shown) }
}

export function HowToKey({ shown, toggle }: ReturnType<typeof useHowTo>) {
  const tr = useI18n()
  return <button type="button" className="world-button icon how-to-key" aria-pressed={shown} aria-label={tr('How it goes')} title={tr('How it goes')} onClick={toggle}><Glyph name="puzzled" /></button>
}

/** How a game goes: a few pictures in the order of what one does, each with a few words. */
export function HowTo({ steps }: { steps: readonly Step[] }) {
  const tr = useI18n()
  return <ol className="how-to" aria-label={tr('How it goes')}>{steps.map(({ art, text, scale = 3 }) => <li key={text}><PixelArt art={art} scale={scale} /><span>{text}</span></li>)}</ol>
}
