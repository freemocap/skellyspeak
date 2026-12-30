// Whose bag is it? Somebody saw who left it on the bench, and answers what they are asked. Twelve faces, and each answer turns some of
// them over. The questions are put together from words, or said.
import { itemIcon } from '../../../../../ui/src/features/world/art/icons'
import { portrait } from '../../../../../ui/src/features/world/art/portraits'
import { PEOPLE } from './lines'
import { el, faceOf, hearing, mixed, pay, picture, pressed, say, sleep, sounds, type Said } from './kit'

interface Face { name: string; look: Record<string, unknown>; key?: HTMLButtonElement; out?: boolean }
const NAMES = ['Ana', 'Luis', 'Marta', 'Pablo', 'Inés', 'Hugo', 'Elena', 'Diego', 'Sofía', 'Mateo', 'Carla', 'Tomás']
/** What can be asked: the words for it, whether it is so, and how somebody says that it is or is not. */
const ASK: readonly { verb: string; word: string; is: (look: Record<string, unknown>) => boolean }[] = [
  { verb: '¿Lleva', word: 'gafas', is: look => Boolean(look.glasses) }, { verb: '¿Lleva', word: 'sombrero', is: look => look.headwear === 'straw' }, { verb: '¿Lleva', word: 'gorra', is: look => look.headwear === 'cap' },
  { verb: '¿Tiene', word: 'barba', is: look => Boolean(look.beard) }, { verb: '¿Tiene', word: 'el pelo largo', is: look => look.cut === 'long' || look.cut === 'braids' }, { verb: '¿Tiene', word: 'el pelo negro', is: look => look.hair === 'black' }, { verb: '¿Tiene', word: 'el pelo gris', is: look => look.hair === 'grey' },
  { verb: '¿Va de', word: 'rojo', is: look => look.top === 'red' }, { verb: '¿Va de', word: 'azul', is: look => look.top === 'cobalt' }, { verb: '¿Va de', word: 'verde', is: look => look.top === 'leaf' },
]
const MEANS: Record<string, string> = { '¿Lleva': 'Do they wear', '¿Tiene': 'Do they have', '¿Va de': 'Are they in', gafas: 'glasses', sombrero: 'a hat', gorra: 'a cap', barba: 'a beard', 'el pelo largo': 'long hair', 'el pelo negro': 'black hair', 'el pelo gris': 'gray hair', rojo: 'red', azul: 'blue', verde: 'green' }

export function who(scene: HTMLElement, panel: HTMLElement, status: HTMLElement, signal: AbortSignal, leave: () => void): void {
  const pick = <T>(list: readonly T[], n: number) => list[n % list.length], turn = Math.floor(Math.random() * 60)
  const faces: Face[] = NAMES.map((name, n) => {
    const man = n % 2 === 1
    return { name, look: { skin: pick(['tan', 'brown', 'deep', 'fair', 'porcelain'], n * 3 + turn), hair: pick(['black', 'wood', 'grey'], n + Math.floor(turn / 3)), cut: man ? pick(['short', 'curly', 'short'], n) : pick(['long', 'braids', 'bun', 'bob'], (n >> 1) + turn), headwear: pick(['none', 'straw', 'none', 'cap', 'none'], n * 2 + turn), top: pick(['red', 'cobalt', 'leaf'], (n >> 1) + turn), bottom: 'cream', skirt: false, apron: null, beard: man && n % 4 === 1, glasses: (n * 7 + turn) % 3 === 0 } }
  })
  const it = faces[Math.floor(Math.random() * faces.length)]; let asked = 0, verb = '¿Lleva', word: string | null = null, busy = false
  // As large as they can be while all twelve are there.
  const wide = scene.clientWidth || innerWidth - 40, columns = wide < 560 ? 4 : 6, most = Math.max(0.9, Math.min(2.2, ((wide - 40) / columns - 22) / 64, ((innerHeight - 380) / (12 / columns) - 34) / 64)), size = Math.max(1, Math.floor(most * devicePixelRatio)) / devicePixelRatio
  const wall = el('div', { class: 'pictures', style: `grid-template-columns: repeat(${columns}, auto)` }, ...faces.map(face => {
    face.key = el('button', { type: 'button', 'aria-label': `Is it ${face.name}?` }, picture(portrait(face.look as never, { mouth: 'closed', blink: false }, face.name.length * 7), size), el('span', {}, face.name))
    face.key.addEventListener('click', () => { void guess(face) }); return face.key
  }))
  scene.replaceChildren(wall)
  const { face, speak } = faceOf(PEOPLE.rosario, 4, innerWidth < 760 ? 0.9 : 1.1), words = el('p', { lang: 'es' }, 'Alguien ha olvidado esta bolsa. ¿De quién es?'), bag = picture(itemIcon('woven-basket', 'craft'), 2)
  const line = el('div', { class: 'row-of middle' }), verbs = el('div', { class: 'builder' }), things = el('div', { class: 'builder' }), ask = el('button', { type: 'button', class: 'world-button primary' }, 'Ask')
  panel.replaceChildren(el('div', { class: 'asked' }, face, words), line, verbs, things)
  const tile = (text: string, on: boolean, act: () => void) => { const key = el('button', { type: 'button', class: 'tile', lang: 'es', 'aria-pressed': String(on), title: MEANS[text] }, text); key.addEventListener('click', act); return key }
  function lay(): void {
    verbs.replaceChildren(...[...new Set(ASK.map(one => one.verb))].map(text => tile(text, text === verb, () => { verb = text; word = null; sounds.flip(); lay() })))
    things.replaceChildren(...ASK.filter(one => one.verb === verb).map(one => tile(one.word, one.word === word, () => { word = one.word; sounds.flip(); lay() })))
    line.replaceChildren(bag, el('span', { class: 'line-said', lang: 'es' }, el('span', {}, verb), el('span', {}, `${word ?? '…'}?`)), ask); ask.toggleAttribute('disabled', !word || busy)
  }
  const says = async (text: string) => { words.textContent = text; speak(true); await say({ text, meaning: '' } as Said, signal).finally(() => speak(false)) }
  ask.addEventListener('click', () => { void (async () => {
    const one = ASK.find(({ verb: v, word: w }) => v === verb && w === word); if (!one || busy) return
    busy = true; lay(); asked += 1; status.textContent = `${asked} asked`; await hearing(signal)
    const yes = one.is(it.look), does = verb.slice(1).toLowerCase(); await says(yes ? `Sí, ${does} ${one.word}.` : `No, no ${does} ${one.word}.`)
    for (const other of faces) if (!other.out && one.is(other.look) !== yes) { other.out = true; other.key!.setAttribute('data-down', ''); sounds.flip(); await sleep(90, signal) }
    word = null; busy = false; lay()
  })().catch(() => {}) }, { signal })
  async function guess(face1: Face): Promise<void> {
    if (busy || face1.out) return
    busy = true; await says(`¿Es de ${face1.name}?`)
    if (face1 !== it) { face1.out = true; face1.key!.setAttribute('data-down', ''); asked += 1; status.textContent = `${asked} asked`; sounds.no(); await says(`No, no es de ${face1.name}.`); busy = false; lay(); return }
    face1.key!.setAttribute('data-it', ''); sounds.up(); const box = face1.key!.getBoundingClientRect(); pay(Math.max(4, 16 - asked * 2), { x: box.left + 40, y: box.top }); await says(`¡Sí! Es de ${face1.name}.`); await sleep(500, signal)
    const more = el('button', { type: 'button', class: 'world-button primary' }, 'Another one'); status.textContent = ''
    scene.append(el('div', { class: 'end' }, el('div', { class: 'frame' }, el('h2', {}, `Found with ${asked} questions`), el('div', { class: 'row-of middle' }, more, el('button', { type: 'button', class: 'world-button', onclick: leave }, 'Leave'))))); await pressed(more, 'click', signal); document.dispatchEvent(new Event('again'))
  }
  lay(); void says('Alguien ha olvidado esta bolsa. ¿De quién es?').catch(() => {}); void mixed
}
