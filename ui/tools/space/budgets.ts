/** What one screen showed. */
export interface Measured {
  /** Every thin row on it: its height within its edges, and by how much its parts are wider than itself, in CSS pixels. */
  rows: { name: string; height: number; over: number }[]
  /** What can be pressed and lies partly under something else or outside of the window. */
  covered: string[]
  /** Words that end on another line than they begin on. */
  broken: string[]
  /** Text with a line over the edge of the box it stands in. */
  outOfBox: string[]
  /** Words to build with and lines to say that are cut through at the edge of their list, or lie over one another. */
  cut: string[]
  /** The sizes of the lines to pick from, when they are not all the same: of their letters and of their boxes. */
  uneven: string[]
  /** Words that can be read, without what is only read aloud. */
  words: number
  /** Every text they stand in, and how many of them are in it. */
  texts: readonly { text: string; words: number }[]
  /** How much of the talk its messages have, from 0 to 1, or null when there is no talk. */
  messages: number | null
  /** How high the recorder's picture of what is said is, in CSS pixels, and how much of the recorder's width it has, or
   * null when nothing can be recorded. */
  picture: { height: number; share: number } | null
  /** By how much the page is wider than the window. */
  over: number
}

/** One line of controls: --row, and a frame or a shadow of one of them. */
const ROW: Record<'phone' | 'desktop', number> = { phone: 50, desktop: 42 }

export type Size = 'phone' | 'desktop'
type Each = Record<Size, number>

/** The picture of what is said, the waveform over the spectrogram, is what somebody looks at while they speak. Until they
 * drag it lower themselves, it is never lower than this and has never less of the width, at rest as well as while it records,
 * and nothing takes its place. */
const PICTURE = { height: 88, share: 0.72 }

/** How many words a screen may have, in English, and how much of a talk belongs to what is said in it. Both are what the
 * screens had on 26 December 2026, with a little room: they may get smaller, and a screen that needs more has too much on
 * it. A talk counts everything that is offered to say with its sound and its meaning, and on a desktop the village around it.
 * How much an answer takes was set anew on 27 December, when the panels had become too small to work in: words to build
 * with are counted here with as many as there can be, and every panel can be dragged lower. */
export const SCREENS: Record<string, { words: Each; messages?: Each; records?: true }> = {
  title: { words: { phone: 18, desktop: 18 } },
  // On 27 December 2026 the beginning could be asked for again from here, which takes two words.
  start: { words: { phone: 22, desktop: 28 } },
  layers: { words: { phone: 31, desktop: 50 } },
  map: { words: { phone: 25, desktop: 35 } },
  // Both were asked for on 28 December 2026: the names of all languages at once, and a table of them with how much is clear.
  'languages on the globe': { words: { phone: 62, desktop: 110 } },
  'flat map': { words: { phone: 50, desktop: 112 } },
  place: { words: { phone: 45, desktop: 70 } },
  // Every language stands there twice, in the reader's words and in its own. That was asked for on 27 December 2026.
  languages: { words: { phone: 70, desktop: 150 } },
  language: { words: { phone: 70, desktop: 148 } },
  // How far a town reaches came on 30 December 2026. It stands open here, with everything that it is made of.
  'own town': { words: { phone: 64, desktop: 76 } },
  network: { words: { phone: 80, desktop: 82 } },
  town: { words: { phone: 30, desktop: 45 } },
  bag: { words: { phone: 22, desktop: 38 } },
  rules: { words: { phone: 57, desktop: 65 } },
  card: { words: { phone: 28, desktop: 42 } },
  // The gym came on 29 December 2026, and that evening its settings, the pictures of both voices and the bags were asked for.
  gym: { words: { phone: 62, desktop: 72 } },
  'gym while recording': { words: { phone: 44, desktop: 50 }, records: true },
  'gym after a take': { words: { phone: 42, desktop: 72 }, records: true },
  // From the second set on words are covered, and a purse with coins stands among the tools of the line.
  'gym with covered words': { words: { phone: 44, desktop: 50 }, records: true },
  'gym at the end': { words: { phone: 54, desktop: 62 } },
  'punching bag': { words: { phone: 68, desktop: 106 } },
  // The table of measures went from here on 30 December 2026, and at the end only the lines that went worst are there at first.
  'bag after a combination': { words: { phone: 48, desktop: 70 }, records: true },
  'bag at the end': { words: { phone: 50, desktop: 60 } },
  'speed bag': { words: { phone: 66, desktop: 76 } },
  'speed bag while recording': { words: { phone: 34, desktop: 44 }, records: true },
  'speed bag at the end': { words: { phone: 36, desktop: 58 } },
  // The garden came on 30 December 2026. This is what its screens had then, with a little room.
  garden: { words: { phone: 46, desktop: 54 } },
  'garden with the slingshot': { words: { phone: 24, desktop: 34 } },
  'garden with the megaphone': { words: { phone: 28, desktop: 38 }, records: true },
  'garden while watering': { words: { phone: 28, desktop: 36 }, records: true },
  'garden after a take': { words: { phone: 28, desktop: 58 }, records: true },
  'garden at the end': { words: { phone: 32, desktop: 42 } },
  // So did serving in the café. Eight things are on its menu by then, each with what it is called.
  'café': { words: { phone: 44, desktop: 52 } },
  'café with a guest': { words: { phone: 42, desktop: 50 } },
  'café while recording': { words: { phone: 22, desktop: 30 }, records: true },
  'café at the end': { words: { phone: 30, desktop: 38 } },
  // And the square. The lines are the longest there are, and each of them stands there with what it means.
  square: { words: { phone: 24, desktop: 31 } },
  'square with a call': { words: { phone: 8, desktop: 18 } },
  'square with the words': { words: { phone: 50, desktop: 62 } },
  'square at the end': { words: { phone: 136, desktop: 174 } },
  'talk by voice': { words: { phone: 45, desktop: 90 }, messages: { phone: 0.72, desktop: 0.71 }, records: true },
  'talk with ideas': { words: { phone: 60, desktop: 105 }, messages: { phone: 0.5, desktop: 0.6 }, records: true },
  'talk while recording': { words: { phone: 45, desktop: 90 }, messages: { phone: 0.72, desktop: 0.71 }, records: true },
  'talk by typing': { words: { phone: 50, desktop: 90 }, messages: { phone: 0.7, desktop: 0.71 } },
  'talk by building': { words: { phone: 120, desktop: 240 }, messages: { phone: 0.36, desktop: 0.38 } },
  'talk by picking': { words: { phone: 130, desktop: 155 }, messages: { phone: 0.38, desktop: 0.62 } },
  difficulty: { words: { phone: 100, desktop: 138 } },
  chat: { words: { phone: 48, desktop: 60 } },
  'chat with ideas': { words: { phone: 65, desktop: 90 } },
  // The coach can be spoken to since 1 January 2027. This is what its screens had then, with a little room.
  coach: { words: { phone: 14, desktop: 38 } },
  'coach while recording': { words: { phone: 16, desktop: 40 }, records: true },
  'coach with a question': { words: { phone: 22, desktop: 45 } },
  'coach with an answer': { words: { phone: 30, desktop: 56 } },
  feedback: { words: { phone: 38, desktop: 38 } },
  'feedback while recording': { words: { phone: 40, desktop: 40 }, records: true },
  'practice at first': { words: { phone: 70, desktop: 126 } },
  'practice with cards': { words: { phone: 37, desktop: 74 } },
  practice: { words: { phone: 18, desktop: 54 } },
  progress: { words: { phone: 96, desktop: 155 } },
  settings: { words: { phone: 25, desktop: 38 } },
}

/** What takes the most words on a screen comes first, and what stands there several times is named once. */
function mostWords(texts: Measured['texts']): string {
  const all = new Map<string, { times: number; words: number }>()
  for (const { text, words } of texts) { const { times, words: before } = all.get(text) ?? { times: 0, words: 0 }; all.set(text, { times: times + 1, words: before + words }) }
  return [...all].sort(([, one], [, other]) => other.words - one.words).map(([text, { times }]) => times > 1 ? `${text} (${times} times)` : text).join(' | ')
}

/** What is wrong with a screen. Words are only counted in English: other languages need more of them for the same thing. */
export function faultsOf(screen: string, size: Size, measured: Measured, english: boolean): string[] {
  const budget = SCREENS[screen]
  if (!budget) throw new Error(`No budget for the screen ${screen}`)
  const faults: string[] = []
  for (const { name, height, over } of measured.rows) {
    if (height > ROW[size]) faults.push(`the row ${name} is ${height} px high, ${ROW[size]} at most`)
    if (over > 1) faults.push(`the row ${name} is ${over} px too narrow for what stands in it`)
  }
  for (const name of measured.covered) faults.push(`"${name}" is partly covered`)
  for (const word of measured.broken) faults.push(`"${word}" is broken in two`)
  for (const text of measured.outOfBox) faults.push(`"${text}" goes over the edge of its box`)
  for (const text of measured.cut) faults.push(`"${text}" is cut through or lies over something`)
  if (measured.uneven.length) faults.push(`the lines to pick from have different sizes: ${measured.uneven.join(', ')}`)
  if (measured.over > 1) faults.push(`the page is ${measured.over} px wider than the window`)
  if (english && measured.words > budget.words[size]) faults.push(`${measured.words} words, ${budget.words[size]} at most: ${mostWords(measured.texts)}`)
  if (budget.messages) {
    if (measured.messages === null) faults.push('no talk to measure')
    else if (measured.messages < budget.messages[size]) faults.push(`the messages have ${Math.round(measured.messages * 100)} % of the talk, at least ${Math.round(budget.messages[size] * 100)} % is theirs`)
  }
  if (budget.records) {
    if (measured.picture === null) faults.push('nothing to record with')
    else {
      if (measured.picture.height < PICTURE.height) faults.push(`the picture of what is said is ${Math.round(measured.picture.height)} px high, at least ${PICTURE.height} are its own`)
      if (measured.picture.share < PICTURE.share) faults.push(`the picture of what is said has ${Math.round(measured.picture.share * 100)} % of the width, at least ${Math.round(PICTURE.share * 100)} % is its own`)
    }
  }
  return faults
}
