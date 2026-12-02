// Downtify Link: what happens away from the popup. "Send to Downtify"
// in the menu of a link, and the mark on the button on pages Downtify
// already has. background.js listens for the browser's events and calls
// these; the popup and the settings page call some of them too.
import { allowChanges, mayReach, savedSettings } from './access.js'
import { knownState, run } from './downtify.js'
import { t, useLanguage } from './i18n.js'
import {
  actionFor,
  describe,
  MUSIC_SITES,
  musicPage,
  notAMusicPage,
  notSetUp,
  preferences,
  serverFrom,
  stateTitle,
} from './lib.js'

export const MENU_ID = 'send-to-downtify'

// How long a link chosen in the menu waits for the popup to take it.
const LINK_FRESH_MS = 15000
// How long what Downtify said about a page is taken as still true.
const STATE_FRESH_MS = 5 * 60 * 1000

const MARK = '✓'
const GOOD = '#14803c'
const BAD = '#c8382e'

const send = (url, init) => fetch(url, init)

/**
 * (Re)makes the entry in the menu of links to Spotify and YouTube Music,
 * in the language of the settings.
 */
export async function setUpMenu() {
  const prefs = preferences(await savedSettings())
  await useLanguage(prefs.language)
  await chrome.contextMenus.removeAll()
  chrome.contextMenus.create(
    {
      id: MENU_ID,
      title: t('menuSend'),
      contexts: ['link'],
      targetUrlPatterns: MUSIC_SITES,
    },
    // Read the error, if any, so the browser doesn't report it as missed.
    () => chrome.runtime.lastError
  )
}

/**
 * The link the menu entry was just chosen on, for the popup to act on in
 * place of the open tab; '' when there is none. Taking it removes it.
 */
export async function takeLink() {
  const { link } = await chrome.storage.session.get('link')
  if (!link) return ''
  await chrome.storage.session.remove('link')
  return Date.now() - link.at < LINK_FRESH_MS ? String(link.url || '') : ''
}

async function badge(tabId, text, title, colour = GOOD) {
  const where = Number.isInteger(tabId) ? { tabId } : {}
  await chrome.action.setBadgeBackgroundColor({ ...where, color: colour })
  await chrome.action.setBadgeTextColor?.({ ...where, color: '#ffffff' })
  await chrome.action.setBadgeText({ ...where, text })
  await chrome.action.setTitle({ ...where, title })
}

/**
 * Does for *linkUrl* what the button does for a page, without a popup to
 * show it in: the outcome goes on the button of *tab* as a mark, with
 * the words in its tooltip. A playlist that the settings say to ask
 * about is downloaded. Gives the view (see lib.js) it stands for.
 */
export async function sendHere(linkUrl, tab) {
  const settings = await savedSettings()
  const prefs = preferences(settings)
  const server = serverFrom(settings)
  await useLanguage(prefs.language)
  const page = musicPage(linkUrl)
  let view
  let ok = false
  if (!server.base || !(await mayReach(server.base))) {
    view = notSetUp(t)
  } else if (!page) {
    view = notAMusicPage(t)
  } else {
    const chosen = actionFor(page, prefs)
    await allowChanges(server.base)
    const result = await run(
      send,
      server,
      page,
      chosen === 'choose' ? 'download' : chosen,
      prefs
    )
    ok = result.ok === true
    view = describe(result, server.base, t)
    await forget(page.url)
  }
  await badge(
    tab?.id,
    ok ? MARK : '!',
    [view.title, view.detail].filter(Boolean).join('\n'),
    ok ? GOOD : BAD
  )
  return view
}

/**
 * A link's "Send to Downtify" was chosen. The popup does it where it can
 * be opened from here, since it shows how it went and what can be
 * changed; otherwise it is done here (see `sendHere`). Opening the popup
 * must be asked for at once: Firefox only opens it while it still counts
 * as the user's doing.
 */
export function sendLink(linkUrl, tab) {
  const link = { url: String(linkUrl || ''), at: Date.now() }
  const kept = chrome.storage.session.set({ link })
  let opened
  try {
    opened = chrome.action.openPopup()
  } catch (error) {
    opened = Promise.reject(error)
  }
  return Promise.all([kept, opened]).then(
    () => 'popup',
    async () => {
      await chrome.storage.session.remove('link')
      await sendHere(linkUrl, tab)
      return 'here'
    }
  )
}

/** Forget what Downtify said about the page at *url*: it has changed. */
export async function forget(url) {
  const { known = {} } = await chrome.storage.session.get('known')
  if (!(url in known)) return
  delete known[url]
  await chrome.storage.session.set({ known })
}

async function stateOf(server, page) {
  const { known = {} } = await chrome.storage.session.get('known')
  const kept = known[page.url]
  if (kept && Date.now() - kept.at < STATE_FRESH_MS) return kept.state
  const state = await knownState(send, server, page)
  const now = Date.now()
  const fresh = Object.fromEntries(
    Object.entries(known).filter(([, entry]) => now - entry.at < STATE_FRESH_MS)
  )
  fresh[page.url] = { state, at: now }
  await chrome.storage.session.set({ known: fresh })
  return state
}

/**
 * Marks the button on the tab *tabId*, which shows *url*, when Downtify
 * already follows that artist, watches that playlist or has that album
 * or song, and takes the mark off otherwise. Does nothing unless the
 * settings ask for the mark; *url* is only known for the two music sites,
 * and only once the browser was allowed to tell.
 */
export async function markTab(tabId, url) {
  const settings = await savedSettings()
  const prefs = preferences(settings)
  if (!prefs.showState) return null
  const server = serverFrom(settings)
  const page = musicPage(url)
  let state = null
  if (page && server.base && (await mayReach(server.base))) {
    state = await stateOf(server, page)
    // The tab may have moved on while Downtify was asked.
    const tab = await chrome.tabs.get(tabId).catch(() => null)
    if (!tab || tab.url !== url) return null
  }
  await useLanguage(prefs.language)
  await badge(tabId, state ? MARK : '', stateTitle(state, t))
  return state
}

/** Takes the mark off every tab: the settings no longer ask for it. */
export async function clearMarks() {
  await useLanguage(preferences(await savedSettings()).language)
  for (const tab of await chrome.tabs.query({})) {
    await badge(tab.id, '', t('actionTitle'))
  }
}
