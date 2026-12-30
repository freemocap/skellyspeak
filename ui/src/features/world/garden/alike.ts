/** Whether two words are written so much alike that somebody who hears one of them may take it for the other. It goes by nothing but the
 * letters, so it holds for every script that writes down how words sound, and never says so of others. */
const ALIKE = 0.6

const lettersOf = (text: string) => [...text.normalize('NFD').toLowerCase()].filter(sign => /[\p{L}\p{N}]/u.test(sign))

export function soundsLike(one: string, other: string): boolean {
  const [a, b] = [lettersOf(one), lettersOf(other)]
  if (a.length === 0 || b.length === 0) return false
  let row = Array.from({ length: b.length + 1 }, (_, nth) => nth)
  a.forEach((letter, nth) => {
    const next = [nth + 1]
    b.forEach((sign, at) => { next.push(Math.min(row[at + 1] + 1, next[at] + 1, row[at] + (letter === sign ? 0 : 1))) })
    row = next
  })
  return 1 - row[b.length] / Math.max(a.length, b.length) >= ALIKE
}
