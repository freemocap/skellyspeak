import { useI18n } from '../../../components/localization/i18n'
import { boardLanguageName, type BoardSnapshot } from '../../../state/world/board'
import { Coins } from '../Counters'

export function BoardTranslators({ snapshot, busy, onHire, onUpgrade }: {
  snapshot: BoardSnapshot
  busy: boolean
  onHire: (npcId: string) => Promise<boolean>
  onUpgrade: (npcId: string) => Promise<boolean>
}) {
  const tr = useI18n()
  const pairLabel = (langA: string, langB: string) =>
    `${boardLanguageName(tr.locale, langA)} ↔ ${boardLanguageName(tr.locale, langB)}`
  const hasMultipleLanguages = new Set(snapshot.languages.map(l => l.languageId)).size > 1

  return <div className="board-translators">
    <div className="board-summary">
      <span className="board-tag">{tr('Tier {tier}', { tier: snapshot.tier })}</span>
      <Coins amount={snapshot.coins} small />
    </div>

    <p className="world-note">
      {hasMultipleLanguages
        ? tr('Translators bridge posts between languages so distant towns can reply.')
        : tr('Meet a town in another language to bridge posts.')}
    </p>

    <section className="board-section" aria-label={tr('Hired')}>
      <h3 className="part-title">{tr('Hired')}</h3>
      {snapshot.translators.length === 0
        ? <p className="world-note">{tr('No translators hired yet.')}</p>
        : <ul className="board-roster">
          {snapshot.translators.map(item => <li key={item.id} className="board-roster-row">
            <div className="board-meta">
              <strong className="board-author" dir="auto">{item.npcName}</strong>
              {item.villageName && <><span className="board-sep" aria-hidden="true">·</span><span dir="auto">{item.villageName}</span></>}
              <span className="board-sep" aria-hidden="true">·</span>
              <span className="board-pair">{pairLabel(item.langA, item.langB)}</span>
              <span className="board-sep" aria-hidden="true">·</span>
              <span className="board-tag">{item.tier >= 2 ? tr('Moderator') : tr('Translator')}</span>
              <span className="board-sep" aria-hidden="true">·</span>
              <span>{tr('{fee} coins/msg', { fee: item.feePerTranslation })}</span>
              <span className="board-sep" aria-hidden="true">·</span>
              <span>{tr('{count} bridged', { count: item.translationsDone })}</span>
              {item.pausedReason === 'low_coins' && <>
                <span className="board-sep" aria-hidden="true">·</span>
                <span className="board-tag">{tr('Paused')}</span>
              </>}
            </div>
            {item.tier === 1 && <button
              type="button"
              className="world-button board-row-btn"
              disabled={busy || snapshot.coins < item.upgradeCost}
              title={tr('Upgrade to moderator')}
              onClick={() => void onUpgrade(item.npcId)}
            >
              <span>{tr('Upgrade')}</span>
              <Coins amount={item.upgradeCost} small />
            </button>}
          </li>)}
        </ul>}
    </section>

    <section className="board-section" aria-label={tr('Available to hire')}>
      <h3 className="part-title">{tr('Available to hire')}</h3>
      {snapshot.hireable.length === 0
        ? <p className="world-note">{hasMultipleLanguages ? tr('Talk to a café guest or a two-heart friend.') : tr('No bilingual locals ready yet.')}</p>
        : <ul className="board-roster">
          {snapshot.hireable.map(candidate => <li key={candidate.npcId} className="board-roster-row">
            <div className="board-meta">
              <strong className="board-author" dir="auto">{candidate.npcName}</strong>
              {candidate.villageName && <><span className="board-sep" aria-hidden="true">·</span><span dir="auto">{candidate.villageName}</span></>}
              <span className="board-sep" aria-hidden="true">·</span>
              <span className="board-pair">{pairLabel(candidate.langA, candidate.langB)}</span>
              {candidate.isGuest && <><span className="board-sep" aria-hidden="true">·</span><span className="board-tag">{tr('Café guest')}</span></>}
            </div>
            <button
              type="button"
              className="world-button primary board-row-btn"
              disabled={busy || snapshot.coins < candidate.hireCost}
              onClick={() => void onHire(candidate.npcId)}
            >
              <span>{tr('Hire')}</span>
              <Coins amount={candidate.hireCost} small />
            </button>
          </li>)}
        </ul>}
    </section>

    <section className="board-section" aria-label={tr('Active bridges')}>
      <h3 className="part-title">{tr('Active bridges')}</h3>
      {snapshot.bridges.length === 0
        ? <p className="world-note">{tr('No active bridges yet.')}</p>
        : <ul className="board-roster">
          {snapshot.bridges.map((edge, index) => <li key={`${edge.langA}-${edge.langB}-${index}`} className="board-roster-row">
            <div className="board-meta">
              <strong className="board-pair">{pairLabel(edge.langA, edge.langB)}</strong>
              {edge.viaLanguage && <>
                <span className="board-sep" aria-hidden="true">·</span>
                <span>{tr('via {language}', { language: boardLanguageName(tr.locale, edge.viaLanguage) })}</span>
              </>}
            </div>
          </li>)}
        </ul>}
    </section>

    {snapshot.clues.length > 0 && <section className="board-section" aria-label={tr('Where to look')}>
      <h3 className="part-title">{tr('Where to look')}</h3>
      <ul className="board-roster">
        {snapshot.clues.map((clue, index) => <li key={`${clue.langA}-${clue.langB}-${index}`} className="board-roster-row">
          <div className="board-meta">
            <strong className="board-pair">{pairLabel(clue.langA, clue.langB)}</strong>
            {clue.exampleCity && <>
              <span className="board-sep" aria-hidden="true">·</span>
              <span dir="auto">{tr('Heard near {city}', { city: clue.exampleCity })}</span>
            </>}
            {clue.cafeHint && <>
              <span className="board-sep" aria-hidden="true">·</span>
              <span>{tr('Check a café for bilingual travelers.')}</span>
            </>}
          </div>
        </li>)}
      </ul>
    </section>}
  </div>
}
