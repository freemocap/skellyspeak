// The gym. On the bar: lines that people have said to you, in three sets that show less and less of them. On the bag: short ones, as
// many as there is time for. The next one is there at once: nobody waits until the last one has been heard.
import { toCanvas } from '../../../../../ui/src/features/world/art/canvas'
import { ACCENTS, RAMPS, channels } from '../../../../../ui/src/features/world/art/palette'
import { bag, gymRoom, lamps, rack } from './art'
import { createLifter } from './lifter'
import { looks, pack, wordsOf } from './lines'
import { chance, createRecorder, el, faceOf, hearing, longOf, mixed, pay, pressed, say, sleep, sounds, stageIn, still, type Said, type Stage } from './kit'

const css = (tone: number) => `rgb(${channels(tone).slice(0, 3).join(' ')})`
const MARKS = ['Ωñ', 'ЖаΣ', '文か', 'عλн', 'கЯ', 'ጀ山', 'नጸ']
export interface Shown { box: HTMLElement; hear: HTMLButtonElement; words: HTMLElement[]; now: (share: number) => void; speak: (on: boolean) => void }
/** A line with the face of whoever said it. Words that are covered open when they are pressed, and that costs nothing. */
export function showLine(line: Said, covered: (n: number) => boolean, { meaning = false }: { meaning?: boolean } = {}): Shown {
  const words = wordsOf(line.text).map((word, n) => {
    const shown = el('button', { type: 'button', 'data-hidden': covered(n), 'data-marks': MARKS[n % MARKS.length].repeat(3).slice(0, Math.max(2, Math.ceil(word.length * 0.7))) }, word)
    shown.addEventListener('click', () => shown.removeAttribute('data-hidden'))
    return shown
  })
  const { face, speak } = faceOf(line.look, line.text.length, innerWidth < 760 ? 1 : 1.2), hear = el('button', { type: 'button', class: 'world-button', disabled: true }, 'Hear it')
  const box = el('div', { class: 'said-by' }, face, el('div', {}, el('small', {}, `${line.who}, ${line.town}`), el('div', { class: 'line-said', lang: 'es' }, ...words), meaning && el('p', { class: 'meaning-of' }, line.meaning)), hear)
  const letters = wordsOf(line.text).map(word => word.length + 1), all = letters.reduce((sum, n) => sum + n, 0)
  return { box, words, speak, hear, now: share => { let at = 0; words.forEach((word, n) => { const from = at / all; at += letters[n]; word.toggleAttribute('data-now', share > from && share <= at / all && share < 1) }) } }
}
/** Which words came across. The sketch cannot hear them: somebody who speaks for half as long as the line takes has said half of it. */
export function judge(line: Said, seconds: number, slips: number, real: boolean): boolean[] {
  const words = wordsOf(line.text), share = real ? seconds / (longOf(line) * 0.62) : 1, wrong = Math.random() < slips ? Math.floor(Math.random() * words.length) : -1
  return words.map((_, n) => n / words.length < share && n !== wrong)
}

export function gym(scene: HTMLElement, panel: HTMLElement, status: HTMLElement, station: 'bar' | 'bag', signal: AbortSignal, leave: () => void): void {
  const lifter = createLifter(), recorder = createRecorder(signal), slot = el('div', { class: 'slot' })
  panel.replaceChildren(slot, recorder.box)
  lifter.mode = station
  let room: HTMLCanvasElement | null = null, lit = 0, flash = 0
  const [stand, sack] = [toCanvas(rack()), toCanvas(bag())]
  const dust: { x: number; y: number; dx: number; dy: number; age: number; tone: string }[] = []
  const swing = { at: 0, speed: 0 }
  const over = el('div', { class: 'over' }); scene.append(over)
  let stage: Stage
  const view = () => { const scale = Math.min(stage.h * 0.86, stage.w * (station === 'bar' ? 0.92 : 0.86)); return { x: Math.round(station === 'bar' ? stage.w / 2 : stage.w / 2 - scale * 0.32), y: Math.round(stage.h * 0.67), scale } }
  const sackAt = () => { const { x, scale } = view(); return { x: Math.round(x + scale * 0.56), y: Math.round(stage.h * 0.2) } }
  const puff = (x: number, y: number, many: number, tone: string, up = 40) => { if (still) return; for (let n = 0; n < many; n += 1) dust.push({ x, y, dx: chance(-50, 50), dy: chance(-up, up * 0.3), age: 0, tone }) }
  stage = stageIn(scene, () => ({ w: 188, h: innerWidth < 760 ? 158 : 186 }), signal, ({ w, h }) => { room = toCanvas(gymRoom(w, h, looks)) }, ({ paper, w, h }, dt, clock) => {
    if (!room) return
    paper.drawImage(room, 0, 0)
    const at = view()
    if (w > 330) { paper.drawImage(stand, 8, Math.round(h * 0.8) - 44);  }
    if (station === 'bar') {
      const [left, right] = [Math.round(at.x - at.scale * 0.36), Math.round(at.x + at.scale * 0.36)]
      for (const x of [left, right]) { paper.fillStyle = css(RAMPS.grey[1]); paper.fillRect(x - 4, 10, 8, h - 10); paper.fillStyle = css(RAMPS.grey[3]); paper.fillRect(x - 3, 10, 5, h - 10); paper.fillStyle = css(RAMPS.grey[0]); for (let y = 24; y < h; y += 9) paper.fillRect(x - 1, y, 2, 3) }
      paper.fillStyle = css(RAMPS.grey[1]); paper.fillRect(left - 4, 8, right - left + 8, 9); paper.fillStyle = css(RAMPS.grey[4]); paper.fillRect(left - 3, 9, right - left + 6, 2)
      paper.drawImage(toCanvas(lamps(lit)), at.x - 33, 2)
    } else {
      swing.speed += (-swing.at * 46 - swing.speed * 2.6) * dt; swing.at += swing.speed * dt
      const { x, y } = sackAt()
      paper.fillStyle = css(RAMPS.grey[2]); paper.fillRect(x - 16, 0, 32, 5)
      for (let row = -y; row < 6; row += 3) { paper.fillStyle = css(row % 2 ? RAMPS.silver[4] : RAMPS.silver[2]); paper.fillRect(Math.round(x + swing.at * (row + y) * 0.6) - 1, y + row, 2, 2) }
      for (let row = 0; row < sack.height; row += 1) paper.drawImage(sack, 0, row, 40, 1, Math.round(x - 20 + swing.at * (row + y) * 0.6), y + row, 40, 1)
    }
    lifter.step(dt); lifter.draw(paper, w, h, at)
    // What stands in front hides where he ends.
    const edge = Math.round(at.y + at.scale * 0.235)
    paper.fillStyle = css(RAMPS.wood[1]); paper.fillRect(0, edge, w, h - edge); paper.fillStyle = css(RAMPS.wood[4]); paper.fillRect(0, edge + 1, w, 3); paper.fillStyle = css(RAMPS.wood[3]); paper.fillRect(0, edge + 4, w, 7); paper.fillStyle = css(RAMPS.wood[0]); paper.fillRect(0, edge, w, 1); paper.fillRect(0, edge + 11, w, 1)
    for (let x = 9; x < w; x += 34) { paper.fillStyle = css(RAMPS.gold[3]); paper.fillRect(x, edge + 6, 2, 2) }
    for (const speck of [...dust]) { speck.age += dt; speck.x += speck.dx * dt; speck.y += speck.dy * dt; speck.dy += 90 * dt; if (speck.age > 0.7) dust.splice(dust.indexOf(speck), 1); else { paper.fillStyle = speck.tone; paper.fillRect(Math.round(speck.x), Math.round(speck.y), 2, 2) } }
    if (flash > 0) { flash -= dt; paper.fillStyle = `rgb(255 250 225 / ${Math.max(0, flash) * 90}%)`; paper.fillRect(0, 0, w, h) }
    void clock
  })
  const inPage = (x: number, y: number) => { const box = stage.canvas.getBoundingClientRect(); return { x: box.left + x * stage.unit, y: box.top + y * stage.unit } }

  /** Everybody says their line once, before anything is lifted. Pressing the microphone goes on at once. */
  async function warmUp(lines: readonly Said[]): Promise<void> {
    lifter.plates = []; lifter.height = 0; lit = 0
    const enough = new AbortController(); signal.addEventListener('abort', () => enough.abort(), { once: true }); recorder.box.addEventListener('click', () => enough.abort(), { signal: enough.signal })
    for (const line of lines) {
      if (enough.signal.aborted) break
      const shown = showLine(line, () => false, { meaning: true }); slot.replaceChildren(shown.box); shown.speak(true); lifter.height = 0.12
      await say(line, enough.signal, shown.now).catch(() => {}); shown.speak(false); shown.now(1); lifter.height = 0
      await sleep(260, enough.signal).catch(() => {})
    }
    if (signal.aborted) throw new DOMException('left', 'AbortError')
    enough.abort()
  }
  /** One line. Trying comes first, and hearing it after that: what one has looked for in one's own head stays longer than an echo. */
  async function lift(line: Said, set: number, nth: number): Promise<number> {
    const words = wordsOf(line.text), shown = showLine(line, n => set === 2 || (set === 1 && (n + nth) % 2 === 1), { meaning: true })
    const hear = async () => { shown.speak(true); await say(line, signal, shown.now).finally(() => shown.speak(false)); shown.now(1) }
    shown.hear.disabled = false; shown.hear.addEventListener('click', () => { void hear().catch(() => {}) }); slot.replaceChildren(shown.box)
    lifter.plates = words.map(() => 'iron'); lifter.height = 0; lifter.glad = 0.35; lit = 0
    const { seconds } = await recorder.take(longOf(line), signal)
    shown.hear.disabled = true; recorder.hearing(true); await hearing(signal); recorder.hearing(false)
    const got = judge(line, seconds, set === 0 ? (nth === 2 ? 1 : 0) : 0.2 + set * 0.12, recorder.real)
    let high = 0
    for (let n = 0; n < words.length; n += 1) {
      shown.words[n].removeAttribute('data-hidden'); shown.words[n].setAttribute(got[n] ? 'data-hit' : 'data-miss', '')
      if (got[n]) { lifter.plates[n] = n; high += 1; lifter.height = (high / words.length) * 0.97; sounds.clank(n); const [hand] = lifter.hands(); if (hand) puff(hand.x, hand.y, 2, css(RAMPS.white[5])) } else { sounds.thud(); lifter.height = Math.max(0, lifter.height - 0.05) }
      await sleep(Math.max(100, 190 - words.length * 9), signal)
    }
    const share = high / words.length, lights = share === 1 ? 3 : share >= 0.75 ? 2 : share > 0.3 ? 1 : 0
    for (let n = 0; n < lights; n += 1) { lit = n + 1; sounds.bell(); await sleep(120, signal) }
    if (lights === 3) { lifter.glad = 1; flash = 0.35; sounds.up(); lifter.hands().forEach(({ x, y }) => puff(x, y, 14, css(RAMPS.gold[4]), 80)) }
    pay(lights ? 2 : 0, inPage(view().x, 14)); await sleep(320, signal)
    await hear()
    lifter.height = 0; await sleep(240, signal)
    return lights
  }
  async function bar(): Promise<void> {
    let from = 0
    for (;;) {
      const lines = pack.lines.slice(from, from + 4), won = lines.map(() => 0)
      status.textContent = 'Warm-up'; await warmUp(lines)
      for (let set = 0; set < 3; set += 1) for (const [nth, line] of lines.entries()) { status.textContent = `Set ${set + 1} of 3`; won[nth] += await lift(line, set, nth) }
      const all = won.reduce((sum, n) => sum + n, 0), most = lines.length * 9, medal = all >= most * 0.92 ? 'Gold' : all >= most * 0.75 ? 'Silver' : 'Bronze'
      status.textContent = ''
      const next = el('button', { type: 'button', class: 'world-button primary' }, 'Four new lines'), out = el('button', { type: 'button', class: 'world-button', onclick: leave }, 'Leave')
      const board = el('div', { class: 'end' }, el('div', { class: 'frame' }, el('h2', {}, `${medal}, ${all} of ${most} lamps`), el('ul', {}, ...lines.map((line, n) => el('li', {}, el('span', {}, line.text), el('span', {}, won[n] >= 8 ? 'rested in 4 days' : won[n] >= 6 ? 'rested in 2 days' : 'rested tomorrow')))), el('div', { class: 'row-of middle' }, next, out)))
      over.append(board); pay(medal === 'Gold' ? 10 : medal === 'Silver' ? 6 : 3, inPage(view().x, 60)); sounds.up()
      await pressed(next, 'click', signal); board.remove(); from = (from + 4) % (pack.lines.length - 3)
    }
  }
  async function sparring(): Promise<void> {
    let best = 0
    for (;;) {
      const chip = el('b', { class: 'chip' }, '45'), hits = el('b', { class: 'chip' }, '0'); over.replaceChildren(el('div', { class: 'count' }, chip, hits))
      const order = mixed(pack.short); let left = 45, hit = 0, nth = 0, runs = false, last = performance.now(), more = true
      const clock = window.setInterval(() => { const now = performance.now(); if (runs) left -= (now - last) / 1000; last = now; chip.textContent = String(Math.max(0, Math.ceil(left))); if (left <= 0) more = false }, 60)
      signal.addEventListener('abort', () => clearInterval(clock), { once: true })
      status.textContent = ''
      while (more) {
        const line = order[nth % order.length]; nth += 1
        const shown = showLine(line, () => false, { meaning: true }); slot.replaceChildren(shown.box)
        runs = true; const round = new AbortController(); signal.addEventListener('abort', () => round.abort(), { once: true })
        const end = window.setInterval(() => { if (!more) round.abort() }, 60)
        const take = await recorder.take(Math.min(1.1, longOf(line) * 0.8), round.signal).catch(() => null); clearInterval(end)
        if (signal.aborted) throw new DOMException('left', 'AbortError')
        if (!take) break
        lifter.punch(); await sleep(130, signal); swing.speed += 5.2; sounds.punch(); const at = sackAt(); puff(at.x - 14, at.y + 42, 8, css(ACCENTS.white), 60)
        // The next line is there at once. What became of this one comes when it has been heard.
        void hearing(signal).then(() => { if (Math.random() < 0.9) { hit += 1; hits.textContent = String(hit); lifter.glad = Math.min(1, 0.4 + hit * 0.04); sounds.pop(hit % 8); if (hit % 2 === 0) pay(1, inPage(at.x, at.y + 30)) } else { sounds.no(); swing.speed -= 6 } }, () => {})
      }
      clearInterval(clock); await sleep(1100, signal); best = Math.max(best, hit); status.textContent = ''
      const next = el('button', { type: 'button', class: 'world-button primary' }, 'Again')
      const board = el('div', { class: 'end' }, el('div', { class: 'frame' }, el('h2', {}, `${hit} lines in 45 seconds`), el('p', {}, `Your best: ${best}`), el('div', { class: 'row-of middle' }, next, el('button', { type: 'button', class: 'world-button', onclick: leave }, 'Leave'))))
      over.append(board); sounds.up(); await pressed(next, 'click', signal)
    }
  }
  (station === 'bar' ? bar() : sparring()).catch(error => { if ((error as Error).name !== 'AbortError') throw error })
}
