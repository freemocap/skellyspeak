import { useI18n } from '../../../components/localization/i18n'
import { Glyph } from '../PixelArt'
import { gameSign, GAMES, placeNames } from '../town-range'
import { RANKS } from '../board/net'
import type { IntroSampleKind } from './story'

const TALK_SAMPLE = {
  quote: '“¿Hay pan hoy?”',
  lang: 'es',
} as const

const NETWORK_HUBS = [
  { name: 'Oaxaca', pop: 270_000, rangeKm: 180, size: 'sm' },
  { name: 'Puebla', pop: 1_600_000, rangeKm: 320, size: 'lg' },
  { name: 'Veracruz', pop: 600_000, rangeKm: 220, size: 'md' },
] as const

const BOARD_SAMPLE = {
  route: 'Oaxaca ↔ Cairo',
  parent: {
    votes: 4,
    author: 'Mateo',
    origin: 'Oaxaca · ES',
    quote: '“El camino a Puebla está libre.”',
    lang: 'es',
  },
  reply: {
    author: 'Amira',
    city: 'Cairo',
    bridge: 'ES↔AR',
    quote: '“أهلاً من القاهرة.”',
    lang: 'ar',
    dir: 'rtl' as const,
  },
} as const

/** Compact in-world visual example shown beside giant Skelly's instructional beats so a new player sees
 * the core loop (talk -> SkellyNet road -> Message Board & bridge) in real game graphics before landing. */
export function IntroSample({ kind }: { kind: IntroSampleKind }) {
  const tr = useI18n()

  if (kind === 'talk') {
    return (
      <div className="intro-sample intro-sample-talk" aria-hidden="true">
        <span className="intro-step">
          <Glyph name="thorn" />
          <span>{tr('Brambles')}</span>
        </span>
        <span className="intro-arrow"><Glyph name="onward" scale={1} /></span>
        <span className="intro-step intro-step-bubble">
          <Glyph name="said" />
          <span className="intro-quote" lang={TALK_SAMPLE.lang}>{TALK_SAMPLE.quote}</span>
          <span className="intro-delta">{tr.number(-1, { signDisplay: 'always' })}</span>
        </span>
        <span className="intro-arrow"><Glyph name="onward" scale={1} /></span>
        <span className="intro-step intro-step-lit">
          <Glyph name="bloom" />
          <span>{tr('Hub online')}</span>
        </span>
      </div>
    )
  }

  if (kind === 'games') {
    const places = placeNames(tr)
    return (
      <div className="intro-sample intro-sample-games" aria-hidden="true">
        <span className="intro-step">
          <Glyph name="voice" />
          <span>{tr('Square')}</span>
        </span>
        {GAMES.map(role => (
          <span key={role} className="intro-step">
            <Glyph name={gameSign(role)} />
            <span>{places[role]}</span>
          </span>
        ))}
        <span className="intro-arrow"><Glyph name="onward" scale={1} /></span>
        <span className="intro-step intro-step-lit">
          <Glyph name="coin" />
          <span>{tr('Coins')}</span>
        </span>
      </div>
    )
  }

  if (kind === 'build') {
    const places = placeNames(tr)
    return (
      <div className="intro-sample intro-sample-talk" aria-hidden="true">
        <span className="intro-step">
          <Glyph name="hammer" />
          <span>{places.gym}</span>
        </span>
        <span className="intro-arrow"><Glyph name="onward" scale={1} /></span>
        <span className="intro-step intro-step-lit">
          <Glyph name="strand" />
          <span>{tr('Range {share}', { share: tr.number(0.1, { style: 'percent', signDisplay: 'always' }) })}</span>
        </span>
        <span className="intro-arrow"><Glyph name="onward" scale={1} /></span>
        <span className="intro-step intro-step-bubble">
          <Glyph name="bloom" />
          <span>{tr('Links reach farther')}</span>
        </span>
      </div>
    )
  }

  if (kind === 'ranks') {
    return (
      <div className="intro-sample intro-sample-ranks" aria-hidden="true">
        {RANKS.map((rank, index) => (
          <span key={rank} className="intro-net-slot">
            {index > 0 && <span className="intro-arrow"><Glyph name="onward" scale={1} /></span>}
            <span className={index === RANKS.length - 1 ? 'intro-step intro-step-lit' : 'intro-step'}>
              <span className="intro-rank-pips">
                {Array.from({ length: index + 1 }, (_, pip) => <i key={pip} />)}
              </span>
              <span>{tr(rank)}</span>
            </span>
          </span>
        ))}
      </div>
    )
  }

  if (kind === 'translators') {
    return (
      <div className="intro-sample intro-sample-talk" aria-hidden="true">
        <span className="intro-step intro-step-lit">
          <Glyph name="strand" />
          <span>{tr('This line')}</span>
        </span>
        <span className="intro-step intro-step-muted">
          <Glyph name="thorn" />
          <span>{tr('Out of reach')}</span>
        </span>
        <span className="intro-arrow"><Glyph name="onward" scale={1} /></span>
        <span className="intro-step intro-step-bubble">
          <Glyph name="tongues" />
          <span>{tr('Translator')}</span>
          <span className="intro-board-bridge">{BOARD_SAMPLE.reply.bridge}</span>
        </span>
      </div>
    )
  }

  if (kind === 'network') {
    return (
      <div className="intro-sample intro-sample-network" aria-hidden="true">
        {NETWORK_HUBS.map((hub, index) => (
          <div key={hub.name} className="intro-net-slot">
            {index > 0 && (
              <span className="intro-road">
                <i />
                {index === 1 && <Glyph name="strand" scale={1} />}
                <i />
              </span>
            )}
            <div className="intro-hub">
              <span className="intro-hub-ring" data-size={hub.size}><i /></span>
              <strong className="intro-hub-name">{hub.name}</strong>
              <small className="intro-hub-stat">
                {`${tr.number(hub.pop, { notation: 'compact', maximumFractionDigits: 1 })} · ${tr.number(hub.rangeKm, { style: 'unit', unit: 'kilometer', unitDisplay: 'short' })}`}
              </small>
            </div>
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="intro-sample intro-sample-board" aria-hidden="true">
      <div className="intro-board-bar">
        <Glyph name="list" scale={1} />
        <strong>{tr('SkellyNet Message Board')}</strong>
        <span className="intro-board-route">{BOARD_SAMPLE.route}</span>
      </div>
      <div className="intro-board-post">
        <span className="intro-board-vote">{`▲ ${tr.number(BOARD_SAMPLE.parent.votes)}`}</span>
        <div className="intro-board-body">
          <div className="intro-board-meta">
            <strong>{BOARD_SAMPLE.parent.author}</strong>
            <span>{BOARD_SAMPLE.parent.origin}</span>
          </div>
          <p className="intro-board-line" lang={BOARD_SAMPLE.parent.lang}>{BOARD_SAMPLE.parent.quote}</p>
          <p className="intro-board-gloss">{tr('Road to Puebla is open.')}</p>
        </div>
      </div>
      <div className="intro-board-reply">
        <span className="intro-board-elbow">└▸</span>
        <div className="intro-board-body">
          <div className="intro-board-meta">
            <strong>{BOARD_SAMPLE.reply.author}</strong>
            <span>{BOARD_SAMPLE.reply.city}</span>
            <span className="intro-board-bridge">{BOARD_SAMPLE.reply.bridge}</span>
          </div>
          <p className="intro-board-line" lang={BOARD_SAMPLE.reply.lang} dir={BOARD_SAMPLE.reply.dir}>{BOARD_SAMPLE.reply.quote}</p>
          <p className="intro-board-gloss">{tr('Hello from Cairo.')}</p>
        </div>
      </div>
    </div>
  )
}
