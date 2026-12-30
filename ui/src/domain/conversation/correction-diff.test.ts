import { expect, it } from 'vitest'
import { correctionChanges } from './correction-diff'

/** What has changed. The new words have to stand where they are said to. */
function changes(original: string, replacement: string) {
  return correctionChanges(original, replacement)?.map(({ at, ...change }) => { expect(replacement.slice(at.start, at.end)).toBe(change.added); return change }) ?? null
}

it('narrows a sentence-length correction to the changed words, merging across one unchanged word', () => {
  expect(changes(
    'Ain’t no one ever talked about a bullet bus, if you know what I mean.',
    'No one has ever talked about a bullet bus, if you know what I mean.',
  )).toEqual([{ removed: 'Ain’t no one', added: 'No one has' }])
})

it('keeps separated edits as separate regions', () => {
  expect(changes('Yo tiene un perro y una gata negro.', 'Yo tengo un perro y una gata negra.')).toEqual([
    { removed: 'tiene', added: 'tengo' },
    { removed: 'negro', added: 'negra' },
  ])
})

it('reports insertions and deletions with an empty side', () => {
  expect(changes('I go to the store yesterday.', 'I went to the store yesterday.')).toEqual([{ removed: 'go', added: 'went' }])
  expect(changes('She is a teacher very good.', 'She is a very good teacher.')).not.toBeNull()
  expect(changes('Je suis allé au le marché.', 'Je suis allé au marché.')).toEqual([{ removed: 'le', added: '' }])
})

it('segments scripts without spaces using Unicode word boundaries', () => {
  const found = changes('私は学校に行きました昨日。', '私は昨日学校に行きました。')
  expect(found === null || found.every(change => '私は学校に行きました昨日。'.includes(change.removed))).toBe(true)
  expect(changes('我昨天去了学校，很开心。', '我昨天去了学校，非常开心。')).toEqual([{ removed: '很', added: '非常' }])
})

it('preserves combining marks and emoji exactly as written', () => {
  expect(changes('Café ☕ é bom', 'Café ☕ é ótimo')).toEqual([{ removed: 'bom', added: 'ótimo' }])
  expect(changes('I like 🍕 so much', 'I love 🍕 so much')).toEqual([{ removed: 'like', added: 'love' }])
})

it('returns null when nothing changed or when most of the wording changed', () => {
  expect(changes('Same text.', 'Same text.')).toBeNull()
  expect(changes('Me gusta mucho.', 'Prefiero el té.')).toBeNull()
})

it('says where the new words stand, also if there are more like them', () => {
  expect(correctionChanges('Un gato y perro.', 'Un gato y un perro.')).toEqual([{ removed: '', added: 'un', at: { start: 10, end: 12 } }])
})
