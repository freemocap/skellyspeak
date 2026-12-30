import { parse } from 'yaml'
import cafeSource from '../../../content/world/cafe.yaml?raw'
import type { CafeGoodView, CafeGuestView, CafeItem, CafeResultView, CafeSaidView, CafeServedView, CafeShiftView, CafeView, ReadingInput, SayCafeOrderInput, ServeCafeGuestInput, StartCafeShiftInput } from '../../src/generated/contracts'
import { humOf } from './gym'
import { worldCatalog, type WorldStandIn } from './world'

/** The café for tests and previews, in memory: the real words, and orders that are the same every time. */

interface Spoken { goods: Record<string, [string, string, string]>; two?: string; three?: string; orders?: string[]; more?: string[]; instead?: string[]; remarks?: string[]; varieties?: Record<string, Partial<Spoken>> }
const BOOK = parse(cafeSource) as { goods: { id: string; label: string }[]; languages: Record<string, Spoken> }

export interface CafeStandIn {
  answer: (command: string, args: unknown) => unknown
  /** Every tray that somebody was brought, and every order that was said back. */
  readonly served: readonly ServeCafeGuestInput[]
  readonly said: readonly SayCafeOrderInput[]
  /** What the guest wants who has waited longest, for whoever plays a shift by itself. */
  wanted: () => readonly CafeItem[] | null
}

/** `step` is how long the orders are at first, `hears` what is heard of an order that is said back, and without `voices` nobody
 * can be heard. */
export function createCafeStandIn(world: WorldStandIn, { step = 1, hears = back => back, voices = true, shifts = 0 }: { step?: number; hears?: (back: string) => string; voices?: boolean; shifts?: number } = {}): CafeStandIn {
  const policy = worldCatalog.behavioralShaping.cafe
  const served: ServeCafeGuestInput[] = [], said: SayCafeOrderInput[] = [], asked = new Map<string, ReadingInput>()
  let [now, done, all, best, reading, begun]: [number, number, number, number | null, number, number] = [step, shifts, 0, null, 0, 0]
  let shift: { view: CafeShiftView; villageId: string; rush: boolean; at: number; misses: Map<number, number>; coins: Map<number, number>; tips: Set<number>; result: CafeResultView | null } | null = null
  const villageOf = (id: string) => world.snapshot.villages.find(village => village.id === id)!
  const spoken = (villageId: string): Spoken => { const { languageId, varietyId } = villageOf(villageId), whole = BOOK.languages[languageId] ?? BOOK.languages.spanish, own = whole.varieties?.[varietyId]; return { ...whole, ...own, goods: { ...whole.goods, ...own?.goods } } }
  const menu = (villageId: string, at: number): CafeGoodView[] => BOOK.goods.slice(0, policy.steps[at - 1].menu).map(({ id, label }) => ({ id, label, name: spoken(villageId).goods[id][0] }))
  const view = (villageId: string): CafeView => ({ languageId: villageOf(villageId).languageId, step: now, steps: policy.steps.length, menu: menu(villageId, now), shifts: done, served: all, rushOpen: done >= policy.rush.opens_after_shifts, bestRush: best })
  const orderOf = (villageId: string, at: number, nth: number): Pick<CafeGuestView, 'text' | 'back' | 'wants'> => {
    const { menu: many, things, of_each: each } = policy.steps[at - 1], speech = spoken(villageId), goods = BOOK.goods.slice(0, many)
    const wants: CafeItem[] = Array.from({ length: 1 + nth % things }, (_, part) => ({ good: goods[(nth * 2 + part) % many].id, count: 1 + (nth + part) % each }))
    const parts = wants.map(({ good, count }) => speech.goods[good][count - 1]), line = [null, '{0}', speech.two!, speech.three!][wants.length]!
    const back = parts.reduce((text, part, at) => text.replace(`{${at}}`, part), line), way = speech.orders![nth % speech.orders!.length], [before] = way.split('{order}')
    const begins = before.trim() === '' || /[.!?…。！？।۔]\s*[¿¡]?$/u.test(before)
    return { text: way.replace('{order}', begins ? back.charAt(0).toLocaleUpperCase() + back.slice(1) : back), back, wants }
  }
  const start = ({ villageId, rush, step: chosen }: StartCafeShiftInput): CafeShiftView => {
    const village = villageOf(villageId), own = chosen ?? now, at = rush ? Math.max(1, own - 1) : own, id = `shift-${++begun}`
    const people = world.snapshot.villages.filter(({ languageId }) => languageId === village.languageId).flatMap(({ npcs, name }) => npcs.filter(npc => !npc.guest).map(npc => ({ npc, town: name })))
    const guests = Array.from({ length: rush ? policy.rush.guests : policy.guests_per_shift }, (_, nth): CafeGuestView => {
      const { npc, town } = people[(nth * 3 + 1) % people.length]
      return { nth, who: { npcId: npc.id, name: npc.displayName, romanizedName: npc.romanizedName, look: npc.look, town, voice: 'coral' }, itemId: rush ? null : `${id}-${nth}`, ...orderOf(villageId, at, nth) }
    })
    shift = { view: { id, sessionId: 'session', varietyId: village.varietyId, seconds: rush ? policy.rush.seconds : null, atOnce: rush ? policy.rush.at_once : 1, menu: menu(villageId, own), guests }, villageId, rush, at: own, misses: new Map(), coins: new Map(), tips: new Set(), result: null }
    return shift.view
  }
  const serve = (input: ServeCafeGuestInput): CafeServedView => {
    served.push(input)
    const { view: { guests }, misses, coins, rush } = shift!, plain = (items: readonly CafeItem[]) => JSON.stringify(items.map(({ good, count }) => `${good} ${count}`).sort())
    const right = plain(guests[input.nth].wants) === plain(input.tray)
    if (!right) { misses.set(input.nth, (misses.get(input.nth) ?? 0) + 1); return { right, coins: 0 } }
    const pays = rush ? policy.rush.coins_per_guest : misses.has(input.nth) ? policy.coins_later : policy.coins_at_once
    coins.set(input.nth, pays)
    return { right, coins: pays }
  }
  const say = (input: SayCafeOrderInput): CafeSaidView => {
    said.push(input)
    const { back } = shift!.view.guests[input.nth], transcript = hears(back), understood = transcript === back, first = understood && !shift!.tips.has(input.nth)
    if (understood) shift!.tips.add(input.nth)
    return { understood, transcript, coins: first ? policy.coins_for_a_tip : 0 }
  }
  const finish = (): CafeResultView => {
    if (shift!.result) return shift!.result
    const { view: { guests }, villageId, rush, at, misses, coins, tips } = shift!, atOnce = [...coins.keys()].filter(nth => !misses.has(nth)).length, whole = coins.size === guests.length
    const record = rush && best !== null && coins.size > best, bonus = rush ? record ? policy.rush.coins_for_a_record : 0 : whole && atOnce === guests.length ? policy.coins_for_all_at_once : 0
    const paid = [...coins.values()].reduce((sum, coin) => sum + coin, 0) + tips.size * policy.coins_for_a_tip + bonus
    if (rush) best = Math.max(best ?? 0, coins.size) || null
    else if (coins.size > 0) { done += 1; if (whole && atOnce >= policy.up_from) now = Math.min(policy.steps.length, at + 1) }
    all += coins.size
    if (paid > 0) world.earn(villageId, paid, 'cafeShift')
    const before = menu(villageId, at).map(({ id }) => id)
    shift!.result = { snapshot: world.snapshot, cafe: view(villageId), rush, served: coins.size, atOnce, tips: tips.size, coins: paid, bonus, record, newly: menu(villageId, now).filter(({ id }) => !before.includes(id)) }
    return shift!.result
  }
  return {
    get served() { return served },
    get said() { return said },
    wanted: () => shift?.view.guests.find(({ nth }) => !shift!.coins.has(nth))?.wants ?? null,
    answer(command, args) {
      const { villageId, input } = (args ?? {}) as { villageId: string; input: never }
      switch (command) {
        case 'get_cafe': return view(villageId)
        case 'start_cafe_shift': return start(input)
        case 'serve_cafe_guest': return serve(input)
        case 'say_cafe_order': return say(input)
        case 'finish_cafe_shift': return finish()
        // Only what is read aloud: guests, and what things on the menu are called. Everything else is asked of whoever stands in for that.
        case 'begin_reading': { const wish = input as ReadingInput; if (wish.aid !== 'speech') return undefined; const id = `cafe-voice-${++reading}`; asked.set(id, wish); return id }
        case 'run_reading': {
          const wish = asked.get((args as { id: string }).id)
          if (!wish) return undefined
          if (!voices) throw { code: 'offline', message: 'No voice today.' }
          const audio = humOf(wish.text)
          return { gloss: null, audioBase64: audio.audioBase64, audioAlignment: audio.alignment, translation: null, explanations: null, receipt: null }
        }
        default: return undefined
      }
    },
  }
}
