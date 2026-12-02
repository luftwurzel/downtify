// A check of the extension in a real browser:
//
//   node browser_check/run.mjs            Vivaldi (or another Chromium)
//   node browser_check/run.mjs firefox    Firefox
//   node browser_check/run.mjs firefox de   … asked to speak German
//
// Without a language the browser speaks its own, and the check expects
// the texts of that language's message file. CHECK_PICTURES=/some/folder
// keeps pictures of the settings page and of the popup in several of its
// states, dark and light, to look at (Firefox only).
//
// It starts a stand-in server that applies Downtify's sign-in rules, opens
// a throwaway browser profile without a window, loads a test copy of the
// extension into it and takes the popup and the settings page through
// their states. Nothing touches your own browser profile or a real
// Downtify; a browser of yours that is open is left alone.
//
// A Chromium browser must still take `--load-extension` (Vivaldi,
// Chromium, Brave, Edge; Google Chrome 137 and later ignore it).
// BROWSER=/path/to/its/binary names another one than the default.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { HEADER_PRESETS, LANGUAGES, WATCH_INTERVALS } from '../lib.js'
import { PACKAGED_FILES } from '../packaging.mjs'
import { localeFolders, translator } from '../tests/messages.js'
import { ONE_ARTIST, standIn } from './stand_in.mjs'

const SOURCE = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const ARTIST_ID = '6XyY86QOPPrYVGvF9ch6wz'
const ARTIST = `https://open.spotify.com/intl-de/artist/${ARTIST_ID}`
const ARTIST_LINK = `https://open.spotify.com/artist/${ARTIST_ID}`
const ALBUM = 'https://open.spotify.com/album/4Gfnly5CzMJQqkUFfoHaP3?si=x'
const ALBUM_LINK = 'https://open.spotify.com/album/4Gfnly5CzMJQqkUFfoHaP3'
const TRACK = 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl'
const PLAYLIST = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
const YT_ARTIST = 'https://music.youtube.com/channel/UC9lueRypS3Y8yab0QJWfKeA'
// The same kind of page under the artist's handle, as YouTube Music also
// shows it.
const YT_HANDLE = 'https://music.youtube.com/@stand-in-artist'
// One artist's three pages: the channel, the handle, and Spotify.
const [ONE_CHANNEL, ONE_HANDLE, ONE_SPOTIFY] = ONE_ARTIST.links
const ARTIST_BEHIND = '/api/artists/top_songs/url'
const YT_ALBUM = 'https://music.youtube.com/browse/MPREb_4pL8gzRtw1p?si=x'
const YT_PLAYLIST =
  'https://music.youtube.com/playlist?list=PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'
const OTHER_ARTIST = 'https://open.spotify.com/artist/0TnOYISbd1XYRBk9myaseg'
const THIRD_ARTIST = 'https://open.spotify.com/artist/3TVXtAsR1Inumwj472S9r4'
const LINKED_ARTIST = 'https://open.spotify.com/artist/1Xyo4u8uXC1ZmMpatF05PJ'
const PROXIED_ARTIST = 'https://open.spotify.com/artist/7dGJo4pcD2V6oG8kP0tJRR'
const OTHER_PLAYLIST =
  'https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd'
const NO_MUSIC = 'https://open.spotify.com/search/stand-in'
const WATCHES = '/api/monitor/playlists'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const kind = process.argv[2] || 'chromium'
const language = process.argv[3]
if (kind !== 'chromium' && kind !== 'firefox') {
  console.error(
    'Usage: node browser_check/run.mjs [chromium|firefox] [language]'
  )
  process.exit(2)
}
const { DEFAULT_BINARY, start } = await import(`./${kind}.mjs`)
const BINARY = process.env.BROWSER || DEFAULT_BINARY
if (!fs.existsSync(BINARY)) {
  console.error(
    `No browser at ${BINARY}. BROWSER=/path/to/binary names another one.`
  )
  process.exit(2)
}

const stand = await standIn()
const { base: BASE, requests } = stand

/** The last request the stand-in got with this method and path. */
const last = (method, where) =>
  requests.findLast(
    (request) => request.method === method && request.path === where
  )
/** How many requests the stand-in got with this method and path. */
const count = (method, where) =>
  requests.filter(
    (request) => request.method === method && request.path === where
  ).length

// ── A test copy of the extension ────────────────────────────────────────
// The files a package holds, plus what only the check needs: a page
// script that reaches what is otherwise out of a page's reach, and the
// popup as a page that is told which tab it was opened over.

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'downtify-link-'))
const copy = path.join(work, 'extension')
for (const file of PACKAGED_FILES) {
  fs.cpSync(path.join(SOURCE, file), path.join(copy, file), {
    recursive: true,
  })
}
fs.writeFileSync(
  path.join(copy, 'check.js'),
  `import { follow } from './downtify.js'
import { musicPage, preferences } from './lib.js'
import * as tasks from './tasks.js'

// A follow sent without the header rule in place.
globalThis.followBare = (base) =>
  follow(
    (url, init) => fetch(url, init),
    { base, headers: {} },
    musicPage('https://open.spotify.com/artist/0000000000000000000000'),
    preferences({})
  )
// What the background part does, for a page to call.
globalThis.tasks = tasks
`
)
// A popup reads the address of the tab it was opened over. This one is a
// page of its own, so it is told: popup_check.html?tab=<address>.
fs.writeFileSync(
  path.join(copy, 'check_popup.js'),
  `const tab = new URLSearchParams(location.search).get('tab')
chrome.tabs.query = async () => [{ url: tab }]
await import('./popup.js')
`
)
const popupPage = fs.readFileSync(path.join(SOURCE, 'popup.html'), 'utf8')
assert.equal(popupPage.split('src="popup.js"').length, 2)
fs.writeFileSync(
  path.join(copy, 'popup_check.html'),
  popupPage.replace('src="popup.js"', 'src="check_popup.js"')
)
const { version } = JSON.parse(
  fs.readFileSync(path.join(SOURCE, 'manifest.json'), 'utf8')
)

// A page's own script, added to it: extension pages allow no code from a
// string, in either browser.
const withScript = (file) => `await new Promise((resolve, reject) => {
    const added = document.createElement('script')
    added.type = 'module'
    added.src = ${JSON.stringify(file)}
    added.onload = resolve
    added.onerror = () => reject(new Error('${file} did not load'))
    document.head.append(added)
  })`

/** A click on what *selector* finds in *page*, by script. */
const press = (page, selector) =>
  page(`document.querySelector(${JSON.stringify(selector)}).click()`)

/** Picks *value* in the list *selector* finds in *page*. */
const pick = (page, selector, value) =>
  page(`(() => {
    const list = document.querySelector(${JSON.stringify(selector)})
    list.value = ${JSON.stringify(String(value))}
    list.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)

/** What a popup page shows right now. */
const read = (page) =>
  page(`(() => {
    const $ = (id) => document.getElementById(id)
    const action = $('action')
    return {
      lang: document.documentElement.lang,
      tone: $('card').dataset.tone,
      title: $('title').textContent,
      detail: $('detail').hidden ? '' : $('detail').textContent,
      action: action.hidden
        ? null
        : action.dataset.options
          ? 'settings'
          : action.getAttribute('href'),
      choices: $('choices').hidden
        ? []
        : [...$('choices').children].map((button) => button.textContent),
      watch: $('watch').hidden
        ? null
        : {
            newOnly: $('new-only-row').hidden ? null : $('new-only').checked,
            interval: $('interval').value,
            intervals: [...$('interval').options].map((o) => o.textContent),
            end: $('unfollow').textContent,
            note: $('watch-note').hidden ? '' : $('watch-note').textContent,
          },
      progress: $('progress').hidden
        ? null
        : {
            bar: $('bar').style.transform,
            now: $('progress').getAttribute('aria-valuenow'),
          },
    }
  })()`)

let browser
let failed = false
try {
  browser = await start({
    binary: BINARY,
    work,
    copy,
    base: BASE,
    language,
  })
  console.log(`Browser: ${browser.label}`)
  let steps = 0
  const step = (text) => {
    steps += 1
    console.log(`ok  ${text}`)
  }

  // The language the extension speaks in this browser, and with it what
  // the pages are expected to say.
  const first = await browser.open(`${browser.pages}/popup.html`)
  const spoken = await first(`({
    code: chrome.i18n.getMessage('langCode'),
    browser: chrome.i18n.getUILanguage(),
    page: document.documentElement.lang,
    name: chrome.runtime.getManifest().name,
  })`)
  const folder = spoken.code.replace('-', '_')
  assert.ok(localeFolders().includes(folder), `no texts for "${spoken.code}"`)
  const say = translator(folder)
  assert.equal(spoken.page, spoken.code)
  assert.equal(spoken.name, say('extName'))
  if (language) {
    // "pt-BR" has texts of its own, "de-AT" gets German, and a language
    // without texts gets English: what a browser does with _locales.
    const [base] = language.split('-')
    const wanted =
      [language.replace('-', '_'), base].find((name) =>
        localeFolders().includes(name)
      ) || 'en'
    assert.equal(
      folder,
      wanted,
      `the browser speaks ${spoken.browser}, asked for ${language}`
    )
  }
  step(`in a browser set to "${spoken.browser}", it speaks "${spoken.code}"`)

  /**
   * The popup as opened over a tab at *tabUrl*: the page, once it had
   * time to act. `{front: true}` puts it in the tab in front.
   */
  async function openPopup(tabUrl, options) {
    const page = await browser.open(
      `${browser.pages}/popup_check.html?tab=${encodeURIComponent(tabUrl)}`,
      options
    )
    await sleep(2500)
    return page
  }
  /** What the popup shows when opened over a tab at *tabUrl*. */
  const popupOn = async (tabUrl) => read(await openPopup(tabUrl))

  let view = await popupOn(ARTIST)
  assert.equal(view.title, say('notSetUpTitle'))
  assert.equal(view.detail, say('notSetUpDetail'))
  assert.equal(view.action, 'settings')
  step('before the address is set, the popup points to the settings')

  await browser.open(`${BASE}/sign-in`)
  let settings = await browser.open(`${browser.pages}/options.html`, {
    front: true,
  })
  const settingsShow = () =>
    settings(`(async () => {
      const { settings } = await chrome.storage.local.get('settings')
      return {
        said: document.getElementById('saved').textContent,
        state: document.getElementById('state').textContent,
        prefsSaid: document.getElementById('prefs-saved').textContent,
        settings,
        mayReach: await chrome.permissions.contains({
          origins: ['http://127.0.0.1/*'],
        }),
      }
    })()`)

  // Save asks the browser for access to the address. Firefox really asks
  // here; a Chromium without a window can't, so its copy was allowed the
  // address beforehand.
  await settings(`document.getElementById('url').value = '${BASE}/queue'`)
  await settings.click('#save')
  const asked = await browser.allow()
  await sleep(2500)
  let shown = await settingsShow()
  assert.equal(shown.said, say('saved'))
  assert.equal(shown.state, say('stateReadyAs', 'tester'))
  assert.deepEqual(shown.settings, { downtify_url: BASE, headers: [] })
  assert.equal(shown.mayReach, true)
  step(
    asked
      ? 'Save asks for access to the address, and with it the settings are ready'
      : 'Save keeps the address, and the settings are ready'
  )

  // What the header rule is for: without it Downtify refuses the request.
  const bare = await settings(`(async () => {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [1],
    })
    ${withScript('check.js')}
    return followBare('${BASE}')
  })()`)
  assert.deepEqual(bare, {
    ok: false,
    kind: 'failed',
    status: 403,
    detail: 'Cross-site request refused',
  })
  assert.match(
    last('POST', WATCHES).origin,
    new RegExp(`^${browser.originScheme}:`)
  )
  assert.equal(last('POST', WATCHES).cookie, true)
  assert.equal(stand.watches.length, 0)
  step('without the header rule, Downtify refuses an extension')

  // ── An artist: followed, changed, unfollowed ──────────────────────────

  const intervals = WATCH_INTERVALS.map((minutes) => say(`every${minutes}`))
  let popup = await openPopup(ARTIST)
  view = await read(popup)
  assert.equal(view.title, say('followedTitle', 'Stand-in Artist'))
  assert.equal(view.tone, 'good')
  assert.equal(view.action, `${BASE}/monitor/artists`)
  const follow = last('POST', WATCHES)
  assert.equal(follow.origin, null)
  assert.equal(follow.referer, null)
  assert.equal(follow.cookie, true)
  assert.deepEqual(follow.body, {
    url: ARTIST_LINK,
    interval_minutes: 360,
    new_only: false,
  })
  step('on an artist page, the artist is followed with the browser sign-in')

  assert.deepEqual(view.watch, {
    newOnly: false,
    interval: '360',
    intervals,
    end: say('unfollow'),
    note: '',
  })
  await press(popup, '#new-only')
  await sleep(1000)
  const watchPath = `${WATCHES}/${stand.watches[0].id}`
  assert.deepEqual(last('PATCH', watchPath).body, { new_only: true })
  assert.equal(last('PATCH', watchPath).origin, null)
  await pick(popup, '#interval', 1440)
  await sleep(1000)
  assert.deepEqual(last('PATCH', watchPath).body, { interval_minutes: 1440 })
  view = await read(popup)
  assert.deepEqual(view.watch, {
    newOnly: true,
    interval: '1440',
    intervals,
    end: say('unfollow'),
    note: say('saved'),
  })
  assert.equal(stand.watches[0].new_only, true)
  assert.equal(stand.watches[0].interval_minutes, 1440)
  step('the popup then sets new releases only and how often to check')

  popup = await openPopup(ARTIST)
  view = await read(popup)
  assert.equal(view.title, say('alreadyFollowingName', 'Stand-in Artist'))
  assert.equal(view.tone, 'note')
  assert.equal(view.watch.newOnly, true)
  assert.equal(view.watch.interval, '1440')
  step('a second click says the artist is already followed, as it was left')

  await press(popup, '#unfollow')
  await sleep(1000)
  view = await read(popup)
  assert.equal(last('DELETE', watchPath).status, 200)
  assert.equal(last('DELETE', watchPath).origin, null)
  assert.equal(stand.watches.length, 0)
  assert.equal(view.title, say('unfollowedTitle', 'Stand-in Artist'))
  assert.equal(view.detail, say('unfollowedDetail'))
  assert.deepEqual(view.choices, [say('followAgain')])
  assert.equal(view.watch, null)
  await press(popup, '#choices button')
  await sleep(1500)
  view = await read(popup)
  assert.equal(view.title, say('followedTitle', 'Stand-in Artist'))
  assert.equal(stand.watches.length, 1)
  assert.equal(stand.watches[0].url, ARTIST_LINK)
  step('Unfollow ends it, and "Follow again" takes that back')

  // ── An album, a song: downloaded, with how far it is ──────────────────

  stand.slow = true
  popup = await openPopup(ALBUM)
  view = await read(popup)
  assert.equal(
    view.title,
    say('downloadingTitleBy', 'Stand-in Album', 'Stand-in Artist')
  )
  assert.equal(view.action, `${BASE}/queue`)
  const batch = last('POST', '/api/download/batch')
  assert.equal(batch.origin, null)
  assert.equal(batch.body.songs.length, 3)
  assert.equal(batch.body.skip_if_in_library, true)
  assert.equal(last('GET', '/api/url/resolve').query, ALBUM_LINK)
  step('on an album page, the album is queued')

  const owned = say('ownedCount', 1)
  assert.equal(view.detail, `${say('progressLine', 0, 2)}\n${owned}`)
  assert.deepEqual(view.progress, { bar: 'scaleX(0)', now: '0' })
  stand.advance('a', 'done', 100)
  stand.advance('c', 'downloading', 50)
  await sleep(2500)
  view = await read(popup)
  assert.equal(view.detail, `${say('progressLine', 1, 2)}\n${owned}`)
  assert.deepEqual(view.progress, { bar: 'scaleX(0.75)', now: '75' })
  stand.advance('c', 'error')
  await sleep(2500)
  view = await read(popup)
  assert.equal(
    view.title,
    say('downloadedTitleBy', 'Stand-in Album', 'Stand-in Artist')
  )
  assert.equal(
    view.detail,
    `${say('progressLine', 1, 2)}\n${say('progressFailed', 1)}\n${owned}`
  )
  assert.equal(view.tone, 'note')
  assert.deepEqual(view.progress, { bar: 'scaleX(1)', now: '100' })
  // Once everything is through, the queue is left alone.
  const polls = stand.polls
  await sleep(3500)
  assert.equal(stand.polls, polls)
  stand.slow = false
  step('the popup follows the download to its end, and says what failed')

  view = await popupOn(TRACK)
  assert.equal(
    view.title,
    say('downloadedTitleBy', 'Stand-in Song', 'Stand-in Artist')
  )
  assert.equal(view.detail, say('progressLine', 1, 1))
  assert.equal(last('GET', '/api/url/resolve').query, TRACK)
  assert.deepEqual(last('POST', '/api/download/batch').body, {
    songs: [{ song_id: 's', downtify_track_order: 0 }],
    playlist_url: '',
    generate_m3u: false,
    skip_if_in_library: true,
  })
  step("on a song's page, the song is downloaded")

  view = await popupOn(YT_ARTIST)
  assert.equal(view.title, say('followedTitle', 'Stand-in Artist'))
  assert.equal(last('POST', WATCHES).body.url, YT_ARTIST)
  step('on a YouTube Music artist page, the artist is followed')

  view = await popupOn(`${YT_HANDLE}/releases?si=x`)
  assert.equal(view.title, say('followedTitle', 'Stand-in Artist'))
  assert.equal(last('POST', WATCHES).body.url, YT_HANDLE)
  // The watch is found again on that page, however the handle is written.
  view = await popupOn(YT_HANDLE.replace('stand-in', 'Stand-In'))
  assert.equal(view.title, say('alreadyFollowingName', 'Stand-in Artist'))
  assert.equal(view.watch.end, say('unfollow'))
  step("on an artist's page under their @handle, the artist is followed")

  // Downtify keeps an artist under one YouTube Music channel and tells
  // artists apart by nothing else. Their Spotify page, and their handle,
  // which leads to another channel of theirs, say nothing the watch has:
  // Downtify is asked who the artist is, and no one is followed twice.
  view = await popupOn(ONE_CHANNEL)
  assert.equal(view.title, say('followedTitle', ONE_ARTIST.name))
  const posts = () =>
    requests.filter((request) => request.method === 'POST').length
  const posted = posts()
  for (const other of [ONE_HANDLE, ONE_SPOTIFY]) {
    view = await popupOn(other)
    assert.equal(view.title, say('alreadyFollowingName', ONE_ARTIST.name))
    assert.equal(view.watch.end, say('unfollow'))
    assert.equal(last('GET', ARTIST_BEHIND).query, other)
  }
  // The stand-in, like Downtify, would have followed the handle's channel
  // as one more artist.
  assert.equal(posts(), posted)
  assert.equal(
    stand.watches.filter((watch) => watch.name === ONE_ARTIST.name).length,
    1
  )
  step(
    'an artist followed from one of their pages is known on the others, ' +
      'and not followed twice'
  )

  view = await popupOn(YT_ALBUM)
  assert.equal(
    view.title,
    say('downloadedTitleBy', 'Stand-in Album', 'Stand-in Artist')
  )
  assert.equal(
    last('GET', '/api/url/resolve').query,
    'https://music.youtube.com/browse/MPREb_4pL8gzRtw1p'
  )
  step('on a YouTube Music album page, the album is downloaded')

  // ── A playlist: downloaded once, or watched ───────────────────────────

  let sent = count('POST', WATCHES) + count('POST', '/api/download/batch')
  popup = await openPopup(PLAYLIST)
  view = await read(popup)
  assert.equal(view.title, say('askPlaylist'))
  assert.equal(view.detail, say('askPlaylistDetail'))
  assert.deepEqual(view.choices, [say('doDownload'), say('doWatch')])
  assert.equal(
    count('POST', WATCHES) + count('POST', '/api/download/batch'),
    sent
  )
  await press(popup, '#choices [data-what="watch"]')
  await sleep(1500)
  view = await read(popup)
  assert.equal(view.title, say('watchingTitle', 'Stand-in Playlist'))
  assert.equal(view.action, `${BASE}/monitor/playlists`)
  assert.deepEqual(last('POST', WATCHES).body, {
    url: PLAYLIST,
    interval_minutes: 360,
  })
  // "New releases only" is an artist's; the rest is the same.
  assert.deepEqual(view.watch, {
    newOnly: null,
    interval: '360',
    intervals,
    end: say('stopWatching'),
    note: '',
  })
  step('on a playlist page the popup asks, and "Watch" has it watched')

  view = await popupOn(PLAYLIST)
  assert.equal(view.title, say('alreadyWatchingName', 'Stand-in Playlist'))
  assert.deepEqual(view.choices, [])
  assert.equal(view.watch.end, say('stopWatching'))
  step('a watched playlist is not asked about again')

  popup = await openPopup(YT_PLAYLIST)
  assert.deepEqual((await read(popup)).choices, [
    say('doDownload'),
    say('doWatch'),
  ])
  await press(popup, '#choices [data-what="download"]')
  await sleep(2500)
  view = await read(popup)
  assert.equal(view.title, say('downloadedTitle', 'Stand-in Playlist'))
  assert.equal(view.detail, say('progressLine', 2, 2))
  assert.deepEqual(last('POST', '/api/download/batch').body, {
    songs: ['p1', 'p2'].map((id, index) => ({
      song_id: id,
      downtify_playlist_url: YT_PLAYLIST,
      downtify_track_order: index,
    })),
    playlist_url: YT_PLAYLIST,
  })
  assert.equal(
    stand.watches.some((watch) => watch.url === YT_PLAYLIST),
    false
  )
  step('"Download" gets a playlist once, as a playlist')

  // ── The settings: what a click does ───────────────────────────────────

  const controls = await settings(`({
    intervals: [...document.getElementById('interval').options].map(
      (option) => option.textContent
    ),
    interval: document.getElementById('interval').value,
    playlist: document.getElementById('playlist').value,
    newOnly: document.getElementById('new-only').checked,
    confirm: document.getElementById('confirm').checked,
    mark: document.getElementById('show-state').checked,
  })`)
  assert.deepEqual(controls, {
    intervals,
    interval: '360',
    playlist: 'ask',
    newOnly: false,
    confirm: false,
    mark: false,
  })
  await press(settings, '#new-only')
  await pick(settings, '#interval', 720)
  await pick(settings, '#playlist', 'watch')
  await press(settings, '#confirm')
  await sleep(1000)
  shown = await settingsShow()
  assert.equal(shown.prefsSaid, say('saved'))
  assert.deepEqual(shown.settings, {
    downtify_url: BASE,
    headers: [],
    follow_new_only: true,
    follow_interval: 720,
    playlist_action: 'watch',
    confirm: true,
  })
  step('the settings keep what a click does, without a Save')

  sent = count('POST', WATCHES)
  popup = await openPopup(OTHER_ARTIST)
  view = await read(popup)
  assert.equal(view.title, say('askFollow'))
  assert.deepEqual(view.choices, [say('doFollow')])
  assert.equal(count('POST', WATCHES), sent)
  await press(popup, '#choices button')
  await sleep(1500)
  view = await read(popup)
  assert.equal(view.title, say('followedTitle', 'Stand-in Artist'))
  assert.deepEqual(last('POST', WATCHES).body, {
    url: OTHER_ARTIST,
    interval_minutes: 720,
    new_only: true,
  })
  assert.equal(view.watch.newOnly, true)
  assert.equal(view.watch.interval, '720')
  step(
    'asked to, the popup waits for a click, then follows as the settings say'
  )

  view = await popupOn(OTHER_PLAYLIST)
  assert.equal(view.title, say('askPlaylistWatch'))
  assert.deepEqual(view.choices, [say('doWatch')])
  view = await popupOn(ALBUM)
  assert.equal(view.title, say('askAlbum'))
  assert.deepEqual(view.choices, [say('doDownload')])
  // What Downtify follows already is said, not asked.
  view = await popupOn(ARTIST)
  assert.equal(view.title, say('alreadyFollowingName', 'Stand-in Artist'))
  step(
    'it asks the same way before a download, and for the one thing set for a playlist'
  )

  // Back to how it was. All four at once, as fast as a script can: no
  // change may write back what another has just changed.
  await settings(`(() => {
    const change = (id, value) => {
      document.getElementById(id).value = value
      document
        .getElementById(id)
        .dispatchEvent(new Event('change', { bubbles: true }))
    }
    document.getElementById('new-only').click()
    change('interval', '360')
    change('playlist', 'ask')
    document.getElementById('confirm').click()
  })()`)
  await sleep(1000)
  shown = await settingsShow()
  assert.deepEqual(shown.settings, {
    downtify_url: BASE,
    headers: [],
    follow_new_only: false,
    follow_interval: 360,
    playlist_action: 'ask',
    confirm: false,
  })
  step('settings changed in one go are all kept')

  // ── A link's menu, the mark on the button, the shortcut ───────────────

  const tabId = await settings(`(async () => {
    // The background part made the entry when the extension was installed.
    await chrome.contextMenus.update('send-to-downtify', {})
    return (await chrome.tabs.getCurrent()).id
  })()`)
  assert.equal(Number.isInteger(tabId), true)
  const badge = () =>
    settings(`(async () => ({
      text: await chrome.action.getBadgeText({ tabId: ${tabId} }),
      title: await chrome.action.getTitle({ tabId: ${tabId} }),
    }))()`)
  stand.library.add('s')
  let sentHere = await settings(
    `tasks.sendHere(${JSON.stringify(TRACK + '?si=x')}, { id: ${tabId} })`
  )
  assert.equal(sentHere.title, say('inLibraryTitle', 'Stand-in Song'))
  assert.deepEqual(await badge(), {
    text: '✓',
    title: `${sentHere.title}\n${say('inLibraryDetail')}`,
  })
  sentHere = await settings(
    `tasks.sendHere('https://example.org/', { id: ${tabId} })`
  )
  assert.equal(sentHere.title, say('notMusicTitle'))
  assert.equal((await badge()).text, '!')
  // The way the menu itself goes: the popup where the browser opens it
  // from there, else without one.
  sent = count('POST', WATCHES)
  const how = await settings(
    `tasks.sendLink(${JSON.stringify(LINKED_ARTIST)}, { id: ${tabId} })`
  )
  for (let tries = 0; tries < 20 && count('POST', WATCHES) === sent; tries++) {
    await sleep(500)
  }
  assert.equal(count('POST', WATCHES), sent + 1)
  assert.equal(last('POST', WATCHES).body.url, LINKED_ARTIST)
  assert.equal(last('POST', WATCHES).status, 200)
  if (how === 'here') assert.equal((await badge()).text, '✓')
  step(
    `"Send to Downtify" on a link does it without opening the page (${
      how === 'popup' ? 'in the popup' : 'no popup here: a mark on the button'
    })`
  )

  // The mark needs the browser's leave to see the two sites. Firefox
  // asks; the Chromium copy was allowed them beforehand.
  await settings.click('#show-state')
  const askedSites = await browser.allow()
  await sleep(1500)
  shown = await settingsShow()
  assert.equal(shown.settings.show_state, true)
  assert.equal(
    await settings(`document.getElementById('show-state').checked`),
    true
  )
  const mark = (address) =>
    settings(`(async () => {
      // As if this tab showed the address.
      chrome.tabs.get = async () => ({
        id: ${tabId},
        url: ${JSON.stringify(address)},
      })
      await tasks.forget(${JSON.stringify(address)})
      const state = await tasks.markTab(${tabId}, ${JSON.stringify(address)})
      return {
        state,
        text: await chrome.action.getBadgeText({ tabId: ${tabId} }),
        title: await chrome.action.getTitle({ tabId: ${tabId} }),
      }
    })()`)
  const marked = requests.length
  assert.deepEqual(await mark(ARTIST_LINK), {
    state: 'following',
    text: '✓',
    title: say('stateFollowing'),
  })
  assert.deepEqual(await mark(PLAYLIST), {
    state: 'watching',
    text: '✓',
    title: say('stateWatching'),
  })
  // An artist is marked on every page of theirs, not only on the one
  // they were followed from.
  for (const other of [ONE_HANDLE, ONE_SPOTIFY]) {
    assert.deepEqual(await mark(other), {
      state: 'following',
      text: '✓',
      title: say('stateFollowing'),
    })
  }
  assert.deepEqual(await mark(THIRD_ARTIST), {
    state: null,
    text: '',
    title: say('actionTitle'),
  })
  assert.equal(last('GET', ARTIST_BEHIND).query, THIRD_ARTIST)
  assert.deepEqual(await mark(TRACK), {
    state: 'in_library',
    text: '✓',
    title: say('stateInLibrary'),
  })
  // One song of three is not the album.
  assert.equal((await mark(ALBUM_LINK)).text, '')
  stand.library.add('a').add('c')
  assert.equal((await mark(ALBUM_LINK)).state, 'in_library')
  assert.equal((await mark('https://example.org/')).text, '')
  // Looking changes nothing: GETs, and the question to the library.
  assert.deepEqual(
    [
      ...new Set(
        requests
          .slice(marked)
          .filter((request) => request.method !== 'GET')
          .map((request) => request.path)
      ),
    ],
    ['/api/library/lookup']
  )
  stand.library.delete('a')
  stand.library.delete('c')
  stand.library.delete('s')
  await mark(ARTIST_LINK)
  await settings.click('#show-state')
  await sleep(1500)
  shown = await settingsShow()
  assert.equal(shown.settings.show_state, false)
  assert.deepEqual(await badge(), { text: '', title: say('actionTitle') })
  step(
    askedSites
      ? 'the mark asks for the two sites, then shows what Downtify already has'
      : 'the mark shows what Downtify already has, and goes when switched off'
  )

  const shortcut = await settings(`(async () => {
    const commands = await chrome.commands.getAll()
    const own = commands.find((command) => command.name === '_execute_action')
    return {
      known: !!own,
      keys: own?.shortcut || '',
      said: document.getElementById('shortcut').textContent,
    }
  })()`)
  assert.equal(shortcut.known, true)
  assert.equal(
    shortcut.said,
    shortcut.keys ? say('shortcutCurrent', shortcut.keys) : say('shortcutNone')
  )
  step(
    shortcut.keys
      ? `the settings name the shortcut (${shortcut.keys})`
      : 'the settings say that no shortcut is set'
  )

  // ── A proxy in front, and the extra headers ───────────────────────────

  const proxy = { id: 'tokenid123', token: 'S3cret-token' }
  stand.proxy = proxy
  view = await popupOn(PROXIED_ARTIST)
  assert.equal(view.title, say('gateTitle'))
  assert.equal(view.action, 'settings')
  // An artist is looked for before they are followed, and the proxy
  // already turned that away: nothing was posted.
  assert.equal(last('GET', WATCHES).status, 302)
  assert.equal(last('GET', WATCHES).proxyToken, false)
  assert.notEqual(last('POST', WATCHES).body.url, PROXIED_ARTIST)
  // The settings say so too, and unfold the extra headers, which were
  // folded away while there was no use for them.
  const unfolded = () => settings(`document.getElementById('extra').open`)
  assert.equal(await unfolded(), false)
  await press(settings, '#check')
  await sleep(1500)
  assert.equal((await settingsShow()).state, say('stateGate', BASE))
  assert.equal(await unfolded(), true)
  step(
    'behind a proxy with its own sign-in, the popup and the settings say what is in the way'
  )

  // The settings page itself, used as you would: a header the browser
  // won't send is refused, then the preset is filled in and saved.
  await settings(`(() => {
    document.getElementById('add').click()
    const row = document.querySelector('#headers .row')
    row.querySelector('.name').value = 'Cookie'
    row.querySelector('.value').value = 'downtify_session=mine'
  })()`)
  await settings.click('#save')
  await sleep(500)
  shown = await settingsShow()
  assert.equal(shown.said, say('headerReserved', 'Cookie'))
  assert.deepEqual(shown.settings.headers, [])
  await press(settings, '#headers .remove')
  assert.equal(
    await settings(`document.querySelectorAll('#headers .row').length`),
    0
  )
  step('the settings refuse a header the browser would not send')

  const names = () =>
    settings(`[...document.querySelectorAll('#headers .row .name')].map(
      (field) => field.value
    )`)
  assert.deepEqual(
    await settings(`[...document.querySelectorAll('#presets button')].map(
      (button) => button.textContent
    )`),
    HEADER_PRESETS.map((preset) => say('presetButton', preset.label))
  )
  await press(settings, '[data-preset="cloudflare"]')
  assert.deepEqual(await names(), [
    'CF-Access-Client-Id',
    'CF-Access-Client-Secret',
  ])
  await press(settings, '[data-preset="authorization"]')
  assert.equal((await names()).at(-1), 'Authorization')
  for (let rows = 3; rows > 0; rows--) await press(settings, '#headers .remove')
  assert.deepEqual(await names(), [])
  await press(settings, '[data-preset="pangolin"]')
  const rows = await settings(`(() => {
    const rows = [...document.querySelectorAll('#headers .row')]
    rows[0].querySelector('.value').value = ' ${proxy.id} '
    rows[1].querySelector('.value').value = '${proxy.token}'
    return {
      names: rows.map((row) => row.querySelector('.name').value),
      hidden: rows.map((row) => row.querySelector('.value').type),
    }
  })()`)
  assert.deepEqual(rows.names, ['P-Access-Token-Id', 'P-Access-Token'])
  assert.deepEqual(rows.hidden, ['password', 'password'])
  await settings.click('#save')
  await sleep(2500)
  shown = await settingsShow()
  assert.equal(shown.said, say('saved'))
  assert.equal(shown.state, say('stateReadyAs', 'tester'))
  assert.equal(shown.settings.downtify_url, BASE)
  assert.deepEqual(shown.settings.headers, [
    { name: 'P-Access-Token-Id', value: proxy.id },
    { name: 'P-Access-Token', value: proxy.token },
  ])
  // Saving the address leaves what a click does as it was.
  assert.equal(shown.settings.playlist_action, 'ask')
  step('the settings offer three presets, and save what you type into one')

  view = await popupOn(PROXIED_ARTIST)
  assert.equal(view.title, say('followedTitle', 'Stand-in Artist'))
  assert.equal(last('POST', WATCHES).status, 200)
  assert.equal(last('POST', WATCHES).proxyToken, true)
  assert.equal(last('POST', WATCHES).origin, null)
  step('with those headers saved, the request gets through the proxy')
  stand.proxy = null

  const about = await settings(`({
    line: document.getElementById('about').textContent,
    link: document.querySelector('.about a').href,
    linkText: document.querySelector('.about a').textContent,
    help: [...document.querySelectorAll('#what-it-does dt')].map(
      (where) => where.textContent
    ),
    heading: document.querySelector('#what-it-does h2').textContent,
  })`)
  assert.equal(about.line, say('aboutLine', version))
  assert.equal(about.link, 'https://github.com/henriquesebastiao/downtify')
  assert.equal(about.linkText, say('aboutLink'))
  assert.equal(about.heading, say('whatItDoes'))
  assert.deepEqual(about.help, [
    say('helpArtistWhere'),
    say('helpAlbumWhere'),
    say('helpTrackWhere'),
    say('helpPlaylistWhere'),
    say('helpLinkWhere'),
    say('helpOtherWhere'),
  ])
  // That section is the last one. The popup's link to it opens the page
  // there, and a page that has extra headers shows them from the start.
  const linked = await browser.open(
    `${browser.pages}/options.html#what-it-does`
  )
  await sleep(1500)
  assert.deepEqual(
    await linked(`(() => {
      const section = document.getElementById('what-it-does')
      const { top } = section.getBoundingClientRect()
      return {
        inView: top >= 0 && top < innerHeight,
        last: !section.nextElementSibling.matches('section'),
        unfolded: document.getElementById('extra').open,
        rows: document.querySelectorAll('#headers .row').length,
      }
    })()`),
    { inView: true, last: true, unfolded: true, rows: 2 }
  )
  step(
    'the settings say what the button does, name the version and link to GitHub'
  )

  // ── Language and theme ────────────────────────────────────────────────

  const settingsSay = () =>
    settings(`({
      lang: document.documentElement.lang,
      heading: document.querySelector('h1').textContent,
      state: document.getElementById('state').textContent,
      interval: document.getElementById('interval').selectedOptions[0]
        .textContent,
      languages: [...document.getElementById('language').options].map(
        (option) => option.textContent
      ),
      language: document.getElementById('language').value,
      placeholder: document.querySelector('#headers .name').placeholder,
    })`)
  const said = (speak, code) => ({
    lang: speak('langCode'),
    heading: speak('optionsTitle'),
    state: speak('stateReadyAs', 'tester'),
    interval: speak('every360'),
    // Each language under its own name, whatever language is spoken.
    languages: [speak('languageAuto'), ...LANGUAGES.map(({ name }) => name)],
    language: code,
    placeholder: speak('headerNamePlaceholder'),
  })
  assert.deepEqual(await settingsSay(), said(say, 'auto'))
  const other = spoken.code === 'fr' ? 'de' : 'fr'
  const sayOther = translator(other)
  await pick(settings, '#language', other)
  await sleep(1000)
  assert.deepEqual(await settingsSay(), said(sayOther, other))
  view = await popupOn(NO_MUSIC)
  assert.equal(view.lang, other)
  assert.equal(view.title, sayOther('notMusicTitle'))
  view = await popupOn(ARTIST)
  assert.equal(view.title, sayOther('alreadyFollowingName', 'Stand-in Artist'))
  assert.equal(view.watch.end, sayOther('unfollow'))
  assert.equal(view.watch.intervals[0], sayOther(`every${WATCH_INTERVALS[0]}`))
  await pick(settings, '#language', 'auto')
  await sleep(1000)
  assert.deepEqual(await settingsSay(), said(say, 'auto'))
  assert.equal((await popupOn(NO_MUSIC)).title, say('notMusicTitle'))
  step(
    `a language chosen in the settings is spoken at once ("${other}"), and the browser's again after`
  )

  // Light or dark is the browser's call, its own setting or the system's,
  // unless the settings name one.
  const pictures = process.env.CHECK_PICTURES
  const LOOKS = {
    settings: {
      dark: { background: 'rgb(17, 19, 21)', text: 'rgb(238, 240, 242)' },
      light: { background: 'rgb(246, 247, 248)', text: 'rgb(23, 25, 28)' },
    },
    popup: {
      dark: { background: 'rgb(26, 29, 32)', text: 'rgb(238, 240, 242)' },
      light: { background: 'rgb(255, 255, 255)', text: 'rgb(23, 25, 28)' },
    },
  }
  const look = (page) =>
    page(`({
      dark: matchMedia('(prefers-color-scheme: dark)').matches,
      background: getComputedStyle(document.body).backgroundColor,
      text: getComputedStyle(document.body).color,
    })`)
  async function keep(page, name) {
    if (!pictures || !page.picture) return
    fs.mkdirSync(pictures, { recursive: true })
    fs.writeFileSync(
      path.join(pictures, `${name}-${spoken.code}.png`),
      await page.picture()
    )
  }
  for (const scheme of ['dark', 'light']) {
    await settings.scheme(scheme)
    await sleep(500)
    const where = `settings, ${scheme}`
    assert.deepEqual(
      { where, ...(await look(settings)) },
      { where, dark: scheme === 'dark', ...LOOKS.settings[scheme] }
    )
    await keep(settings, `settings-${scheme}`)
    // And as the page is without extra headers: they fold away.
    await press(settings, '#extra summary')
    assert.equal(await unfolded(), false)
    await keep(settings, `settings-folded-${scheme}`)
    await press(settings, '#extra summary')
    assert.equal(await unfolded(), true)
  }
  // The settings say dark while the browser says light, then the other
  // way round. A popup opened after that starts in the chosen theme.
  const themed = async (theme) => {
    const page = await openPopup(NO_MUSIC)
    await page.scheme(theme === 'dark' ? 'light' : 'dark')
    await sleep(500)
    return {
      theme: await page(`document.documentElement.dataset.theme`),
      ...(await look(page)),
    }
  }
  await settings.scheme('light')
  await pick(settings, '#theme', 'dark')
  await sleep(500)
  assert.deepEqual(await look(settings), {
    dark: false,
    ...LOOKS.settings.dark,
  })
  assert.deepEqual(await themed('dark'), {
    theme: 'dark',
    dark: false,
    ...LOOKS.popup.dark,
  })
  await settings.scheme('dark')
  await pick(settings, '#theme', 'light')
  await sleep(500)
  assert.deepEqual(await look(settings), {
    dark: true,
    ...LOOKS.settings.light,
  })
  assert.deepEqual(await themed('light'), {
    theme: 'light',
    dark: true,
    ...LOOKS.popup.light,
  })
  await pick(settings, '#theme', 'auto')
  await sleep(500)
  shown = await settingsShow()
  assert.equal(shown.settings.theme, 'auto')
  assert.equal(shown.settings.language, 'auto')
  step(
    'a theme chosen in the settings overrides the browser, for the popup too'
  )

  // The popup takes the settings' place in the tab in front, which is
  // where Firefox paints a page for a picture.
  const states = [
    ['popup-followed', ARTIST],
    ['popup-ask', OTHER_PLAYLIST],
    ['popup-download', ALBUM],
    ['popup-other', NO_MUSIC],
  ]
  stand.slow = true
  for (const scheme of ['dark', 'light']) {
    for (const [name, address] of pictures ? states : states.slice(-1)) {
      popup = await openPopup(address, { front: true })
      await popup.scheme(scheme)
      await sleep(500)
      const where = `${name}, ${scheme}`
      assert.deepEqual(
        { where, ...(await look(popup)) },
        { where, dark: scheme === 'dark', ...LOOKS.popup[scheme] }
      )
      if (name === 'popup-download') {
        stand.advance('a', 'done', 100)
        stand.advance('c', 'downloading', 40)
        await sleep(2000)
      }
      await keep(popup, `${name}-${scheme}`)
      stand.advance('a', 'done', 100)
      stand.advance('c', 'done', 100)
    }
  }
  stand.slow = false
  await sleep(2000)
  step(
    'left to the browser, the popup and the settings turn dark or light with it'
  )

  const before = requests.length
  view = await popupOn(NO_MUSIC)
  assert.equal(view.title, say('notMusicTitle'))
  assert.equal(view.action, `${browser.pages}/options.html#what-it-does`)
  assert.equal(requests.length, before)
  step('on any other page, nothing is sent')

  await browser.open(`${BASE}/sign-out`)
  view = await popupOn(THIRD_ARTIST)
  assert.equal(view.title, say('signedOutTitle'))
  assert.equal(view.action, BASE)
  step('signed out of Downtify, the popup says to sign in')

  await stand.close()
  view = await popupOn(ALBUM)
  assert.equal(view.title, say('unreachableTitle'))
  step('with the server off, the popup says it cannot reach Downtify')
  console.log(`${steps} steps`)
} catch (error) {
  failed = true
  console.error(`FAILED  ${error.message}`)
  if (process.env.CHECK_DEBUG) {
    console.error(error.stack)
    console.error(JSON.stringify(requests.slice(-4), null, 2))
  }
} finally {
  await browser?.stop()
  await stand.close()
  fs.rmSync(work, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
