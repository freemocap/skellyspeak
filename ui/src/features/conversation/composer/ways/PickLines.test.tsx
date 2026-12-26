// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ANSWER_LINES } from '../../../../../tests/fixtures/answer-lines'
import { PickLines, type Script } from './PickLines'

const LATIN: Script = { lang: 'es', dir: 'ltr', latin: false }
function lines(language = 'spanish', script = LATIN, meanings = false, disabled = false) {
  const onPick = vi.fn(), onMiss = vi.fn()
  render(<PickLines lines={ANSWER_LINES[language].pick.lines} script={script} meanings={meanings} disabled={disabled} onPick={onPick} onMiss={onMiss} />)
  return { onPick, onMiss }
}
const line = (text: RegExp) => screen.getByRole('button', { name: text })

it('sends a line that answers', () => {
  const { onPick, onMiss } = lines()
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['Es café de aquí, local.', 'Un café americano, por favor.', 'El café cierra a las ocho.', 'Prefiero un chocolate bien caliente.'])
  fireEvent.click(line(/^Un café/))
  expect(onPick).toHaveBeenCalledExactlyOnceWith('Un café americano, por favor.', 0)
  expect(onMiss).not.toHaveBeenCalled()
})

it('does not send one that answers something else, but says what', () => {
  const { onPick, onMiss } = lines()
  fireEvent.click(line(/^Es café/))
  expect(onPick).not.toHaveBeenCalled()
  expect(onMiss).toHaveBeenCalledOnce()
  expect(line(/^Es café/)).toBeDisabled()
  expect(line(/^Es café/)).toHaveTextContent('It is coffee from around here.')
  expect(screen.getByRole('status')).toHaveTextContent('It answers: Where does the coffee come from?')
  // The others stay as they were, and it is counted that there was one before.
  expect(line(/^El café/)).toHaveTextContent(/^El café cierra a las ocho\.$/)
  fireEvent.click(line(/^El café/))
  fireEvent.click(line(/^Prefiero/))
  expect(onPick).toHaveBeenCalledExactlyOnceWith('Prefiero un chocolate bien caliente.', 2)
})

it('says what every line means where that is wanted, and shows Latin letters where they help', () => {
  lines('arabic', { lang: 'ar', dir: 'rtl', latin: true }, true)
  const button = line(/^بدي/)
  expect(button).toHaveTextContent('biddī finjān qahwah sādah law samaḥt')
  expect(button).toHaveTextContent('I want a cup of plain coffee, please.')
  expect(button.querySelector('.answer-text')).toHaveAttribute('dir', 'rtl')
})

it('says that something in a line is for the learner to write', () => {
  const onPick = vi.fn()
  render(<PickLines lines={[{ text: 'Me llamo …', romanized: null, meaning: 'My name is …', answers: true, instead: null }]} script={LATIN} meanings={false} disabled={false} onPick={onPick} onMiss={vi.fn()} />)
  expect(line(/^Me llamo/)).toHaveTextContent('You write the rest')
  fireEvent.click(line(/^Me llamo/))
  expect(onPick).toHaveBeenCalledExactlyOnceWith('Me llamo …', 0)
})

it('waits while something is on its way', () => {
  const { onPick } = lines('spanish', LATIN, false, true)
  fireEvent.click(line(/^Un café/))
  expect(onPick).not.toHaveBeenCalled()
})
