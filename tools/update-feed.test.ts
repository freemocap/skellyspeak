import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { updateFeed } from './update-feed.ts'

const NAMES = ['SkellySpeak_1.2.3_arm64.deb', 'SkellySpeak_1.2.3_amd64.AppImage', 'SkellySpeak_1.2.3_amd64.deb', 'SkellySpeak-1.2.3-1.x86_64.rpm', 'SkellySpeak_aarch64.app.tar.gz', 'SkellySpeak_x64.app.tar.gz', 'SkellySpeak_1.2.3_x64_en-US.msi', 'SkellySpeak_1.2.3_x64-setup.exe']
const all = () => new Map(NAMES.map(name => [`${name}.sig`, `signed ${name}`]))
const feed = (signatures: Map<string, string>, tag = 'v1.2.3') => updateFeed(signatures, tag, 'owner/app', 'What is new.\n', new Date('2026-12-28T12:00:00Z'))

test('tells every system where its new version is, with the signature of that very file', () => {
  const { platforms, ...about } = feed(all())
  assert.deepEqual(about, { version: '1.2.3', notes: 'What is new.', pub_date: '2026-12-28T12:00:00.000Z' })
  assert.deepEqual(new Set(Object.keys(platforms).map(system => system.split('-').slice(0, 2).join('-'))), new Set(['linux-aarch64', 'linux-x86_64', 'darwin-aarch64', 'darwin-x86_64', 'windows-x86_64']))
  assert.deepEqual(new Set(Object.values(platforms).map(({ url }) => url.split('/').at(-1))), new Set(NAMES))
  for (const { signature, url } of Object.values(platforms)) {
    assert.equal(signature, `signed ${url.split('/').at(-1)}`)
    assert.ok(url.startsWith('https://github.com/owner/app/releases/download/v1.2.3/'))
  }
})

test('refuses a release in which a system would be left without updates', () => {
  for (const name of NAMES) {
    const signatures = all()
    signatures.delete(`${name}.sig`)
    assert.throws(() => feed(signatures), new RegExp(`lacks signatures: ${name}`))
  }
  assert.throws(() => feed(new Map([...all(), ['SkellySpeak_aarch64.app.tar.gz.sig', '\n']])), /lacks signatures/)
  assert.throws(() => feed(new Map([...all(), ['SkellySpeak_1.2.3_arm64.rpm.sig', 'signed']])), /No system updates itself with/)
  assert.throws(() => feed(all(), 'nightly'), /Unexpected release tag/)
})

test('only the last job of a release writes the file', () => {
  const release = readFileSync('.github/workflows/release.yml', 'utf8'), [builds, last] = release.split('\n  publish-release:\n')
  assert.match(builds, /includeUpdaterJson: false/)
  assert.doesNotMatch(builds, /latest\.json --|upload .*latest\.json/)
  assert.ok(last.indexOf('gh release upload "$TAG" latest.json') > last.indexOf('node tools/update-feed.ts'))
  assert.ok(last.indexOf('--draft=false') > last.indexOf('gh release upload "$TAG" latest.json'))
})
