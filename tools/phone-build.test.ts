import { test } from 'node:test'
import assert from 'node:assert/strict'
import { phoneBuild } from './phone-build.ts'

test('the core of a phone build is optimized, with or without --debug', () => {
  for (const args of [['android', 'build', '--debug', '--apk'], ['android', 'build'], ['ios', 'build']]) {
    assert.equal(phoneBuild(args, { PATH: 'x' }).CARGO_PROFILE_DEV_OPT_LEVEL, '2')
    assert.equal(phoneBuild(args, { PATH: 'x' }).PATH, 'x')
  }
})
test('what is set in the environment goes first', () => {
  assert.equal(phoneBuild(['android', 'build'], { CARGO_PROFILE_DEV_OPT_LEVEL: '0' }).CARGO_PROFILE_DEV_OPT_LEVEL, '0')
})
test('every other command keeps the environment as it is', () => {
  const env = { PATH: 'x' }
  for (const args of [['dev'], ['build'], ['android', 'init'], ['android', 'dev'], []]) assert.equal(phoneBuild(args, env), env)
})
