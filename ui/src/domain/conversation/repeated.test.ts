import { describe, expect, it } from 'vitest'
import { repeated } from './repeated'

describe('a line that was said after', () => {
  it('is known again, whatever became of its marks, its capitals and its punctuation', () => {
    const lines = ['Nei, det er veldig vindfullt.', 'Jeg er bare på besøk.']
    expect(repeated('nei det er veldig vindfullt', lines)).toBe(lines[0])
    expect(repeated('Jeg er bare pa besok!', lines)).toBe(lines[1])
    expect(repeated('أَيْوَة، شْوَيّ', ['ايوة شوي', 'لا'])).toBe('ايوة شوي')
  })

  it('is known again when a part of it was heard as something else, in any writing', () => {
    expect(repeated('Nei det er veldig vinfult', ['Nei, det er veldig vindfullt.'])).not.toBeNull()
    expect(repeated('بدي فنجان قهوه ساده', ['بدي فنجان قهوة سادة.'])).not.toBeNull()
    expect(repeated('我想喝咖啡', ['我要喝咖啡。'])).not.toBeNull()
  })

  it('is the nearest of them', () => {
    expect(repeated('Prefiero el té', ['Prefiero el pan.', 'Prefiero el té.'])).toBe('Prefiero el té.')
  })

  it('is none of them when it is in the words of whoever said it', () => {
    const lines = ['Sí, me gustaría un pan.', 'No, gracias, solo el chocolate.']
    for (const own of ['Sí', 'No', 'Quiero ver las ballenas en el mar.', 'Me gusta la plaza', '']) expect(repeated(own, lines), own).toBeNull()
    expect(repeated('Sí, me gustaría un pan', [])).toBeNull()
  })

  it('has room for what only the learner knows', () => {
    const open = ['Me llamo …', 'Soy de …, muy lejos.']
    expect(repeated('Me llamo Ana', open)).toBe('Me llamo …')
    expect(repeated('Soy de Boston, muy lejos', open)).toBe('Soy de …, muy lejos.')
    // Without anything in that place it is not the line yet, and without its beginning it is another one.
    expect(repeated('Me llamo', open)).toBeNull()
    expect(repeated('Ana', open)).toBeNull()
  })
})
