// The settings page. First the connection: Downtify's address, the extra
// headers to send with every request (for a proxy in front of it),
// whether this browser is signed in there, and Save. Then how the button
// behaves, the language and theme of its own pages, and last what the
// button does. The address and the headers are kept on Save, which asks
// the browser for permission to reach the address; everything else
// applies as it is changed.
import {
  allowChanges,
  mayReach,
  maySeeMusicTabs,
  savedSettings,
  saveSettings,
} from './access.js'
import { signInState } from './downtify.js'
import { appearance, localize, t, useLanguage, useTheme } from './i18n.js'
import {
  checkHeaders,
  cleanAddress,
  HEADER_PRESETS,
  intervalLabel,
  LANGUAGES,
  MUSIC_SITES,
  originPattern,
  preferences,
  serverFrom,
  WATCH_INTERVALS,
  withPreset,
} from './lib.js'
import { clearMarks, markTab } from './tasks.js'

const $ = (id) => document.getElementById(id)

// What the page says in places a message file can't fill in by itself:
// each is kept as the way to say it, to say it again in another language.
const told = new Map()

function tell(id, make, tone) {
  told.set(id, make)
  const text = make ? make() : ''
  $(id).textContent = text
  if (tone !== undefined) $(id).className = tone
  if ($(id).hasAttribute('hidden') || $(id).dataset.hides) {
    $(id).dataset.hides = 'yes'
    $(id).hidden = !text
  }
}

function retell() {
  for (const [id, make] of told) $(id).textContent = make ? make() : ''
}

const state = (make, tone = '') => tell('state', make, tone)

// ── The extra headers ───────────────────────────────────────────────────

/** The header rows as they stand on the page: `[{name, value}]`. */
function typedRows() {
  return [...$('headers').querySelectorAll('.row')].map((row) => ({
    name: row.querySelector('.name').value,
    value: row.querySelector('.value').value,
  }))
}

function showRows(rows) {
  $('headers').replaceChildren(
    ...rows.map(({ name, value }) => {
      const row = localize($('row').content.firstElementChild.cloneNode(true))
      row.querySelector('.name').value = name
      row.querySelector('.value').value = value
      row.querySelector('.value').type = $('reveal').checked
        ? 'text'
        : 'password'
      return row
    })
  )
  $('reveal-label').hidden = rows.length === 0
}

/** Unfolds the extra headers: they are shut while there is no use for them. */
function unfoldHeaders() {
  $('extra').open = true
}

/** Puts the cursor where the next thing is to be typed. */
function focusFirstGap() {
  const fields = [...$('headers').querySelectorAll('input')]
  ;(fields.find((field) => !field.value) || fields.at(-1))?.focus()
}

$('add').addEventListener('click', () => {
  showRows([...typedRows(), { name: '', value: '' }])
  $('headers').lastElementChild.querySelector('.name').focus()
})

$('headers').addEventListener('click', (event) => {
  const row = event.target.closest('.remove')?.closest('.row')
  if (!row) return
  row.remove()
  showRows(typedRows())
})

$('reveal').addEventListener('change', () => showRows(typedRows()))

for (const preset of HEADER_PRESETS) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'plain'
  button.dataset.preset = preset.id
  button.addEventListener('click', () => {
    showRows(withPreset(typedRows(), preset.id))
    focusFirstGap()
  })
  $('presets').append(button)
}

// ── Saving and checking ─────────────────────────────────────────────────

async function check() {
  const server = serverFrom(await savedSettings())
  const { base } = server
  $('open').hidden = !base
  if (!base) {
    state(() => t('stateNotSetUp'))
    return
  }
  if (!(await mayReach(base))) {
    state(() => t('stateNeedsSave'), 'warn')
    return
  }
  state(() => t('stateChecking'))
  const found = await signInState((url, init) => fetch(url, init), server)
  if (!found.reachable) {
    state(() => t('stateNoAnswer', base), 'bad')
  } else if (found.gate) {
    state(() => t('stateGate', base), 'bad')
    // What it says to do is in there.
    unfoldHeaders()
  } else if (!found.downtify) {
    state(() => t('stateNotDowntify', base), 'bad')
  } else if (!found.signedIn) {
    state(() => t('stateSignedOut'), 'warn')
  } else {
    state(
      () =>
        found.username ? t('stateReadyAs', found.username) : t('stateReady'),
      'good'
    )
  }
}

$('save').addEventListener('click', async () => {
  const base = cleanAddress($('url').value)
  if (!base) {
    tell('saved', () => t('notAnAddress'), 'bad')
    $('url').focus()
    return
  }
  const { headers, problem } = checkHeaders(typedRows())
  if (problem) {
    tell('saved', () => t(...problem), 'bad')
    unfoldHeaders()
    return
  }
  // Must run straight from the click: the browser asks you once.
  const granted = await chrome.permissions.request({
    origins: [originPattern(base)],
  })
  if (!granted) {
    tell('saved', () => t('permissionRefused'), 'warn')
    return
  }
  await saveSettings({ downtify_url: base, headers })
  await allowChanges(base)
  $('url').value = base
  showRows(headers)
  tell('saved', () => t('saved'), '')
  await check()
})

$('check').addEventListener('click', check)

$('open').addEventListener('click', async () => {
  const { base } = serverFrom(await savedSettings())
  if (base) window.open(base, '_blank', 'noreferrer')
})

// ── How the button behaves ──────────────────────────────────────────────

async function keep(changes) {
  await saveSettings(changes)
  tell('prefs-saved', () => t('saved'))
}

$('new-only').addEventListener('change', () =>
  keep({ follow_new_only: $('new-only').checked })
)
$('interval').addEventListener('change', () =>
  keep({ follow_interval: Number($('interval').value) })
)
$('playlist').addEventListener('change', () =>
  keep({ playlist_action: $('playlist').value })
)
$('confirm').addEventListener('change', () =>
  keep({ confirm: $('confirm').checked })
)

// The mark needs the browser to tell which page a tab of the two music
// sites shows. A click, not a change: the question must come straight
// from the user's own doing.
$('show-state').addEventListener('click', async () => {
  const box = $('show-state')
  if (!box.checked) {
    await keep({ show_state: false })
    await clearMarks()
    await chrome.permissions.remove({ origins: MUSIC_SITES }).catch(() => {})
    tell('state-note', null)
    return
  }
  const granted = await chrome.permissions
    .request({ origins: MUSIC_SITES })
    .catch(() => false)
  if (!granted) {
    box.checked = false
    tell('state-note', () => t('prefStateRefused'))
    return
  }
  tell('state-note', null)
  await keep({ show_state: true })
  for (const tab of await chrome.tabs.query({})) {
    if (tab.url) markTab(tab.id, tab.url)
  }
})

async function showShortcut() {
  const commands = await chrome.commands.getAll()
  const own = commands.find((command) => command.name === '_execute_action')
  tell('shortcut', () =>
    own?.shortcut ? t('shortcutCurrent', own.shortcut) : t('shortcutNone')
  )
}

// Browsers keep extension shortcuts in a place of their own.
$('shortcut-change').addEventListener('click', async () => {
  try {
    if (chrome.commands.openShortcutSettings) {
      await chrome.commands.openShortcutSettings()
    } else {
      await chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })
    }
  } catch {
    tell('shortcut-note', () => t('shortcutWhere'))
  }
})

// ── Language and theme ──────────────────────────────────────────────────

/** The texts made here, in the language now in use. */
function fillIn(prefs) {
  for (const button of $('presets').children) {
    const preset = HEADER_PRESETS.find(
      (item) => item.id === button.dataset.preset
    )
    button.textContent = t('presetButton', preset.label)
  }
  $('interval').replaceChildren(
    ...WATCH_INTERVALS.map((minutes) => {
      const option = document.createElement('option')
      option.value = String(minutes)
      option.textContent = intervalLabel(minutes, t)
      option.selected = minutes === prefs.interval
      return option
    })
  )
  // Each language under its own name, as in Downtify's own menu.
  const browser = document.createElement('option')
  browser.value = 'auto'
  browser.textContent = t('languageAuto')
  $('language').replaceChildren(
    browser,
    ...LANGUAGES.map(({ code, name }) => {
      const option = document.createElement('option')
      option.value = code
      option.lang = code
      option.textContent = name
      return option
    })
  )
  $('language').value = prefs.language
  retell()
}

$('language').addEventListener('change', async () => {
  const settings = await saveSettings({ language: $('language').value })
  const prefs = preferences(settings)
  await useLanguage(prefs.language)
  localize()
  fillIn(prefs)
})

$('theme').addEventListener('change', async () => {
  await saveSettings({ theme: $('theme').value })
  useTheme($('theme').value)
})

async function load() {
  const settings = await savedSettings()
  const prefs = preferences(settings)
  await appearance(prefs)
  tell('about', () => t('aboutLine', chrome.runtime.getManifest().version))
  fillIn(prefs)
  $('theme').value = prefs.theme
  $('new-only').checked = prefs.newOnly
  $('playlist').value = prefs.playlistAction
  $('confirm').checked = prefs.confirm
  // Without the browser's leave the mark can't work, whatever was saved.
  $('show-state').checked = prefs.showState && (await maySeeMusicTabs())
  $('url').value = serverFrom(settings).base
  const { headers } = checkHeaders(settings.headers)
  showRows(headers)
  if (headers.length) unfoldHeaders()
  await showShortcut()
  // The page was laid out before its texts were in: go where the address
  // points again, as the popup's "What the button does" link does.
  document.getElementById(location.hash.slice(1))?.scrollIntoView()
  await check()
}

load()
