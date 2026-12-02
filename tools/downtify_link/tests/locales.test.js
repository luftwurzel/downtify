import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

import { LANGUAGES, WATCH_INTERVALS } from '../lib.js'
import { PACKAGED_FILES } from '../packaging.mjs'
import { localeFolders, LOCALES, messages } from './messages.js'

const SOURCE = path.dirname(LOCALES)
const english = messages('en')
const keys = Object.keys(english)

// The languages of Downtify's own interface (AVAILABLE_LOCALES in
// frontend/src/i18n/index.js), as a browser names their folders.
const DOWNTIFY_LANGUAGES = [
  'bg',
  'de',
  'el',
  'en',
  'es',
  'fr',
  'hu',
  'ko',
  'pt_BR',
  'ru',
  'tr',
  'zh_CN',
  'zh_TW',
]

const placeholders = (text) => [...new Set(text.match(/\$[1-9]/g) || [])].sort()

test("there is a message file for each of Downtify's languages", () => {
  assert.deepEqual(localeFolders(), DOWNTIFY_LANGUAGES)
  const manifest = JSON.parse(
    fs.readFileSync(path.join(SOURCE, 'manifest.json'), 'utf8')
  )
  assert.equal(manifest.default_locale, 'en')
})

test("the languages to choose from are Downtify's, under their own names", () => {
  assert.deepEqual(
    LANGUAGES.map(({ code }) => code.replace('-', '_')).sort(),
    DOWNTIFY_LANGUAGES
  )
  for (const { code, name } of LANGUAGES) {
    assert.equal(messages(code.replace('-', '_')).langCode.message, code)
    assert.ok(name.trim(), code)
  }
  assert.equal(LANGUAGES.find(({ code }) => code === 'de').name, 'Deutsch')
  // In this repository Downtify's own list is at hand: the same
  // languages, names and order as its language menu.
  const own = path.join(SOURCE, '../../frontend/src/i18n/index.js')
  if (!fs.existsSync(own)) return
  const [, list] = /AVAILABLE_LOCALES = \[(.*?)\n\]/s.exec(
    fs.readFileSync(own, 'utf8')
  )
  const theirs = [...list.matchAll(/code: '([^']+)', name: '([^']+)'/g)].map(
    ([, code, name]) => ({ code, name })
  )
  assert.ok(theirs.length >= 13)
  assert.deepEqual(LANGUAGES, theirs)
})

test('every language has every message, with the same placeholders', () => {
  for (const folder of localeFolders()) {
    const found = messages(folder)
    assert.deepEqual(Object.keys(found), keys, folder)
    for (const key of keys) {
      const where = `${folder}: ${key}`
      const { message } = found[key]
      assert.equal(typeof message, 'string', where)
      assert.notEqual(message.trim(), '', where)
      assert.equal(message, message.trim(), where)
      assert.deepEqual(
        placeholders(message),
        placeholders(english[key].message),
        where
      )
      // A dollar sign that is no placeholder would be eaten by the browser.
      assert.doesNotMatch(message.replace(/\$[1-9]/g, ''), /\$/, where)
    }
    assert.equal(found.langCode.message, folder.replace('_', '-'), folder)
  }
})

test('name and description fit what the browser stores allow', () => {
  for (const folder of localeFolders()) {
    const found = messages(folder)
    // Mozilla's limit for a name is 50 characters, Chrome's for a
    // description 132.
    assert.ok([...found.extName.message].length <= 45, `${folder}: extName`)
    assert.ok(
      [...found.extDescription.message].length <= 132,
      `${folder}: extDescription`
    )
  }
})

test('every text asked for exists, and every message is used', () => {
  const files = []
  for (const file of PACKAGED_FILES) {
    if (/\.(js|html|json)$/.test(file)) files.push(file)
  }
  const source = files
    .map((file) => fs.readFileSync(path.join(SOURCE, file), 'utf8'))
    .join('\n')
  const asked = new Set()
  for (const pattern of [
    /\bt\(\s*'([A-Za-z0-9]+)'/g,
    /data-i18n(?:-[a-z-]+)?="([A-Za-z0-9]+)"/g,
    /__MSG_([A-Za-z0-9]+)__/g,
  ]) {
    for (const match of source.matchAll(pattern)) asked.add(match[1])
  }
  // The intervals are named by their minutes (`intervalLabel` in lib.js).
  const intervals = WATCH_INTERVALS.map((minutes) => `every${minutes}`)
  for (const key of intervals) asked.add(key)
  assert.ok(asked.size > 100)
  for (const key of asked) assert.ok(english[key], `no message "${key}"`)
  // Used: named somewhere in the code, a page or the manifest.
  for (const key of keys) {
    if (intervals.includes(key)) continue
    const named = new RegExp(`(['"]|__MSG_)${key}(['"]|__)`)
    assert.match(source, named, `message "${key}" is never used`)
  }
})
