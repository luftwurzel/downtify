import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  firefoxManifest,
  GECKO_ID,
  GECKO_MIN_VERSION,
  PACKAGE_NAME,
  PACKAGED_FILES,
  packageFile,
  PACKAGES,
} from '../packaging.mjs'

const SOURCE = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const read = (file) => fs.readFileSync(path.join(SOURCE, file), 'utf8')
const manifest = JSON.parse(read('manifest.json'))

test('the Firefox manifest is the same extension under a Firefox id', () => {
  const firefox = firefoxManifest(manifest)
  assert.deepEqual(firefox.browser_specific_settings, {
    gecko: { id: GECKO_ID, strict_min_version: GECKO_MIN_VERSION },
  })
  assert.equal('minimum_chrome_version' in firefox, false)
  // Firefox starts the background part as a script, not a service worker.
  assert.deepEqual(firefox.background, {
    scripts: ['background.js'],
    type: 'module',
  })
  const {
    browser_specific_settings: _firefoxOnly,
    background: _asScript,
    ...shared
  } = firefox
  const {
    minimum_chrome_version: _chromiumOnly,
    background: _asWorker,
    ...rest
  } = manifest
  assert.deepEqual(shared, rest)
  // The manifest the other packages use is left as it was.
  assert.equal(manifest.minimum_chrome_version, '120')
  assert.equal('browser_specific_settings' in manifest, false)
  assert.deepEqual(manifest.background, {
    service_worker: 'background.js',
    type: 'module',
  })
  // An extension without a background part gets none.
  const { background: _none, ...plain } = manifest
  assert.equal('background' in firefoxManifest(plain), false)
})

test('every package says in its name which browsers it is for', () => {
  assert.equal(PACKAGE_NAME, 'downtify-link')
  assert.equal(packageFile('crx', '1.0.0'), 'downtify-link-1.0.0-vivaldi.crx')
  assert.equal(packageFile('chrome', '1.0.0'), 'downtify-link-1.0.0-chrome.zip')
  assert.equal(
    packageFile('firefox', '2.3.4'),
    'downtify-link-2.3.4-firefox.zip'
  )
  const files = PACKAGES.map((item) => packageFile(item.id, manifest.version))
  assert.equal(new Set(files).size, PACKAGES.length)
  for (const item of PACKAGES) {
    assert.match(item.label, /^[a-z]+(-[a-z]+)*$/, item.id)
    assert.ok(item.browsers, item.id)
  }
  // A version a browser takes: numbers and dots.
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
})

test('the Firefox id is one Firefox takes, and can be another', () => {
  assert.match(GECKO_ID, /^[a-z0-9-._]*@[a-z0-9-._]+$/i)
  assert.equal(
    firefoxManifest(manifest, 'mine@example.org').browser_specific_settings
      .gecko.id,
    'mine@example.org'
  )
})

test('a package holds every file the pages load, and no tests', () => {
  for (const file of PACKAGED_FILES) {
    assert.ok(fs.existsSync(path.join(SOURCE, file)), file)
  }
  const packaged = new Set(PACKAGED_FILES)
  // What the manifest names.
  for (const file of [
    manifest.action.default_popup,
    manifest.options_ui.page,
    manifest.background.service_worker,
  ]) {
    assert.ok(packaged.has(file), file)
  }
  for (const icon of Object.values(manifest.icons)) {
    assert.ok(packaged.has(icon.split('/')[0]), icon)
    assert.ok(fs.existsSync(path.join(SOURCE, icon)), icon)
  }
  // What the pages and their scripts load from this folder.
  const loaded = (file) =>
    [
      ...read(file).matchAll(
        /(?:from|src=|href=)\s*['"](?:\.\/)?([\w.-]+\.(?:js|css))['"]/g
      ),
    ].map((match) => match[1])
  const scripts = PACKAGED_FILES.filter((file) => /\.(js|html)$/.test(file))
  for (const file of scripts) {
    for (const other of loaded(file)) {
      assert.ok(packaged.has(other), `${file} loads ${other}`)
    }
  }
  assert.ok(loaded('options.js').includes('lib.js'))
  assert.deepEqual(loaded('popup.html'), ['theme.css', 'early.js', 'popup.js'])
  assert.ok(loaded('background.js').includes('tasks.js'))
  for (const file of PACKAGED_FILES) {
    assert.doesNotMatch(file, /test|browser_check|pack/)
  }
})
