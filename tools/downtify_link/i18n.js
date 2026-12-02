// Downtify Link: its texts, and whether its pages are light or dark.
//
// The texts are the message files in _locales/. Left alone, the browser
// picks the one for its own language (English when there is none for it).
// A language chosen in the settings is read from its file here instead,
// since a browser lets no extension change the language it picks; the
// extension's name in the browser's own lists therefore stays in the
// browser's language.
import { fill, LANGUAGES } from './lib.js'

const THEME_KEY = 'downtify-link-theme'

// The messages of the language chosen in the settings; null while the
// browser's own choice stands.
let chosen = null
let chosenCode = 'auto'

/**
 * Use the language *code* of LANGUAGES from here on, or `auto` for the
 * browser's. Resolves when `t` speaks it; a language whose file can't be
 * read leaves the browser's in place.
 */
export async function useLanguage(code) {
  const known = LANGUAGES.some((language) => language.code === code)
  const wanted = known ? code : 'auto'
  if (wanted === chosenCode) return
  let messages = null
  if (wanted !== 'auto') {
    const file = `_locales/${wanted.replace('-', '_')}/messages.json`
    try {
      messages = await (await fetch(chrome.runtime.getURL(file))).json()
    } catch {
      messages = null
    }
  }
  chosen = messages
  chosenCode = messages ? wanted : 'auto'
}

/** The text for *key*, with *values* in place of `$1`, `$2`… */
export function t(key, ...values) {
  const own = chosen?.[key]?.message
  if (typeof own === 'string') return fill(own, values)
  return chrome.i18n.getMessage(key, values.map(String)) || key
}

/**
 * Fills in the texts of a page, or of a piece made from a `<template>`.
 * An element names its message in `data-i18n` (its text), or in
 * `data-i18n-placeholder`, `data-i18n-aria-label` or `data-i18n-title`
 * (that attribute). A whole page is shown once this has run.
 */
export function localize(root = document) {
  for (const element of root.querySelectorAll('[data-i18n]')) {
    element.textContent = t(element.dataset.i18n)
  }
  for (const attribute of ['placeholder', 'aria-label', 'title']) {
    const named = `data-i18n-${attribute}`
    for (const element of root.querySelectorAll(`[${named}]`)) {
      element.setAttribute(attribute, t(element.getAttribute(named)))
    }
  }
  if (root.documentElement) {
    root.documentElement.lang = t('langCode')
    root.documentElement.dataset.ready = ''
  }
  return root
}

/**
 * Make this page `light` or `dark`, or let it follow the browser
 * (`auto`). The choice is also left where early.js finds it, so that the
 * next page starts in it.
 */
export function useTheme(theme) {
  const fixed = theme === 'light' || theme === 'dark'
  if (fixed) document.documentElement.dataset.theme = theme
  else delete document.documentElement.dataset.theme
  try {
    if (fixed) localStorage.setItem(THEME_KEY, theme)
    else localStorage.removeItem(THEME_KEY)
  } catch {
    // No storage for pages: the theme is set from the settings each time.
  }
}

/**
 * A page's start: the theme and the language of the preferences *prefs*
 * (see `preferences` in lib.js), then its texts.
 */
export async function appearance(prefs) {
  useTheme(prefs.theme)
  await useLanguage(prefs.language)
  localize()
}
