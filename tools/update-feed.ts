#!/usr/bin/env node
// node tools/update-feed.ts <folder of signatures> <tag> <owner/repository> <file with the notes>
//
// Prints latest.json, the file in which a running app looks for a newer version, from the signatures of a release
// whose builds are all done. Every build used to add its own part to that file. Two of them that end in the same
// second lose a part or fail, which kept 5.4.1 from being published.

import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export interface Feed { version: string; notes: string; pub_date: string; platforms: Record<string, { signature: string; url: string }> }

/** What an installed app updates itself with, by the names that Tauri's updater asks for. */
const files = (version: string): Record<string, string> => ({
  'linux-aarch64': `SkellySpeak_${version}_arm64.deb`,
  'linux-aarch64-deb': `SkellySpeak_${version}_arm64.deb`,
  'linux-x86_64': `SkellySpeak_${version}_amd64.AppImage`,
  'linux-x86_64-appimage': `SkellySpeak_${version}_amd64.AppImage`,
  'linux-x86_64-deb': `SkellySpeak_${version}_amd64.deb`,
  'linux-x86_64-rpm': `SkellySpeak-${version}-1.x86_64.rpm`,
  'darwin-aarch64': 'SkellySpeak_aarch64.app.tar.gz',
  'darwin-aarch64-app': 'SkellySpeak_aarch64.app.tar.gz',
  'darwin-x86_64': 'SkellySpeak_x64.app.tar.gz',
  'darwin-x86_64-app': 'SkellySpeak_x64.app.tar.gz',
  'windows-x86_64': `SkellySpeak_${version}_x64_en-US.msi`,
  'windows-x86_64-msi': `SkellySpeak_${version}_x64_en-US.msi`,
  'windows-x86_64-nsis': `SkellySpeak_${version}_x64-setup.exe`,
})

/** Every system has to be in it: one that is missing would never hear of a new version, and nobody would notice. */
export function updateFeed(signatures: ReadonlyMap<string, string>, tag: string, repository: string, notes: string, now: Date): Feed {
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error(`Unexpected release tag: ${tag}`)
  const wanted = files(tag.slice(1)), names = new Set(Object.values(wanted).map(file => `${file}.sig`))
  const missing = [...names].filter(name => !signatures.get(name)?.trim()), unknown = [...signatures.keys()].filter(name => !names.has(name))
  if (missing.length) throw new Error(`The release lacks signatures: ${missing.join(', ')}`)
  if (unknown.length) throw new Error(`No system updates itself with: ${unknown.join(', ')}. Add it to tools/update-feed.ts.`)
  return {
    version: tag.slice(1), notes: notes.trimEnd(), pub_date: now.toISOString(),
    platforms: Object.fromEntries(Object.entries(wanted).map(([system, file]) => [system, { signature: signatures.get(`${file}.sig`)!, url: `https://github.com/${repository}/releases/download/${tag}/${file}` }])),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [folder, tag, repository, notes] = process.argv.slice(2)
  if (!notes) throw new Error('usage: node tools/update-feed.ts <folder of signatures> <tag> <owner/repository> <file with the notes>')
  const signatures = new Map(readdirSync(folder).map(name => [name, readFileSync(join(folder, name), 'utf8')]))
  console.log(JSON.stringify(updateFeed(signatures, tag, repository, readFileSync(notes, 'utf8'), new Date()), null, 2))
}
