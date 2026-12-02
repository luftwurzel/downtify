// The button's popup. Opening it is the action: it has Downtify follow
// the artist, download the album or song, or download or watch the
// playlist of the open page (or of the link "Send to Downtify" was chosen
// on), shows how that went, and offers what can be changed afterwards.
import { allowChanges, mayReach, savedSettings } from './access.js'
import {
  changeWatch,
  findWatch,
  queueProgress,
  removeWatch,
  run,
} from './downtify.js'
import { appearance, t } from './i18n.js'
import {
  actionFor,
  ask,
  describe,
  describeProgress,
  intervalLabel,
  musicPage,
  notAMusicPage,
  notSetUp,
  preferences,
  serverFrom,
  WATCH_INTERVALS,
  working,
} from './lib.js'
import { forget, markTab, takeLink } from './tasks.js'

const PROGRESS_EVERY_MS = 1500

const $ = (id) => document.getElementById(id)
const send = (url, init) => fetch(url, init)

let server
let prefs
// What the popup acts on, and the tab it was opened over.
let page
let tab
// The watch the controls under a result are for.
let watch = null
// Whether Downtify was just asked if it has the page's artist or playlist:
// the click that answers the popup's question then doesn't ask again.
let looked = false
// Raised whenever something new is shown: a progress check under way for
// what was shown before then stops.
let shown = 0

function say(id, text) {
  // Only a change is worth a screen reader's breath.
  if ($(id).textContent !== text) $(id).textContent = text
  $(id).hidden = !text
}

function show(view) {
  shown += 1
  watch = null
  $('card').dataset.tone = view.tone
  say('title', view.title)
  say('detail', view.detail || '')
  $('progress').hidden = true
  $('watch').hidden = true

  $('choices').replaceChildren(
    ...(view.choices || []).map((choice, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = choice.label
      button.dataset.what = choice.what
      if (index > 0) button.className = 'plain'
      button.addEventListener('click', () => act(choice.what))
      return button
    })
  )
  $('choices').hidden = !view.choices?.length

  const action = $('action')
  action.hidden = !view.action
  if (!view.action) return
  action.textContent = view.action.label
  action.dataset.options = view.action.options ? 'yes' : ''
  // "What the button does" is a section of the settings page.
  action.href = view.action.help
    ? chrome.runtime.getURL('options.html#what-it-does')
    : view.action.href || '#'
}

$('action').addEventListener('click', (event) => {
  if (!event.currentTarget.dataset.options) return
  event.preventDefault()
  chrome.runtime.openOptionsPage()
})

// ── A watch: how often, what of it, and an end to it ────────────────────

function offer(found) {
  watch = found
  $('new-only-row').hidden = found.kind !== 'artist'
  $('new-only').checked = found.newOnly
  // A watch set elsewhere to some other interval keeps it in the list.
  const intervals = WATCH_INTERVALS.includes(found.interval)
    ? WATCH_INTERVALS
    : [...WATCH_INTERVALS, found.interval].sort((a, b) => a - b)
  $('interval').replaceChildren(
    ...intervals.map((minutes) => {
      const option = document.createElement('option')
      option.value = String(minutes)
      option.textContent = intervalLabel(minutes, t)
      option.selected = minutes === found.interval
      return option
    })
  )
  $('unfollow').textContent = t(
    found.kind === 'artist' ? 'unfollow' : 'stopWatching'
  )
  say('watch-note', '')
  $('watch').hidden = false
}

async function change(changes) {
  const changing = watch
  const answer = await changeWatch(send, server, changing, changes)
  if (watch !== changing) return
  if (answer.ok) {
    offer(answer.watch)
    say('watch-note', t('saved'))
    return
  }
  // Back to how Downtify still has it, with the reason.
  offer(changing)
  const failed = describe(answer, server.base, t)
  say('watch-note', failed.detail || failed.title)
}

$('new-only').addEventListener('change', () =>
  change({ newOnly: $('new-only').checked })
)
$('interval').addEventListener('change', () =>
  change({ interval: Number($('interval').value) })
)
$('unfollow').addEventListener('click', async () => {
  $('unfollow').disabled = true
  const result = await removeWatch(send, server, watch)
  $('unfollow').disabled = false
  await present(result)
})

// ── A download: how far it is ───────────────────────────────────────────

function followProgress(result) {
  const mine = shown
  $('progress').hidden = false
  const look = async () => {
    const progress = await queueProgress(send, server, result.jobs)
    if (mine !== shown) return
    if (progress) {
      const lines = describeProgress(progress, result, t)
      $('card').dataset.tone = lines.tone
      say('title', lines.title)
      say('detail', lines.detail)
      $('bar').style.transform = `scaleX(${progress.percent / 100})`
      $('progress').setAttribute('aria-valuenow', String(progress.percent))
      if (progress.finished) {
        if (prefs.showState) await remark()
        return
      }
    }
    setTimeout(look, PROGRESS_EVERY_MS)
  }
  look()
}

// ── Acting, and showing how it went ─────────────────────────────────────

/** The mark on the button, after something changed what it stands for. */
async function remark() {
  await forget(page.url)
  if (tab?.id !== undefined) await markTab(tab.id, tab.url)
}

async function present(result) {
  show(describe(result, server.base, t))
  if (result.watch) offer(result.watch)
  if (result.kind === 'queued' && result.jobs.length) followProgress(result)
  if (result.ok && prefs.showState) await remark()
}

async function act(what) {
  show(working(page, what, t))
  await allowChanges(server.base)
  const result = await run(send, server, page, what, prefs, looked)
  looked = false
  await present(result)
}

async function main() {
  const settings = await savedSettings()
  prefs = preferences(settings)
  await appearance(prefs)
  server = serverFrom(settings)
  if (!server.base || !(await mayReach(server.base))) {
    show(notSetUp(t))
    return
  }
  ;[tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const link = await takeLink()
  page = musicPage(link || tab?.url)
  if (!page) {
    show(notAMusicPage(t))
    return
  }
  const what = actionFor(page, prefs)
  // "Send to Downtify" on a link was a choice already; which of the two
  // to do with a playlist is still to be asked.
  if (what !== 'choose' && (link || !prefs.confirm)) {
    await act(what)
    return
  }
  // Before asking about an artist or a playlist: perhaps Downtify follows
  // or watches it already, and there is nothing to ask.
  if (what !== 'download') {
    const found = await findWatch(send, server, page)
    if (found) {
      await present({
        ok: true,
        kind: page.kind === 'artist' ? 'already_following' : 'already_watching',
        name: found.name,
        watch: found,
      })
      return
    }
    looked = true
  }
  show(ask(page, what, t))
}

main().catch((error) => {
  show(
    describe({ kind: 'failed', detail: String(error?.message || error) }, '', t)
  )
  document.documentElement.dataset.ready = ''
})
