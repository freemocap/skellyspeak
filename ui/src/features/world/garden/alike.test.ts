import { expect, it } from 'vitest'
import { soundsLike } from './alike'

it('tells which words one could take for another, in any script that writes sounds', () => {
  for (const [one, other] of [['mesa', 'pesa'], ['la cama', 'la rama'], ['Haus', 'Maus'], ['كلب', 'قلب'], ['まど', 'まと'], ['café', 'cafe']]) expect(soundsLike(one, other), `${one} ${other}`).toBe(true)
  for (const [one, other] of [['mesa', 'ventana'], ['la cama', 'el martillo'], ['بحر', 'مفتوح'], ['ねこ', 'いぬ'], ['猫', '狗'], ['', 'mesa']]) expect(soundsLike(one, other), `${one} ${other}`).toBe(false)
})
