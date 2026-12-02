// The message files, for the tests and the browser check.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { fill } from '../lib.js'

export const LOCALES = path.join(
  path.dirname(path.dirname(fileURLToPath(import.meta.url))),
  '_locales'
)

/** The folders in _locales/: `en`, `de`, `pt_BR`… */
export function localeFolders() {
  return fs
    .readdirSync(LOCALES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

/** The messages of one language, as its file has them. */
export function messages(folder) {
  return JSON.parse(
    fs.readFileSync(path.join(LOCALES, folder, 'messages.json'), 'utf8')
  )
}

/**
 * A translator like the browser's (`t` in i18n.js) over one language's
 * messages. A key that has no message is an error here, where the browser
 * would quietly give nothing.
 */
export function translator(folder = 'en') {
  const found = messages(folder)
  return (key, ...values) => {
    if (!found[key]) throw new Error(`No message "${key}" in ${folder}`)
    return fill(found[key].message, values)
  }
}
