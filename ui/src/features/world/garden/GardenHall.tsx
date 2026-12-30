import type { ReactNode } from 'react'
import { useI18n } from '../../../components/localization/i18n'
import type { GardenGame, GardenView } from '../../../generated/contracts'
import { gardenTool } from '../art/garden-tools'
import { glyph } from '../art/glyphs'
import { HowTo, HowToKey, useHowTo, type Step } from '../HowTo'
import { Difficulty } from '../lines/Difficulty'
import { Glyph, PixelArt } from '../PixelArt'

export const GAMES: readonly GardenGame[] = ['slingshot', 'megaphone', 'watering']
/** What there is to do in the garden, and with what. */
export const GAME_NAMES: Record<GardenGame, string> = { slingshot: 'Slingshot', megaphone: 'Megaphone', watering: 'Watering can' }
const TITLES: Record<GardenGame, string> = { slingshot: 'Hear a word, hit its beetle', megaphone: 'Shout the words at the beetles', watering: 'Water them, one by one' }

/** The garden before a round: what one can do in it, how hard that is to be, and how much there is that can grow. */
export function GardenHall({ view, game, onGame, challenge, follows, onBegin, children }: {
  view: GardenView | null
  game: GardenGame
  onGame: (game: GardenGame) => void
  challenge: { value: number | null; onChange: (value: number | null) => void }
  follows: number | null
  onBegin: () => void
  /** The plant that somebody looks at. Its card lies over the keys, so that nothing moves under anybody's finger. */
  children?: ReactNode
}) {
  const tr = useI18n()
  const how = useHowTo(view && view.rounds)
  const steps: Record<GardenGame, readonly Step[]> = {
    slingshot: [{ art: glyph('voice'), text: tr('Hear a word') }, { art: gardenTool('slingshot'), scale: 1, text: tr('Hit the beetle that carries it') }, { art: glyph('butterfly'), text: tr('Free ones guard your plants') }],
    megaphone: [{ art: glyph('list'), text: tr('Read what they carry') }, { art: gardenTool('megaphone'), scale: 1, text: tr('Shout its name') }, { art: glyph('puzzled'), text: tr('Press a sign for its name') }],
    watering: [{ art: glyph('list'), text: tr('Read what it means') }, { art: glyph('said'), text: tr('Say it and compare') }, { art: gardenTool('watering'), scale: 1, text: tr('What you know grows') }],
  }
  const best = (one: GardenGame) => one === 'watering' || !view || view.bests[one] === null ? null : <><Glyph name="butterfly" />{tr.number(view.bests[one])}</>
  return <div className="gym-board"><section className="world-frame gym-door gym-hall garden-hall" aria-label={tr('Garden')}>
    <div className="gym-stations" role="group" aria-label={tr('In this garden')}>{GAMES.map(one => <button key={one} type="button" className="world-button gym-station" aria-pressed={one === game} data-there="" onClick={() => onGame(one)}>
      <PixelArt art={gardenTool(one)} /><span>{tr(GAME_NAMES[one])}</span><small>{best(one) ?? ' '}</small>
    </button>)}</div>
    <div className="gym-door-head one-row"><h2 className="world-heading">{tr(TITLES[game])}</h2><HowToKey {...how} /></div>
    {how.shown && <HowTo steps={steps[game]} />}
    <div className="gym-choices"><Difficulty {...challenge} follows={follows} /></div>
    {view && <p className="garden-stock">{([['bloom', 'Flowers', view.flowers], ['leaf', 'Can grow now', view.due], ['seed', 'Words to plant', view.words]] as const).map(([sign, label, many]) => <span key={sign}><b><Glyph name={sign} />{tr.number(many)}</b><small>{tr(label)}</small></span>)}</p>}
    <button type="button" className="world-button primary" disabled={!view} onClick={onBegin}>{tr('Begin')}</button>
    {children}
  </section></div>
}
