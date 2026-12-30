// What is said and shown in the sketch. A page of one's own takes the lines out of a played save instead (window.OWN).
import type { Said } from './kit'

const look = (skin: string, hair: string, cut: string, top: string, bottom: string, more: object = {}) => ({ skin, hair, cut, top, bottom, headwear: 'none', skirt: false, apron: null, beard: false, glasses: false, ...more })
export const PEOPLE = {
  rosario: look('tan', 'black', 'bun', 'red', 'indigo', { apron: 'cream' }), paco: look('brown', 'black', 'short', 'cobalt', 'cream', { headwear: 'straw', beard: true }),
  xochitl: look('tan', 'black', 'braids', 'violet', 'gold'), concha: look('deep', 'grey', 'curly', 'orange', 'teal', { glasses: true }), triana: look('fair', 'wood', 'long', 'leaf', 'cream', { headwear: 'cap' }),
} as const
const from = (who: string, town: string, person: keyof typeof PEOPLE, text: string, meaning: string) => ({ who, town, look: PEOPLE[person], text, meaning }) as unknown as Said
interface Pack { lines: Said[]; short: Said[]; words: Said[] }
const MADE_UP: Pack = {
  lines: [
    from('Rosario', 'Campeche', 'rosario', 'Mi tienda ya está abierta.', 'My shop is open now.'), from('Paco', 'Havana', 'paco', 'Son animales muy grandes.', 'They are very big animals.'),
    from('Xóchitl', 'Tenosique', 'xochitl', 'Quiero visitar a mi hija.', 'I want to visit my daughter.'), from('Concha', 'San Pedro Sula', 'concha', '¿Tienes un poco de tiempo?', 'Do you have a little time?'),
    from('Triana', 'San Ignacio', 'triana', 'Hay una luz en el mar.', 'There is a light at sea.'), from('Rosario', 'Campeche', 'rosario', '¿Te gusta la comida picante?', 'Do you like spicy food?'),
    from('Paco', 'Havana', 'paco', 'Los pescadores traen la cena.', 'The fishermen bring dinner.'), from('Concha', 'San Pedro Sula', 'concha', 'Quiero tomar algo caliente.', 'I want to drink something hot.'),
  ],
  short: [
    from('Rosario', 'Campeche', 'rosario', '¡Buenas tardes!', 'Good afternoon!'), from('Paco', 'Havana', 'paco', 'Tienes razón.', "You're right."), from('Concha', 'San Pedro Sula', 'concha', '¡Qué bien!', 'How nice!'), from('Triana', 'San Ignacio', 'triana', 'Es verdad.', "That's true."),
    from('Xóchitl', 'Tenosique', 'xochitl', '¡Hasta pronto!', 'See you soon!'), from('Rosario', 'Campeche', 'rosario', 'Nos vemos luego.', 'See you later.'), from('Paco', 'Havana', 'paco', '¡Muchas gracias!', 'Thank you very much!'), from('Concha', 'San Pedro Sula', 'concha', 'Buenas noches.', 'Good night.'),
  ],
  words: [['las ballenas', 'the whales'], ['mi hija', 'my daughter'], ['la cena', 'dinner'], ['un perro', 'a dog'], ['una luz', 'a light'], ['la fruta', 'the fruit'], ['el autobús', 'the bus'], ['las montañas', 'the mountains'], ['mi tienda', 'my shop'], ['la canela', 'cinnamon']].map(([text, meaning]) => ({ text, meaning })),
}
export const own = (window as unknown as { OWN?: Pack }).OWN ?? null
export const pack: Pack = own ?? MADE_UP
export const looks = [...new Map(pack.lines.map(line => [line.who, line.look])).values()].filter(Boolean)
export const wordsOf = (text: string) => text.split(' ')
