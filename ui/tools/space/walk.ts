import type { Tab } from './browser.ts'

/** Goes from screen to screen as somebody would, and hands each one over. */

const WAYS = { 'talk by voice': 'said', 'talk by typing': 'typed', 'talk by building': 'built', 'talk by picking': 'picked' } as const
const VILLAGE = 'villages=levant-hills&tiers=welcome:1,plaza:1,shop:1,home:1,cafe:1&coins=140&words=many'

/** Whoever walks through the app. */
interface Walker {
  tab: Tab
  /** Begins anew in the preview of the app (ui/tools/app-preview.tsx), as somebody who comes there for the first time. */
  open: (query: string) => Promise<void>
  press: (selector: string) => Promise<unknown>
  /** Hands over what is on the screen now. */
  take: (screen: string) => Promise<void>
}

async function beginning({ tab, open, press, take }: Walker): Promise<void> {
  await open('beginning')
  await tab.until('document.querySelector(".opening-begin:not(:disabled)")', 'the first screen of somebody new')
  await tab.sleep(800)
  await take('title')
  await open(`title&${VILLAGE}`)
  await tab.until('document.querySelector(".overland-welcome .opening-begin")', 'the start of somebody who is back')
  await tab.sleep(1500)
  await take('start')
  await press('.layers-control > button')
  await tab.until('document.querySelector(".layers-panel")', 'the layers')
  await tab.sleep(900)
  await take('layers')
}

async function map({ tab, open, press, take }: Walker): Promise<void> {
  await open('')
  await tab.until('document.querySelector(".overland-root canvas") && document.querySelector(".beginnings li button")', 'the map')
  await tab.sleep(1500)
  await take('map')
  /** Opens the list of the languages, which has the keys for how many of them the maps show. */
  const list = async (among: 'first' | 'last') => {
    await press('.overland-switches .icon')
    await tab.until('document.querySelector(".atlas .among-keys")', 'the keys for the languages')
    await press(`.among-keys > :${among}-child`)
  }
  await list('last')
  await press('.atlas-close')
  await tab.sleep(900)
  await take('languages on the globe')
  await press('.overland-zoom .world-button:nth-of-type(4)')
  await tab.until('document.querySelector(".flat-page .flat-row button")', 'the flat map')
  await tab.sleep(900)
  await take('flat map')
  await press('.flat-head > .world-button')
  await tab.sleep(300)
  await list('first')
  await press('.atlas-close')
  await tab.sleep(300)
  await press('.beginnings li button')
  await tab.until('document.querySelector(".overland-card")', 'the card of a place')
  await tab.sleep(1500)
  await take('place')
  await press('.overland-card .overland-close')
  await tab.sleep(300)
  await list('last')
  await tab.until('document.querySelector(".atlas-row")', 'the languages')
  await tab.sleep(500)
  await take('languages')
  await press('.atlas-row')
  await tab.sleep(1200)
  await take('language')
  // A town of one's own, with what there is to play in it. The languages lead to it.
  await open('villages=city-damascus%2Bcafe%2Bgym&coins=140')
  await tab.until('document.querySelector(".town-map")', 'a town of their own')
  await tab.sleep(1200)
  await press('.scene-panel-close')
  await press('.town-map')
  await tab.until('document.querySelector(".overland-root canvas")', 'the map around it')
  await tab.sleep(1500)
  await list('first')
  await press('.atlas-row')
  await tab.until('document.querySelector(".atlas-cities .game-signs")', 'towns with something to play')
  await tab.run('document.querySelector(".atlas-cities .game-signs").closest("button").click()')
  await tab.until('document.querySelector(".overland-card .town-range")', 'the card of their town')
  await press('.town-range summary')
  await tab.sleep(1500)
  await take('own town')
  await press('.overland-card .overland-close')
  await press('.overland-switches > span:nth-of-type(2) > .icon')
  await tab.until('document.querySelector(".skellynet-board canvas")', 'the network')
  await tab.sleep(900)
  await take('network')
}

async function talks({ tab, open, press, take }: Walker): Promise<void> {
  for (const [screen, way] of Object.entries(WAYS)) {
    // The longest name that a level has stands in the head of the talk.
    await open(`${VILLAGE}&way=${way}&stands=2,1`)
    await tab.until('document.querySelector(".dialogue-choices .primary")', 'the card of somebody')
    await tab.sleep(500)
    if (way === 'said') await take('card')
    await press('.dialogue-choices .primary')
    await tab.until('document.querySelector(".talk-top")', 'the talk')
    await tab.sleep(1800)
    await take(screen)
    if (way !== 'said') continue
    await press('.voice-pad')
    await tab.until('document.querySelector(".voice-face .inspection-spectrogram")', 'the picture of what is said')
    await tab.sleep(1500)
    await take('talk while recording')
    await press('.talk-tools .info-tip > button')
    await tab.until('document.querySelector(".pace-quick-more")', 'the quick difficulty popover')
    await tab.sleep(200)
    await press('.pace-quick-more')
    await tab.until('document.querySelector(".pace-side canvas")', 'the difficulty')
    await tab.sleep(600)
    await take('difficulty')
  }
  // Whoever begins has the most to say with, once they ask for it.
  await open(`${VILLAGE}&way=said&stands=0,0&level=absolute_zero`)
  await tab.until('document.querySelector(".dialogue-choices .primary")', 'the card of somebody')
  await tab.sleep(300)
  await press('.dialogue-choices .primary')
  await tab.until('document.querySelector(".ideas-key")', 'the key for ideas')
  await tab.sleep(900)
  await press('.ideas-key')
  await tab.until('document.querySelector(".composer-ideas .answer-idea") && document.querySelector(".composer-ideas .talk-line")', 'what could be said')
  await tab.sleep(300)
  await take('talk with ideas')
}

async function village({ tab, open, press, take }: Walker): Promise<void> {
  await open(VILLAGE)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await tab.sleep(1200)
  await press('.scene-panel-close')
  await tab.sleep(400)
  await take('town')
  await press('.town-purse')
  await tab.sleep(500)
  await take('bag')
  await press('.scene-panel .world-link')
  await tab.sleep(500)
  await take('rules')
  await press('.scene-panel-close')
}

/** In front of something in the village that has a screen of its own, and into it. */
async function enter({ tab, open, press }: Walker, role: string, query: string, there: string): Promise<void> {
  // What is asked for here goes before what every village has.
  await open(`${query}&${VILLAGE}`)
  // The village is drawn before anybody can walk in it.
  await tab.until(`document.querySelector('.town-pin.place button[data-role=${role}]')`, `the ${role} in the village`)
  await tab.sleep(600)
  await press('.scene-panel-close')
  await tab.run(`document.querySelector('.town-pin.place button[data-role=${role}]').click()`)
  await tab.until(`document.querySelector(${JSON.stringify(there)})`, `the way into the ${role}`)
}

/** Goes on as soon as there is something to go on from, until something else is there. */
async function onward({ tab }: Walker, end: string, what: string): Promise<void> {
  await tab.run(`window.goOn = setInterval(() => document.querySelector('.gym-next:not(:disabled)')?.click(), 120)`)
  // It takes as long as somebody speaks in it.
  await tab.until(`document.querySelector(${JSON.stringify(end)})`, what, 180)
  await tab.run('clearInterval(window.goOn)')
  await tab.sleep(600)
}

/** To one of the things in the gym. */
async function station(walker: Walker, nth: number): Promise<void> {
  const { tab, press } = walker
  await enter(walker, 'gym', 'instead=gym&take=0.7&equipment=bag,speed_bag', '.gym-hall .primary:not(:disabled)')
  await press(`.gym-station:nth-child(${nth})`)
  await tab.until('document.querySelector(".gym-hall .primary:not(:disabled)")', 'what one does there')
  await tab.sleep(700)
}

async function bar(walker: Walker): Promise<void> {
  const { tab, press, take } = walker
  await station(walker, 1)
  await take('gym')
  await press('.gym-hall .primary')
  await tab.until('document.querySelector(".gym-match .timed-word")', 'a line to lift')
  await tab.sleep(300)
  await press('.voice-pad')
  await tab.until('document.querySelector(".gym .live-recording")', 'the picture of what is said')
  await take('gym while recording')
  await tab.until('document.querySelectorAll(".gym-match .timed-words").length === 2 && document.querySelector(".gym-next:not(:disabled)")', 'what came of it')
  await tab.sleep(1200)
  await take('gym after a take')
  // Later on words are covered, and there is a purse to have a look at them.
  await onward(walker, '.gym .line-purse', 'a line with something covered')
  await take('gym with covered words')
  await onward(walker, '.gym-result', 'the end of a round')
  await take('gym at the end')
}

async function bag(walker: Walker): Promise<void> {
  const { tab, press, take } = walker
  await station(walker, 2)
  await take('punching bag')
  await press('.gym-hall .primary')
  await tab.until('document.querySelector(".ring-cards")', 'the lines on the punches')
  await tab.until('document.querySelector(".ring-lines .gym-score")', 'what landed', 60)
  await tab.sleep(600)
  await take('bag after a combination')
  await onward(walker, '.gym-result', 'the end of a bout')
  await take('bag at the end')
}

async function speed(walker: Walker): Promise<void> {
  const { tab, press, take } = walker
  await station(walker, 3)
  await take('speed bag')
  await press('.gym-hall .primary')
  await tab.until('document.querySelectorAll(".gym-belt > li").length > 2 && document.querySelector(".speed-now .line-to-say")', 'a few words')
  await take('speed bag while recording')
  await onward(walker, '.gym-result', 'the end of a bout')
  await take('speed bag at the end')
}

/** Into the garden, to one of the games there. */
async function game(walker: Walker, nth: number): Promise<void> {
  const { tab, press } = walker
  await enter(walker, 'garden', 'tiers=welcome:1,plaza:1,shop:1,home:1,cafe:1,garden:1&nights=1&many=16&take=0.7', '.garden-hall .primary:not(:disabled)')
  await press(`.gym-station:nth-child(${nth})`)
  await tab.sleep(700)
}

async function garden(walker: Walker): Promise<void> {
  const { tab, press, take } = walker
  await game(walker, 1)
  await take('garden')
  await press('.garden-hall .primary')
  await tab.until('document.querySelectorAll(".bug-sign").length > 1 && document.querySelector(".garden-called > *")', 'beetles and a word that is called', 40)
  // Its name takes more room than what covers it.
  await press('.garden-called ~ .world-button')
  await tab.sleep(500)
  await take('garden with the slingshot')
  await game(walker, 2)
  await press('.garden-hall .primary')
  await tab.until('document.querySelectorAll(".garden-shouted > li").length > 2 && document.querySelector(".bug-sign")', 'words that were shouted', 40)
  await take('garden with the megaphone')
  await game(walker, 3)
  await press('.garden-hall .primary')
  await tab.until('document.querySelector(".garden .live-recording")', 'the picture of what is said', 40)
  await take('garden while watering')
  await tab.until('document.querySelector(".garden .gym-score")', 'what came of it', 40)
  await tab.sleep(1200)
  await take('garden after a take')
  await onward(walker, '.garden .gym-result', 'everything watered')
  await take('garden at the end')
}

async function café(walker: Walker): Promise<void> {
  const { tab, press, take } = walker
  // Long orders, with everything there to read.
  await enter(walker, 'cafe', 'step=6', '.room-bar .primary')
  await press('.room-bar .primary')
  await tab.until('document.querySelector(".cafe-door .primary:not(:disabled)")', 'the counter')
  await tab.sleep(600)
  await take('café')
  await press('.cafe-door .primary')
  await tab.until('document.querySelector(".cafe-bubble")', 'a guest')
  await press('.cafe-keys > button')
  await tab.sleep(900)
  await take('café with a guest')
  await tab.until('document.querySelector(".cafe-keys > button:nth-of-type(2):not(:disabled)")', 'an order to say back')
  await press('.cafe-keys > button:nth-of-type(2)')
  await tab.until('document.querySelector(".cafe .live-recording")', 'the picture of what is said')
  await tab.sleep(300)
  await take('café while recording')
  await tab.run(`window.goOn = setInterval(() => {
    if (document.querySelector('.cafe-says')) return
    const more = document.querySelector('.cafe-many') || !document.querySelector('.cafe-bubble[data-mood=waiting]') ? [] : window.wanted() ?? []
    for (const { good, count } of more) for (let nth = 0; nth < count; nth++) document.querySelector('.cafe-good[data-good="' + good + '"]')?.click()
    document.querySelector('.cafe-keys .primary:not(:disabled)')?.click()
  }, 200)`)
  await tab.until('document.querySelector(".cafe-result")', 'the end of a shift')
  await tab.run('clearInterval(window.goOn)')
  await tab.sleep(600)
  await take('café at the end')
}

async function square(walker: Walker): Promise<void> {
  const { tab, press, take } = walker, onward = '.scene-panel-part > .primary'
  // The longest lines there are, and the most people.
  await enter(walker, 'plaza', 'hard=95', onward)
  await press(onward)
  await tab.until('document.querySelector(".square-door .primary:not(:disabled)")', 'the way onto the square')
  await tab.sleep(700)
  await take('square')
  await press('.square-door .primary')
  await tab.until('document.querySelector(".square-again[data-speaking]")', 'somebody who is looking for somebody')
  await tab.sleep(300)
  await take('square with a call')
  await press('.square-keys > button:nth-of-type(2)')
  await tab.sleep(600)
  await take('square with the words')
  await tab.run(`window.goOn = setInterval(() => document.querySelector('.square-person:not([aria-disabled=true])[data-person="' + window.meant() + '"]')?.click(), 200)`)
  await tab.until('document.querySelector(".square-result")', 'the end of a round', 60)
  await tab.run('clearInterval(window.goOn)')
  await tab.sleep(900)
  await take('square at the end')
}

async function pages({ tab, open, press, take }: Walker): Promise<void> {
  await open(VILLAGE)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await tab.sleep(600)
  for (const [screen, place] of Object.entries({ chat: 'chat', practice: 'practice', progress: 'skills' })) {
    await press(`.destination[data-place=${place}]`)
    await tab.sleep(1200)
    // What is told once, and then the page itself.
    if (await tab.run('Boolean(document.querySelector("dialog[open]"))')) {
      await take(`${screen} at first`)
      await tab.run('document.querySelector("dialog[open]").requestClose()')
      await tab.sleep(500)
    }
    await take(screen)
  }
  // The same ideas where there is no village around them. No other row of keys has as much in it.
  await open(VILLAGE)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await press('.destination[data-place=chat]')
  await tab.until('document.querySelector(".start-conversation-button:not(:disabled)")', 'the beginning of a chat')
  await press('.start-conversation-button')
  await tab.until('document.querySelector(".ideas-key")', 'the key for ideas in a chat')
  await press('.ideas-key')
  await tab.until('document.querySelector(".composer-ideas .answer-idea")', 'answers to repeat in a chat')
  await tab.sleep(500)
  await take('chat with ideas')
  await open(`${VILLAGE}&cards`)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await press('.destination[data-place=practice]')
  await tab.until('document.querySelector(".drill-card-position")', 'a card')
  await tab.sleep(900)
  await take('practice with cards')
  await tab.run(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ',', code: 'Comma', ctrlKey: true, bubbles: true }))`)
  await tab.until('document.querySelector(".settings-modal")', 'the settings')
  await tab.sleep(500)
  await take('settings')
}

/** The coach is spoken to like everybody else: with a question beside the chat, and with what a message was meant to say. */
async function coach({ tab, open, press, take }: Walker): Promise<void> {
  await open(VILLAGE)
  await tab.until('document.querySelector(".town-hud")', 'the village')
  await press('.destination[data-place=chat]')
  await tab.until('document.querySelector(".start-conversation-button:not(:disabled)")', 'the beginning of a chat')
  await press('.start-conversation-button')
  await tab.until('document.querySelector(".msg.bot") && document.querySelector(".voice-pad:not(:disabled)")', 'their first words')
  await press('.voice-pad')
  await tab.until('document.querySelector(".voice-pad[data-live=true]")', 'the recorder')
  await tab.sleep(600)
  await press('.voice-pad')
  await tab.until('document.querySelector(".voice-send:not(:disabled)")', 'what was said')
  await press('.voice-send')
  await tab.until('document.querySelectorAll(".msg.bot").length > 1', 'an answer')
  // On a phone the coach lies over the chat, and beside it on a desktop.
  await press('.chat-coach')
  const key = '.coach-input-row .voice-key'
  await tab.until(`document.querySelector("${key}:not(:disabled)")`, 'the coach')
  await tab.sleep(900)
  await take('coach')
  await press(key)
  await tab.until('document.querySelector(".coach-input-row .voice-face .inspection-spectrogram")', 'the picture of a question')
  await tab.sleep(1500)
  await take('coach while recording')
  await press(key)
  await tab.until('document.querySelector(".coach-input")?.value && document.querySelector(".coach-send:not(:disabled)")', 'the question')
  await tab.sleep(300)
  await take('coach with a question')
  await press('.coach-send')
  await tab.until('document.querySelector(".coach-msg.coach")', 'the answer of the coach')
  await tab.sleep(300)
  await take('coach with an answer')
  await tab.run('document.querySelector(".mobile-coach .coach-collapse")?.click()')
  await tab.sleep(600)
  // Where there is little room the key for it is behind the one for everything else.
  const about = '.chat .msg.me .message-tools-icon[aria-haspopup=dialog], .message-tools-item[aria-haspopup=dialog]'
  if (!await tab.run(`Boolean(document.querySelector('${about}'))`)) await press('.chat .msg.me .message-tools-more')
  await tab.until(`document.querySelector('${about}')`, 'the tools of a message')
  await press(about)
  await tab.until('document.querySelector("dialog .feedback-context .voice-key:not(:disabled)")', 'what the coach says about a message')
  await tab.run('document.querySelector(".feedback-context").scrollIntoView({ block: "center" })')
  await tab.sleep(300)
  await take('feedback')
  await press('.feedback-context .voice-key')
  await tab.until('document.querySelector(".feedback-context .voice-face .inspection-spectrogram")', 'the picture of a note')
  await tab.sleep(1500)
  await take('feedback while recording')
}

/** Every part begins by itself, so each of them can be walked alone. */
export const PARTS: Record<string, (walker: Walker) => Promise<void>> = { beginning, map, talks, village, bar, bag, speed, garden, café, square, pages, coach }

/** Walks through these parts of the app, or through all of it. */
export async function walk(tab: Tab, address: string, locale: string, take: Walker['take'], only: readonly string[] = Object.keys(PARTS)): Promise<void> {
  const open = async (query: string) => {
    await tab.run('location.origin === "null" || localStorage.clear()')
    await tab.go(`${address}/tools/app-preview.html?pace=150&still&language=arabic&locale=${locale}&${query}`)
  }
  for (const part of only) await PARTS[part]({ tab, open, press: selector => tab.run(`document.querySelector(${JSON.stringify(selector)})?.click()`), take })
}
