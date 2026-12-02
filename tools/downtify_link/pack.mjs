// Packs the extension into single files, one per kind of browser:
//
//   node pack.mjs
//
// It writes into dist/, each package named after the browsers it is for
// (see PACKAGES in packaging.mjs), and removes the packages of other
// versions from there:
//
//   downtify-link-<version>-vivaldi.crx
//       Vivaldi, and any other Chromium browser that takes a .crx from
//       outside a store: one file to drop on the browser's extensions
//       page.
//   downtify-link-<version>-chrome.zip
//       Google Chrome, which only takes a .crx from its own store, and
//       any other Chromium browser: unzip it and "Load unpacked", or
//       upload it to the Chrome Web Store.
//   downtify-link-<version>-firefox.zip
//       Firefox 128 and later: load it as a temporary add-on, or have
//       Mozilla sign it (a release Firefox only keeps signed add-ons).
//   key.pem
//       The key the .crx is signed with, made on the first run. Keep it:
//       the key decides the extension's id, so a later pack signed with
//       it replaces the installed extension and keeps its settings. With
//       a new key it would be a second extension.
//
// Only the files the browser needs go in; tests and this script stay out.
// The .crx is made by a Chromium browser's own packer: Vivaldi on a Mac by
// default, BROWSER=/path/to/binary for another. Where there is no such
// browser, the two zips are written and the .crx is left out.
// GECKO_ID=name@domain gives the Firefox package another add-on id than
// the one in packaging.mjs. Needs `zip` on the PATH.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  firefoxManifest,
  GECKO_ID,
  PACKAGE_NAME,
  PACKAGED_FILES,
  packageFile,
  PACKAGES,
} from './packaging.mjs'

const SOURCE = path.dirname(fileURLToPath(import.meta.url))
const BROWSER =
  process.env.BROWSER || '/Applications/Vivaldi.app/Contents/MacOS/Vivaldi'
// Without a Chromium browser to pack it, there is no .crx.
const hasPacker = fs.existsSync(BROWSER)
const NAME = PACKAGE_NAME
const geckoId = process.env.GECKO_ID || GECKO_ID

/** The id a browser gives an extension signed with *keyFile*. */
function extensionId(keyFile) {
  const publicKey = crypto
    .createPublicKey(fs.readFileSync(keyFile))
    .export({ type: 'spki', format: 'der' })
  return [...crypto.createHash('sha256').update(publicKey).digest()]
    .slice(0, 16)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .replace(/[0-9a-f]/g, (digit) =>
      String.fromCharCode(97 + parseInt(digit, 16))
    )
}

/** Copies the extension into *folder*, with *manifest* as its manifest. */
function stage(folder, manifest) {
  fs.mkdirSync(folder, { recursive: true })
  for (const file of PACKAGED_FILES) {
    fs.cpSync(path.join(SOURCE, file), path.join(folder, file), {
      recursive: true,
    })
  }
  fs.writeFileSync(
    path.join(folder, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`
  )
  return folder
}

function zipInto(file, folder) {
  // zip adds to an archive that is already there, so start without one.
  fs.rmSync(file, { force: true })
  execFileSync('zip', ['-r', '-X', '-q', file, '.'], { cwd: folder })
}

const manifest = JSON.parse(
  fs.readFileSync(path.join(SOURCE, 'manifest.json'), 'utf8')
)
const { version } = manifest
const dist = path.join(SOURCE, 'dist')
const key = path.join(dist, 'key.pem')
const crx = path.join(dist, packageFile('crx', version))
const chromeZip = path.join(dist, packageFile('chrome', version))
const firefoxZip = path.join(dist, packageFile('firefox', version))
fs.mkdirSync(dist, { recursive: true })

// Packages of another version, or under an earlier name, would only be
// mistaken for this one. The key stays.
const current = new Set(
  [crx, chromeZip, firefoxZip].map((f) => path.basename(f))
)
for (const file of fs.readdirSync(dist)) {
  const packed = file.startsWith(`${NAME}-`) && /\.(crx|zip)$/.test(file)
  if (packed && !current.has(file)) fs.rmSync(path.join(dist, file))
}

const work = fs.mkdtempSync(path.join(os.tmpdir(), `${NAME}-pack-`))
try {
  const chromium = stage(path.join(work, NAME), manifest)
  zipInto(chromeZip, chromium)
  zipInto(
    firefoxZip,
    stage(path.join(work, 'firefox'), firefoxManifest(manifest, geckoId))
  )

  // The packer writes <folder>.crx beside the folder, and <folder>.pem
  // when it had to make a key. It runs in a profile of its own, so a
  // browser that is open is left alone.
  if (hasPacker) {
    const hadKey = fs.existsSync(key)
    execFileSync(
      BROWSER,
      [
        `--user-data-dir=${path.join(work, 'profile')}`,
        '--no-first-run',
        '--no-message-box',
        `--pack-extension=${chromium}`,
        ...(hadKey ? [`--pack-extension-key=${key}`] : []),
      ],
      { stdio: 'ignore', timeout: 120000 }
    )
    if (!fs.existsSync(`${chromium}.crx`)) {
      throw new Error(`${BROWSER} did not pack the extension`)
    }
    fs.copyFileSync(`${chromium}.crx`, crx)
    if (!hadKey) {
      fs.copyFileSync(`${chromium}.pem`, key)
      fs.chmodSync(key, 0o600)
    }
  }
} finally {
  fs.rmSync(work, { recursive: true, force: true })
}

const shown = (file) => path.relative(process.cwd(), file) || file
const browsers = (id) => PACKAGES.find((item) => item.id === id).browsers
console.log(`Version        ${version}`)
console.log(browsers('crx'))
if (hasPacker) {
  console.log(`  package      ${shown(crx)}`)
  console.log(`  extension id ${extensionId(key)}`)
  console.log(`  signed with  ${shown(key)} (keep it, and keep it private)`)
} else {
  console.log(`  no package: no browser at ${BROWSER}`)
  console.log('  BROWSER=/path/to/a/chromium/browser node pack.mjs makes it')
}
console.log(browsers('chrome'))
console.log(`  package      ${shown(chromeZip)}`)
console.log(browsers('firefox'))
console.log(`  package      ${shown(firefoxZip)}`)
console.log(`  add-on id    ${geckoId}`)
