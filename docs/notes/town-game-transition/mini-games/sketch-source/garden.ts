// The garden. Every word that was looked up in a talk is a plant. Babel beetles come down to eat them; whoever says or finds the word
// throws a drop of dew, what nobody understood falls off, and a butterfly is left.
import { toCanvas } from '../../../../../ui/src/features/world/art/canvas'
import { dewdrop } from '../../../../../ui/src/features/world/art/icons'
import { channels, RAMPS } from '../../../../../ui/src/features/world/art/palette'
import { skelly } from '../../../../../ui/src/features/world/art/people'
import { beetle, butterfly, hedge, meadow, plantAt, scrapOf, shadowOf } from './art'
import { pack } from './lines'
import { chance, createRecorder, el, hearing, longOf, mixed, pay, pressed, say, sleep, sounds, stageIn, still, type Said, type Stage } from './kit'

interface Bug { word: Said; kind: number; lane: number; y: number; speed: number; state: 'comes' | 'eats' | 'free'; since: number; x: number; tag: HTMLElement; heard: boolean }
interface Drop { x: number; y: number; bug: Bug; t: number; from: { x: number; y: number } }
interface Scrap { art: HTMLCanvasElement; x: number; y: number; dx: number; dy: number; age: number }

export function garden(scene: HTMLElement, panel: HTMLElement, status: HTMLElement, way: 'say' | 'match', calm: boolean, signal: AbortSignal, leave: () => void): void {
  const over = el('div', { class: 'over' }), slot = el('div', { class: 'slot' }); scene.append(over); panel.replaceChildren(slot)
  const lanes = () => innerWidth < 760 ? 4 : 6
  const words = mixed(pack.words).slice(0, 12), bugs: Bug[] = [], drops: Drop[] = [], scraps: Scrap[] = []
  const plants = Array.from({ length: 6 }, (_, n) => ({ stage: [1, 2, 0, 3, 1, 2][n], kind: n, eaten: 0, grew: 0 }))
  let ground: HTMLCanvasElement | null = null, beds: { x: number; y: number }[] = [], dusk = calm ? 0 : 1, held = false, stage: Stage
  const him = { x: 90, y: 0, to: 90, walks: 0, throws: 0 }, shade = toCanvas(shadowOf(20)), hedges = Array.from({ length: 9 }, (_, n) => hedge(n + 1))
  stage = stageIn(scene, () => ({ w: innerWidth < 760 ? 186 : 290, h: innerWidth < 760 ? 214 : 138 }), signal, ({ w, h }) => {
    const n = lanes(); beds = Array.from({ length: n }, (_, at) => ({ x: Math.round((at + 0.5) * w / n), y: h - 38 })); ground = toCanvas(meadow(w, h, beds)); him.y = h - 6
  }, ({ paper, w }, dt, clock) => {
    if (!ground) return
    paper.drawImage(ground, 0, 0)
    held = recorder?.voice() === true || waiting
    beds.forEach(({ x, y }, n) => {
      const plant = plants[n]; plant.grew = Math.max(0, plant.grew - dt)
      const art = plantAt(plant.stage, plant.kind), lean = plant.eaten > 0 ? Math.round(Math.sin(clock * 22) * 1.2) : 0, up = plant.grew > 0 ? Math.round(Math.sin(plant.grew * 9) * 3) : 0
      paper.drawImage(toCanvas(art.art), x - art.x + lean, y - art.y - up)
    })
    hedges.forEach(({ art, anchor }, n) => { for (let x = n * 38 - 10; x < w + 40; x += 38 * hedges.length) paper.drawImage(toCanvas(art), Math.round(x - anchor.x), 34 - anchor.y + (n % 2) * 7) })
    if (dusk > 0) { paper.globalCompositeOperation = 'multiply'; paper.fillStyle = `rgb(${Math.round(255 - dusk * 108)} ${Math.round(255 - dusk * 96)} ${Math.round(255 - dusk * 34)})`; paper.fillRect(0, 0, w, stage.h); paper.globalCompositeOperation = 'source-over' }
    for (const bug of [...bugs]) {
      bug.since += dt
      const bed = beds[bug.lane]; if (!bed) continue
      if (bug.state === 'comes') { if (!held && !calm) bug.y += bug.speed * dt; if (calm && bug.y < bed.y - 44) bug.y += 60 * dt; if (bug.y >= bed.y - 30 && !calm) { bug.state = 'eats'; plants[bug.lane].eaten = 1 } }
      if (bug.state === 'eats') plants[bug.lane].eaten = 1
      if (bug.state === 'free') {
        bug.y -= (22 + bug.since * 16) * dt; bug.x += Math.sin(bug.since * 5 + bug.kind) * 40 * dt + dt * 9
        paper.drawImage(toCanvas(butterfly(bug.kind, Math.floor(bug.since * 11) % 2 === 0)), Math.round(bug.x) - 13, Math.round(bug.y) - 10)
        if (bug.y < -20) bugs.splice(bugs.indexOf(bug), 1)
        continue
      }
      const x = bed.x + (held || bug.state === 'eats' ? 0 : Math.round(Math.sin(bug.y / 7 + bug.kind) * 3)); bug.x = x
      paper.drawImage(shade, x - 10, Math.round(bug.y) + 9)
      paper.drawImage(toCanvas(beetle(bug.kind, held ? 0 : Math.floor((bug.y + bug.since * (bug.state === 'eats' ? 26 : 0)) / 3) % 2)), x - 15, Math.round(bug.y) - 17)
    }
    // He runs to where he is needed.
    const near = him.to - him.x; if (Math.abs(near) > 1) { him.x += Math.sign(near) * Math.min(Math.abs(near), 150 * dt); him.walks += dt * 9 } else him.walks = 0
    him.throws = Math.max(0, him.throws - dt)
    const figure = toCanvas(skelly(him.throws > 0 ? 'up' : Math.abs(near) > 1 ? 'side' : 'up', him.walks ? Math.floor(him.walks) % 4 : 0))
    paper.save(); if (near < -1 && him.throws <= 0) { paper.translate(Math.round(him.x) + 10, him.y - 30); paper.scale(-1, 1); paper.drawImage(figure, 0, 0) } else paper.drawImage(figure, Math.round(him.x) - 10, him.y - 30 - (him.throws > 0 ? 2 : 0)); paper.restore()
    for (const drop of [...drops]) {
      drop.t += dt * 2.6; const t = Math.min(1, drop.t), x = drop.from.x + (drop.bug.x - drop.from.x) * t, y = drop.from.y + (drop.bug.y - drop.from.y) * t - Math.sin(t * Math.PI) * 26
      paper.drawImage(toCanvas(dewdrop(Math.floor(clock * 9) % 6)), Math.round(x) - 4, Math.round(y) - 4)
      if (t >= 1) { drops.splice(drops.indexOf(drop), 1); free(drop.bug) }
    }
    for (const scrap of [...scraps]) { scrap.age += dt; scrap.x += scrap.dx * dt; scrap.y += scrap.dy * dt; scrap.dy += 130 * dt; if (scrap.age > 0.9) scraps.splice(scraps.indexOf(scrap), 1); else { paper.globalAlpha = Math.min(1, (0.9 - scrap.age) * 3); paper.drawImage(scrap.art, Math.round(scrap.x), Math.round(scrap.y)); paper.globalAlpha = 1 } }
    for (const bug of bugs) { const { tag } = bug; tag.style.left = `${bug.x * stage.unit}px`; tag.style.top = `${(bug.y + 13) * stage.unit}px` }
  })
  const recorder = way === 'say' ? createRecorder(signal) : null
  let waiting = false, done = 0
  const inPage = (x: number, y: number) => { const box = stage.canvas.getBoundingClientRect(); return { x: box.left + x * stage.unit, y: box.top + y * stage.unit } }
  function free(bug: Bug): void {
    plants[bug.lane].eaten = 0; bug.state = 'free'; bug.since = 0; bug.tag.setAttribute('data-gone', ''); done += 1; sounds.pop(done)
    if (!still) for (let n = 0; n < 5; n += 1) scraps.push({ art: toCanvas(scrapOf(bug.kind, n)), x: bug.x - 4, y: bug.y - 6, dx: chance(-60, 60), dy: chance(-90, -20), age: 0 })
    pay(way === 'say' ? 2 : 1, inPage(bug.x, bug.y))
  }
  /** Whoever is found has a drop thrown at them. */
  function reach(bug: Bug): void { him.to = beds[bug.lane].x; him.throws = 0.5; sounds.drip(); drops.push({ x: him.x, y: him.y - 24, bug, t: -Math.min(0.5, Math.abs(him.to - him.x) / 300), from: { x: beds[bug.lane].x, y: him.y - 26 } }) }
  const nearest = () => bugs.filter(bug => bug.state !== 'free' && !drops.some(drop => drop.bug === bug)).sort((one, other) => other.y - one.y)[0]
  function send(word: Said, kind: number, lane: number): void {
    const tag = el('span', { class: way === 'say' ? 'tag plain' : 'tag', lang: way === 'say' ? 'en' : 'es' }, way === 'say' ? word.meaning : word.text); over.append(tag)
    bugs.push({ word, kind, lane, x: beds[lane].x, y: 18, speed: (beds[lane].y - 52) / chance(17, 26), state: 'comes', since: 0, tag, heard: false })
    if (way === 'match') void say(word, signal).catch(() => {})
  }
  const choices = () => {
    const there = bugs.filter(bug => bug.state !== 'free' && !drops.some(drop => drop.bug === bug)), others = mixed(words.filter(word => !there.some(bug => bug.word === word)))
    const list = mixed([...there.map(bug => bug.word), ...others].slice(0, 4))
    slot.replaceChildren(el('div', { class: 'meanings' }, ...list.map(word => { const key = el('button', { type: 'button', class: 'world-button' }, word.meaning); key.addEventListener('click', () => {
      const bug = bugs.find(one => one.word === word && one.state !== 'free' && !drops.some(drop => drop.bug === one))
      if (!bug) { key.setAttribute('data-no', ''); setTimeout(() => key.removeAttribute('data-no'), 320); sounds.no(); return }
      reach(bug); setTimeout(choices, 260)
    }); return key })))
  }
  async function play(): Promise<void> {
    status.textContent = calm ? 'No clock' : way === 'say' ? 'They stop while you speak' : ''
    await sleep(400, signal)
    if (recorder) panel.replaceChildren(slot, recorder.box)
    const many = calm ? lanes() : 10; let sent = 0
    const next = () => { if (sent >= many) return; const taken = new Set(bugs.filter(bug => bug.state !== 'free').map(bug => bug.lane)), open = mixed(beds.map((_, n) => n).filter(n => !taken.has(n))); if (!open.length) return; send(words[sent % words.length], sent, open[0]); sent += 1; if (way === 'match') choices() }
    next(); next(); if (calm) while (sent < many) next()
    const pace = window.setInterval(() => { if (!held && bugs.filter(bug => bug.state !== 'free').length < (lanes() > 4 ? 4 : 3)) next() }, 2600); signal.addEventListener('abort', () => clearInterval(pace), { once: true })
    while (done < many) {
      if (recorder) {
        const bug = nearest(); if (!bug) { await sleep(120, signal); continue }
        const hint = el('button', { type: 'button', class: 'world-button' }, 'Hear it'); hint.addEventListener('click', () => { hint.textContent = bug.word.text; void say(bug.word, signal).catch(() => {}) })
        slot.replaceChildren(el('div', { class: 'row-of middle' }, el('p', {}, 'Say ', el('b', {}, bug.word.meaning)), hint))
        bugs.forEach(one => { one.tag.style.background = one === bug ? 'var(--gold)' : ''; one.tag.style.color = one === bug ? 'var(--gold-ink)' : '' }); him.to = beds[bug.lane].x
        await recorder.take(Math.max(0.7, longOf(bug.word)), signal)
        waiting = true; recorder.hearing(true); await hearing(signal); recorder.hearing(false); waiting = false
        slot.replaceChildren(el('div', { class: 'row-of middle' }, el('p', { class: 'line-said', lang: 'es' }, el('span', { 'data-hit': true }, bug.word.text)))); reach(bug); await sleep(650, signal)
      } else await sleep(120, signal)
    }
    clearInterval(pace); slot.replaceChildren(); recorder?.box.remove()
    for (let n = 0; n < 24; n += 1) { dusk = Math.max(0, dusk - 1 / 24); await sleep(35, signal) }
    for (let n = 0; n < beds.length; n += 1) { if (plants[n].stage < 4) { plants[n].stage += 1; plants[n].grew = 0.35; sounds.clank(n); await sleep(170, signal) } }
    const ripe = plants.slice(0, beds.length).filter(plant => plant.stage === 4).length, more = el('button', { type: 'button', class: 'world-button primary' }, 'Again')
    await sleep(500, signal); status.textContent = ''; pay(ripe * 5, inPage(beds[Math.min(3, beds.length - 1)].x, beds[0].y - 30))
    const board = el('div', { class: 'end' }, el('div', { class: 'frame' }, el('h2', {}, `${beds.length} words grew, ${ripe} in flower`), el('p', {}, 'The next beetles come tomorrow.'), el('div', { class: 'row-of middle' }, more, el('button', { type: 'button', class: 'world-button', onclick: leave }, 'Leave'))))
    over.append(board); sounds.up(); await pressed(more, 'click', signal); document.dispatchEvent(new Event('again'))
  }
  play().catch(error => { if ((error as Error).name !== 'AbortError') throw error })
  void channels; void RAMPS
}
