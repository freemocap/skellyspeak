import assert from 'node:assert/strict'
import { test } from 'node:test'
import { thickHeads, rowClasses, takenApart } from './check-rows.ts'

const heads = (text: string) => thickHeads('View.tsx', text).map(({ name, line }) => `${name}:${line}`)

test('a header or a head by its class has to be a thin row', () => {
  assert.deepEqual(heads('const a = <header className="one-row"><h2>Title</h2></header>'), [])
  assert.deepEqual(heads('const a = <header><h2>Title</h2></header>'), ['header:1'])
  assert.deepEqual(heads('const a = <div className="card-head">x</div>'), ['card-head:1'])
  assert.deepEqual(heads('const a = <div\n className="card-toolbar tall">x</div>'), ['card-toolbar:1'])
  assert.deepEqual(heads('const a = <div className="card-head one-row">x</div>'), [])
})

test('a class is read out of whatever the attribute is made of', () => {
  assert.deepEqual(heads('const a = <header className={`page-head ${open ? "one-row" : ""}`} />'), [])
  assert.deepEqual(heads('const a = <header className={open ? "wide" : "small"} />'), ['wide:1'])
})

test('the name itself is no head: a heading may carry the word', () => {
  assert.deepEqual(heads('const a = <h2 className="world-heading">Bag</h2>'), [])
  assert.deepEqual(heads('const a = <span className="card-heading">Bag</span>'), [])
})

test('the classes of the rows come from the code', () => {
  assert.deepEqual([...rowClasses('View.tsx', 'const a = <><nav className="bag one-row"/><p className="note"/></>')], ['bag'])
})

test('a style that takes a row apart is found, wherever it is written', () => {
  const rows = new Set(['bag'])
  const faults = (css: string) => takenApart('bag.css', css, rows).map(fault => fault.problem)
  assert.deepEqual(faults('.bag { gap: 4px; padding: 0 }'), [])
  assert.deepEqual(faults('.bag { flex-wrap: wrap }'), ['.bag: flex-wrap: wrap'])
  assert.deepEqual(faults('.panel > .bag { display: grid }'), ['.panel > .bag: display: grid'])
  assert.deepEqual(faults('@media (max-width: 600px) { .bag { flex-flow: column nowrap } }'), ['.bag: flex-flow: column nowrap'])
  assert.deepEqual(faults('.bag { white-space: normal }'), ['.bag: white-space: normal'])
  assert.deepEqual(faults('.bag { display: none }'), [])
  // What stands in the row is its own matter.
  assert.deepEqual(faults('.bag > ul { display: grid } .bagpipe { flex-wrap: wrap }'), [])
})
