// What all four games share: elements, a stage of whole pixels, sounds, voices, the recorder, the purse.
import { blank, toCanvas } from '../../../../../ui/src/features/world/art/canvas'
import { coin } from '../../../../../ui/src/features/world/art/icons'
import { portrait } from '../../../../../ui/src/features/world/art/portraits'
import type { Sprite } from '../../../../../ui/src/features/world/art/pixels'

type Child = Node | string | null | false | undefined
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (name.startsWith('on')) made.addEventListener(name.slice(2), value as EventListener)
    else if (name === 'class') made.className = String(value)
    else made.setAttribute(name, value === true ? '' : String(value))
  }
  made.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false))
  return made
}
/** A drawing at whole pixels of the screen, about `size` times as large as it is. */
export function picture(art: Sprite, size = 2, className = ''): HTMLCanvasElement {
  const from = toCanvas(art), shown = el('canvas', { class: `pixel-art ${className}`, width: art.width, height: art.height, 'aria-hidden': true })
  shown.getContext('2d')!.drawImage(from, 0, 0)
  const whole = Math.max(1, Math.round(size * devicePixelRatio)) / devicePixelRatio
  shown.style.width = `${art.width * whole}px`; shown.style.height = `${art.height * whole}px`
  return shown
}
export const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((done, gone) => {
  if (signal.aborted) return gone(new DOMException('left', 'AbortError'))
  const timer = setTimeout(done, ms)
  signal.addEventListener('abort', () => { clearTimeout(timer); gone(new DOMException('left', 'AbortError')) }, { once: true })
})
export const pressed = (target: EventTarget, name: string, signal: AbortSignal) => new Promise<Event>((done, gone) => {
  target.addEventListener(name, done, { once: true, signal })
  signal.addEventListener('abort', () => gone(new DOMException('left', 'AbortError')), { once: true })
})
export const still = matchMedia('(prefers-reduced-motion: reduce)').matches
export const soft = (t: number) => { const s = Math.max(0, Math.min(1, t)); return s * s * (3 - 2 * s) }
export const chance = (from: number, to: number) => from + Math.random() * (to - from)
export function mixed<T>(list: readonly T[]): T[] { const all = [...list]; for (let n = all.length - 1; n > 0; n -= 1) { const m = Math.floor(Math.random() * (n + 1)); [all[n], all[m]] = [all[m], all[n]] } return all }

// --- A stage of whole pixels ---

export interface Stage { canvas: HTMLCanvasElement; paper: CanvasRenderingContext2D; w: number; h: number; /** CSS pixels for each of its own. */ unit: number }
/** Fills `host` with pixels as large as they can be while `least` of them fit. `made` is told of every new size. */
export function stageIn(host: HTMLElement, least: () => { w: number; h: number }, signal: AbortSignal, made: (stage: Stage) => void, draw: (stage: Stage, dt: number, clock: number) => void): Stage {
  const canvas = el('canvas', { class: 'pixel-art stage', 'aria-hidden': true })
  host.prepend(canvas)
  const stage: Stage = { canvas, paper: canvas.getContext('2d')!, w: 0, h: 0, unit: 1 }
  const fit = () => {
    const ratio = devicePixelRatio || 1, [wide, high] = [host.clientWidth * ratio, host.clientHeight * ratio], want = least()
    if (wide < 2 || high < 2) return
    const scale = Math.max(1, Math.floor(Math.min(wide / want.w, high / want.h)))
    const [w, h] = [Math.ceil(wide / scale), Math.ceil(high / scale)]
    if (w === stage.w && h === stage.h && stage.unit === scale / ratio) return
    Object.assign(stage, { w, h, unit: scale / ratio }); canvas.width = w; canvas.height = h
    canvas.style.width = `${w * stage.unit}px`; canvas.style.height = `${h * stage.unit}px`
    stage.paper.imageSmoothingEnabled = false
    made(stage)
  }
  fit()
  const watch = new ResizeObserver(fit); watch.observe(host)
  let last = performance.now(), clock = 0, frame = 0
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt
    if (stage.w) draw(stage, dt, clock)
    frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
  signal.addEventListener('abort', () => { cancelAnimationFrame(frame); watch.disconnect(); canvas.remove() }, { once: true })
  return stage
}
export function sheet(w: number, h: number) { const { art } = blank(w, h), image = new ImageData(w, h); return { canvas: art, image, data: new Uint32Array(image.data.buffer) } }

// --- Sounds: all worked out, short, and none that goes on ---

let audio: AudioContext | null = null, master: GainNode | null = null
export let loud = true
export const setLoud = (on: boolean) => { loud = on; if (master) master.gain.value = on ? 0.32 : 0 }
export function wake(): AudioContext { if (!audio) { audio = new AudioContext(); master = audio.createGain(); master.gain.value = loud ? 0.32 : 0; master.connect(audio.destination) } void audio.resume(); return audio }
function tone(pitch: number, long: number, volume: number, { type = 'sine' as OscillatorType, to = pitch, after = 0 } = {}): void {
  if (!audio || !master) return
  const at = audio.currentTime + after, source = audio.createOscillator(), gain = audio.createGain()
  source.type = type; source.frequency.setValueAtTime(pitch, at); source.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + long)
  gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(volume, at + 0.004); gain.gain.exponentialRampToValueAtTime(0.0001, at + long)
  source.connect(gain).connect(master); source.start(at); source.stop(at + long + 0.02)
}
export const sounds = {
  clank: (step: number) => { const base = 330 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][step % 10] / 12); for (const [over, loudness, long] of [[1, 0.34, 0.5], [2.76, 0.16, 0.34], [5.4, 0.08, 0.2], [8.93, 0.04, 0.1]]) tone(base * over, long, loudness) },
  thud: () => { tone(120, 0.16, 0.5, { to: 60 }) },
  up: () => { [523, 659, 784, 1047].forEach((pitch, n) => tone(pitch, 0.36, 0.2, { type: 'triangle', after: n * 0.07 })) },
  coin: (n = 0) => { tone(988, 0.08, 0.16, { type: 'square', after: n * 0.09 }); tone(1319, 0.26, 0.14, { type: 'square', after: n * 0.09 + 0.07 }) },
  punch: () => { tone(170, 0.14, 0.7, { to: 52, type: 'triangle' }); tone(420, 0.05, 0.2, { to: 160 }) },
  pop: (n = 0) => { tone(420 + n * 40, 0.12, 0.3, { to: 1100 + n * 60 }); tone(1568, 0.2, 0.1, { after: 0.06 }) },
  drip: () => tone(900, 0.13, 0.2, { to: 420 }),
  no: () => { tone(233, 0.16, 0.22, { type: 'triangle' }); tone(196, 0.24, 0.22, { type: 'triangle', after: 0.13 }) },
  flip: () => tone(300, 0.07, 0.16, { to: 210, type: 'triangle' }),
  bell: () => { for (const [over, volume] of [[1, 0.24], [2.4, 0.12], [4.5, 0.05]]) tone(1175 * over, 0.7, volume) },
}

// --- Voices ---

export interface Said { text: string; meaning: string; who?: string; town?: string; look?: never; seconds?: number; sound?: string }
export const longOf = (line: Said) => line.seconds ?? 0.5 + line.text.length * 0.062
/** Says it, and tells how far it has got. Without a voice of its own the browser's is taken if it has one, or else only time goes by. */
export function say(line: Said, signal: AbortSignal, on: (share: number) => void = () => {}): Promise<void> {
  return new Promise((done, gone) => {
    const finish = () => { cancelAnimationFrame(frame); on(1); done() }
    const began = performance.now(), long = longOf(line) * 1000
    let frame = 0, player: HTMLAudioElement | null = null
    const tick = () => { const share = player ? player.currentTime / (player.duration || long / 1000) : (performance.now() - began) / long; on(Math.min(1, share)); if (!player && share >= 1 && !spoken) finish(); else frame = requestAnimationFrame(tick) }
    let spoken = false
    signal.addEventListener('abort', () => { cancelAnimationFrame(frame); player?.pause(); window.speechSynthesis?.cancel(); gone(new DOMException('left', 'AbortError')) }, { once: true })
    if (line.sound && loud) {
      player = new Audio(`data:audio/mpeg;base64,${line.sound}`)
      player.onended = finish; player.onerror = finish
      player.play().catch(() => { player = null })
    } else if (loud) {
      const voice = window.speechSynthesis?.getVoices().find(({ lang }) => lang.startsWith('es'))
      if (voice) { spoken = true; const words = new SpeechSynthesisUtterance(line.text); words.voice = voice; words.lang = voice.lang; words.onend = () => { spoken = false; finish() }; words.onerror = words.onend; speechSynthesis.speak(words) }
    }
    frame = requestAnimationFrame(tick)
  })
}
/** Somebody's face, whose mouth moves while they speak. */
export function faceOf(look: unknown, seed: number, size: number): { face: HTMLCanvasElement; speak: (on: boolean) => void } {
  const [closed, open] = (['closed', 'open'] as const).map(mouth => toCanvas(portrait(look as never, { mouth, blink: false }, seed)))
  const face = picture({ width: 64, height: 64, data: new Uint32Array(64 * 64) }, size, 'who'), paper = face.getContext('2d')!
  const show = (from: HTMLCanvasElement) => { paper.clearRect(0, 0, 64, 64); paper.drawImage(from, 0, 0) }
  show(closed)
  let timer = 0
  return { face, speak: on => { clearInterval(timer); show(closed); if (on) { let n = 0; timer = window.setInterval(() => { n += 1; show(n % 2 ? open : closed) }, 130) } } }
}

// --- The purse ---

let coins = 363
const purses = new Set<HTMLElement>()
export function purse(): HTMLElement { const count = el('b', {}, String(coins)), chip = el('span', { class: 'chip purse', title: 'Coins' }, picture(coin(0), 1.5), count); purses.add(count); return chip }
/** Coins fly from where they were earned to the purse. */
export function pay(amount: number, from: { x: number; y: number }): void {
  if (amount <= 0) return
  const goal = [...purses].find(count => count.isConnected)
  coins += amount
  const show = () => purses.forEach(count => { count.textContent = String(coins) })
  if (!goal || still) { show(); return }
  const to = goal.getBoundingClientRect()
  for (let n = 0; n < Math.min(8, amount); n += 1) {
    const flying = picture(coin(n), 1.5, 'flying'), late = n * 70
    flying.style.left = `${from.x}px`; flying.style.top = `${from.y}px`
    document.body.append(flying)
    const [dx, dy] = [to.left - from.x - 20, to.top - from.y], aside = chance(-40, 40)
    const flight = flying.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${aside}px, ${-50 - Math.random() * 30}px)`, offset: 0.35 }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: 620, delay: late, easing: 'cubic-bezier(.4,.1,.5,1)', fill: 'backwards' })
    flight.onfinish = () => { flying.remove(); if (n === 0) { show(); sounds.coin() } }
  }
}

// --- The recorder ---

export interface Take { seconds: number }
export interface Recorder { box: HTMLElement; /** Resolves when somebody has said something of about this length. */ take: (seconds: number, signal: AbortSignal) => Promise<Take>; /** Whether there is a voice right now. */ voice: () => boolean; hearing: (on: boolean) => void; readonly real: boolean }
export const microphone = { real: false }
/** The picture of what is said, waveform over spectrogram, beside the microphone, as in a talk. With a real microphone it hears that
 * somebody speaks and for how long, never what; without one a press on it speaks for them. */
export function createRecorder(signal: AbortSignal): Recorder {
  const face = el('canvas', { class: 'voice-picture', 'aria-hidden': true }), pad = el('button', { class: 'pad', type: 'button', 'aria-label': 'Record' })
  pad.innerHTML = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/></svg><i></i>'
  const box = el('div', { class: 'recorder' }, face, pad)
  const paper = face.getContext('2d')!
  let analyser: AnalyserNode | null = null, stream: MediaStream | null = null
  let speaking = false, waits = false, acted = 0
  const BANDS = 26
  async function open(): Promise<void> {
    if (analyser || !microphone.real) return
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      analyser = wake().createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.35
      wake().createMediaStreamSource(stream).connect(analyser)
    } catch { microphone.real = false; document.dispatchEvent(new Event('microphone')) }
  }
  signal.addEventListener('abort', () => stream?.getTracks().forEach(track => track.stop()), { once: true })
  const wave = new Float32Array(1024), bins = new Uint8Array(512), column = new Float32Array(BANDS)
  /** How loud it is now, from 0 to 1, with what it sounds like in `column`. */
  function level(clock: number): number {
    if (analyser) {
      analyser.getFloatTimeDomainData(wave); analyser.getByteFrequencyData(bins)
      let sum = 0; for (const v of wave) sum += v * v
      for (let n = 0; n < BANDS; n += 1) column[n] = bins[Math.floor(2 + (n / BANDS) ** 1.7 * 170)] / 255
      return Math.min(1, Math.sqrt(sum / wave.length) * 9)
    }
    if (!speaking) { column.fill(0); return 0.02 }
    const syllable = Math.max(0, Math.sin(clock * 15 + Math.sin(clock * 3.1) * 2)) ** 0.6, pitch = 3 + Math.sin(clock * 2.3) * 1.2
    for (let n = 0; n < BANDS; n += 1) column[n] = syllable * Math.max(0, 1 - n / 30) * (0.35 + 0.65 * Math.max(0, Math.cos((n / pitch) * Math.PI * 2)) ** 2) * (0.75 + Math.random() * 0.4)
    return 0.25 + syllable * 0.6
  }
  let last = performance.now(), clock = 0, frame = 0, quiet = 0, voiced = 0, ask: { done: (take: Take) => void; seconds: number } | null = null
  const settle = () => { if (!ask) return; const { done } = ask; ask = null; waits = false; speaking = false; pad.removeAttribute('data-live'); acted = 0; const seconds = voiced; voiced = 0; quiet = 0; done({ seconds }) }
  const step = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt
    const ratio = devicePixelRatio || 1, [w, h] = [Math.round(face.clientWidth * ratio), Math.round(face.clientHeight * ratio)]
    if (w > 0 && (face.width !== w || face.height !== h)) { face.width = w; face.height = h; paper.fillStyle = '#fffaf0'; paper.fillRect(0, 0, w, h * 0.32); paper.fillStyle = '#161a35'; paper.fillRect(0, h * 0.32, w, h) }
    const now1 = level(clock)
    if (microphone.real && analyser && ask) {
      // A voice is what is clearly louder than the room; a pause of seven tenths of a second ends it.
      const on = now1 > 0.14
      if (on) { voiced += dt + (voiced ? quiet : 0); quiet = 0; speaking = true } else if (voiced) quiet += dt
      if (!on && quiet > 0.18) speaking = false
      if (voiced > 0.25 && quiet > 0.7) settle()
    } else if (acted && ask) { voiced += dt; if (now > acted) settle() }
    if (w > 0) {
      const by = Math.max(1, Math.round(110 * ratio * dt)), top = Math.round(h * 0.32)
      if (waits || speaking) {
        paper.drawImage(face, by, 0, w - by, h, 0, 0, w - by, h)
        paper.fillStyle = '#fffaf0'; paper.fillRect(w - by, 0, by, top); paper.fillStyle = '#161a35'; paper.fillRect(w - by, top, by, h - top)
        const half = Math.max(1, Math.round(now1 * top * 0.46)); paper.fillStyle = '#8f3f10'; paper.fillRect(w - by, Math.round(top / 2) - half, by, half * 2)
        const high = (h - top) / BANDS
        for (let n = 0; n < BANDS; n += 1) { const v = column[n]; if (v < 0.12) continue; paper.fillStyle = v > 0.72 ? '#ffd9a0' : v > 0.5 ? '#e58ac0' : v > 0.3 ? '#9a63c9' : '#4b3a86'; paper.fillRect(w - by, Math.round(h - (n + 1) * high), by, Math.ceil(high)) }
      }
    }
    frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
  signal.addEventListener('abort', () => cancelAnimationFrame(frame), { once: true })
  const act = () => { if (!ask || microphone.real || acted) return; wake(); speaking = true; pad.setAttribute('data-live', ''); acted = performance.now() + ask.seconds * 1000 }
  pad.addEventListener('click', () => { wake(); if (microphone.real) void open(); act() }, { signal })
  document.addEventListener('keydown', event => { if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement && event.target !== pad)) { event.preventDefault(); act() } }, { signal })
  return {
    box, voice: () => speaking, get real() { return microphone.real },
    hearing: on => { box.toggleAttribute('data-hearing', on) },
    take: (seconds, own) => new Promise((done, gone) => {
      own.addEventListener('abort', () => { ask = null; waits = false; gone(new DOMException('left', 'AbortError')) }, { once: true })
      void open(); voiced = 0; quiet = 0; waits = true; ask = { done, seconds }
      if (microphone.real) pad.setAttribute('data-live', '')
    }),
  }
}
/** About as long as the app has needed to hear somebody, over 250 messages of a played save. */
export const hearing = (signal: AbortSignal) => sleep(chance(480, 1100), signal)
