import { useState } from 'react'
import { HeightsKept } from '../../src/components/layout/Resizable'
import { AnswerComposer } from '../../src/features/conversation/composer/ways/AnswerComposer'
import { AnswerSwitch } from '../../src/features/conversation/composer/ways/AnswerSwitch'
import { HelpSwitches } from '../../src/features/conversation/composer/HelpSwitches'
import { CoachPanelTabs } from '../../src/features/conversation/coaching/CoachPanelTabs'
import { ConversationFeedbackCard } from '../../src/features/conversation/coaching/ConversationFeedbackCard'
import { ToolbarIcon } from '../../src/components/controls/ToolbarIcon'
import { chosen, waysHere, type KeptWays } from '../../src/domain/conversation/answer-ways'
import type { AnswerWay, ConversationFeedback } from '../../src/generated/contracts'
import { EXAMPLE_LINES } from './answer-lines'

const feedback: ConversationFeedback = { grammar: 3, conversation: 5, answers: {} }
/** What each way of answering asks for here. */
const HOW: Record<AnswerWay, string> = {
  said: 'Edit the draft and press Send, or try the microphone controls with a simulated recording.',
  typed: 'Write a reply and press Send.',
  built: 'Press the grip of a word to put it in the line. Press the word for its meaning and its other forms. The words are fixed here. In the app an AI chooses them for the moment.',
  picked: 'Press the line that answers the question. The lines are fixed here. In the app an AI writes them for the moment.',
}

export function ChatExample() {
  const [input, setInput] = useState('Ayer fui al mercado.')
  const [sent, setSent] = useState(false)
  const [recording, setRecording] = useState(false)
  const [autoSend, setAutoSend] = useState(false)
  const [mode, setMode] = useState<'tap' | 'hold'>('tap')
  const [tab, setTab] = useState<'coaching' | 'progress'>('coaching')
  const [translation, setTranslation] = useState(false)
  const [saved, setSaved] = useState(false)
  const [notice, setNotice] = useState(HOW.said)
  const [ways, setWays] = useState<KeptWays>({ used: [], hidden: [] })
  const here = waysHere(ways, 'heard')
  const [shown, setShown] = useState({ meanings: false, sounds: false })
  function choose(way: AnswerWay) { setWays(chosen(way, ways)); if (!sent) setNotice(HOW[way]) }
  function send() {
    setSent(true); setInput('')
    setNotice('The example used a fixed reply. In the app, Send starts an AI turn; partner replies and coaching can arrive separately. Press Reset example to begin again.')
  }
  function finish() {
    setRecording(false)
    if (autoSend) send()
    else { setInput('Ayer fui al mercado.'); setNotice('This fixed transcript is ready to edit. With Auto-send off, you review the draft before sending.') }
  }
  return <>
    <h1>Send a message</h1><p className="docs-demo-explanation" role="status">{notice}</p>
    <div className="docs-demo-chat-grid">
      <div>
        <div className="docs-demo-message"><strong>Sample partner</strong><p lang="es">¿Qué hiciste el fin de semana?</p>
          <div className="docs-demo-actions"><button type="button" className="btn" aria-pressed={translation} onClick={() => setTranslation(value => !value)}><ToolbarIcon name="translate" />Translation</button><button type="button" className="btn" aria-pressed={saved} onClick={() => setSaved(value => !value)}><ToolbarIcon name={saved ? 'deck-added' : 'deck-add'} />{saved ? 'Added to Practice (sample)' : 'Add to Practice'}</button></div>
          {translation && <p>What did you do at the weekend?</p>}
        </div>
        {sent && <div className="docs-demo-message"><strong>Fixed example reply</strong><p lang="es">¡Qué bien! ¿Qué compraste?</p><p>The text you typed is not assessed in this example.</p></div>}
        <div className="docs-demo-composer"><HeightsKept value={false}><AnswerComposer
          controls={own => <><AnswerSwitch here={here} saying="heard" onChoose={choose} />{(here.way === 'built' || here.way === 'picked') && <HelpSwitches shown={shown} onShow={change => setShown(now => ({ ...now, ...change }))} letters={false} />}{own}</>}
          answering={{ way: here.way, offered: null, clear: () => {}, sendUnsaid: () => {}, pick: send, build: send,
            puzzle: () => setNotice('That line answers something else, so it is not sent. It shows which question it would answer.') }}
          message={{ id: 'example', lines: EXAMPLE_LINES }} greeting={null} script={{ lang: 'es', dir: 'ltr' }} shown={shown} busy={false} active
          voice={{ input, onInput: setInput, available: !sent, sending: false, recording, transcribing: false,
            autoSend, onAutoSend: setAutoSend, mode, onMode: setMode, targetLanguageTag: 'es', targetLanguageName: 'Español',
            onSend: send, onToggleRecording: () => recording ? finish() : setRecording(true), onHoldStart: () => setRecording(true), onHoldEnd: finish,
            onDiscardRecording: () => { setRecording(false); setNotice('Simulated recording discarded.') },
            stream: recording ? <p>Simulated recording</p> : null }} /></HeightsKept></div>
      </div>
      <aside className="docs-demo-coach"><CoachPanelTabs tab={tab} onTab={setTab} />
        {tab === 'coaching' ? <><p>Fixed feedback for an earlier example message, “Ayer go al mercado.”</p><ConversationFeedbackCard feedback={feedback} /></>
          : <p>The chat’s Progress panel shows evidence and activity for that conversation. Language-wide progress is available from the profile and Progress page.</p>}
      </aside>
    </div>
  </>
}
