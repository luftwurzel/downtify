// Downtify Link: what it asks the Downtify server.
//
// Every request rides on the browser's own Downtify sign-in (the session
// cookie): following an artist is something Downtify only lets a
// signed-in browser do, not a paired app's key. *server* is `{base,
// headers}` (see `serverFrom` in lib.js): the address, and the extra
// headers from the settings, such as the access token of a proxy in front
// of it. `fetchFn` is passed in so the tests can stand in for the server.
//
// What comes back from the functions that act is a result, `{ok, kind,
// …}`. `kind` is `followed` or `already_following` (an artist), `watching`
// or `already_watching` (a playlist), each with `name` and, when it is
// known, the `watch` to change or remove; `queued` (songs sent to the
// queue, with `what`, `name`, `artist`, `queued`, `owned` and the `jobs`
// to follow); `unfollowed` or `unwatched`; `no_songs`; or what `failure`
// in lib.js names. `describe` there turns one into what the popup shows.
import {
  artistOf,
  batchBody,
  failure,
  followBody,
  needsArtist,
  progressOf,
  severalOwners,
  slimWatch,
  watchFor,
} from './lib.js'

async function call(fetchFn, server, path, { method = 'GET', body } = {}) {
  const init = {
    method,
    credentials: 'include',
    cache: 'no-store',
    // Downtify also checks `Referer` when there is no `Origin`.
    referrerPolicy: 'no-referrer',
    // Downtify's API never redirects. A proxy's sign-in does, to another
    // site: not followed, so the extra headers never travel there.
    redirect: 'manual',
    headers: { ...server.headers },
  }
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  let response
  try {
    response = await fetchFn(`${server.base}${path}`, init)
  } catch {
    return { status: 0, data: null, gate: false }
  }
  const status = response.status
  if (response.type === 'opaqueredirect' || (status >= 300 && status < 400)) {
    return { status, data: null, gate: true }
  }
  let data = null
  try {
    data = await response.json()
  } catch {
    // Not JSON: the checks below say what that means.
  }
  // Downtify answers a request it takes or refuses for want of a sign-in
  // with JSON, an object or a list. A page instead is someone else's.
  const ours = data !== null && typeof data === 'object'
  const gate = !ours && ((status >= 200 && status < 300) || status === 401)
  return { status, data: ours ? data : null, gate }
}

function succeeded(answer) {
  return !answer.gate && answer.status >= 200 && answer.status < 300
}

const WATCHES = '/api/monitor/playlists'

const ARTIST_BEHIND = '/api/artists/top_songs/url'

/** Who Downtify says the artist of *page* is, or `null` when it can't. */
async function artistBehind(fetchFn, server, page) {
  const answer = await call(
    fetchFn,
    server,
    `${ARTIST_BEHIND}?url=${encodeURIComponent(page.url)}`
  )
  return succeeded(answer) ? artistOf(answer.data) : null
}

/**
 * Those of *rows* that are the signed-in user's. An admin is sent
 * everyone's watches; another user's is not this one's to be told about
 * or to end. None when it can't be told who is signed in.
 */
async function ownWatches(fetchFn, server, rows) {
  if (!severalOwners(rows)) return rows
  const answer = await call(fetchFn, server, '/api/auth/status')
  const id = succeeded(answer) ? answer.data.user?.id : null
  if (id === null || id === undefined) return []
  return rows.filter((row) => row && row.user_id === id)
}

/**
 * The watch for *page* among *rows*, the watches Downtify sent. An
 * artist is not always found by what the page says (see `watchFor`):
 * Downtify is then asked who the artist is, which changes nothing.
 */
async function watchAmong(fetchFn, server, page, rows) {
  const own = await ownWatches(fetchFn, server, rows)
  const found = watchFor(page, own)
  if (found || !needsArtist(page, own)) return found
  const artist = await artistBehind(fetchFn, server, page)
  return artist ? watchFor(page, own, artist) : null
}

/** The watch Downtify keeps for *page*, or `null` (also when asking fails). */
export async function findWatch(fetchFn, server, page) {
  const answer = await call(fetchFn, server, WATCHES)
  return succeeded(answer)
    ? watchAmong(fetchFn, server, page, answer.data)
    : null
}

/**
 * Have Downtify follow the artist of an artist page, or watch the
 * playlist of a playlist page. *prefs* are the saved preferences: how
 * often to check, and whether an artist's earlier releases are left out.
 *
 * An artist is looked for first, unless the caller just *looked*.
 * Downtify tells artists apart by their channel alone: one it has under
 * another channel, or followed from Spotify, it would add a second time.
 * Its own pages look first, by name too, and so does the button.
 */
export async function follow(fetchFn, server, page, prefs, looked = false) {
  const artist = page.kind === 'artist'
  if (artist && !looked) {
    const list = await call(fetchFn, server, WATCHES)
    if (!succeeded(list)) return failure(list)
    const watch = await watchAmong(fetchFn, server, page, list.data)
    if (watch) {
      return { ok: true, kind: 'already_following', name: watch.name, watch }
    }
  }
  const answer = await call(fetchFn, server, WATCHES, {
    method: 'POST',
    body: followBody(page, prefs),
  })
  if (succeeded(answer)) {
    return {
      ok: true,
      kind: artist ? 'followed' : 'watching',
      name: String(answer.data.name || ''),
      watch: slimWatch(answer.data),
    }
  }
  if (answer.status === 409) {
    // Downtify says only that it is there already. A playlist is looked
    // up, so that the popup can offer to change or remove it; an artist
    // was looked for before, and is one Downtify knows under a name of
    // its own.
    const watch = artist ? null : await findWatch(fetchFn, server, page)
    return {
      ok: true,
      kind: artist ? 'already_following' : 'already_watching',
      name: watch?.name || '',
      watch,
    }
  }
  return failure(answer)
}

/** Have Downtify download what *page* shows: an album, a song, a playlist. */
export async function download(fetchFn, server, page) {
  const found = await call(
    fetchFn,
    server,
    `/api/url/resolve?url=${encodeURIComponent(page.url)}`
  )
  if (!succeeded(found)) return failure(found)
  const tracks = Array.isArray(found.data.tracks) ? found.data.tracks : []
  if (!tracks.length) return { ok: false, kind: 'no_songs' }
  const sent = await call(fetchFn, server, '/api/download/batch', {
    method: 'POST',
    body: batchBody(tracks, page),
  })
  if (!succeeded(sent)) return failure(sent)
  const owned = sent.data.already_in_library
  const jobs = Array.isArray(sent.data.job_ids) ? sent.data.job_ids : []
  return {
    ok: true,
    kind: 'queued',
    what: page.kind,
    name: String(found.data.name || ''),
    artist: String(found.data.subtitle || ''),
    queued: Number(sent.data.count) || 0,
    owned: Array.isArray(owned) ? owned.length : 0,
    jobs: jobs.map(String),
  }
}

/**
 * Do *what* for *page*: `follow`, `watch` or `download` (see `actionFor`
 * in lib.js). *looked* says the caller just looked for the watch itself
 * (see `follow`).
 */
export function run(fetchFn, server, page, what, prefs, looked = false) {
  return what === 'download'
    ? download(fetchFn, server, page)
    : follow(fetchFn, server, page, prefs, looked)
}

/**
 * Change a watch: `{interval}` (minutes between checks) and, for an
 * artist, `{newOnly}`. Gives `{ok: true, watch}` as Downtify now has it,
 * or what `failure` names.
 */
export async function changeWatch(fetchFn, server, watch, changes) {
  const body = {}
  if ('interval' in changes) body.interval_minutes = changes.interval
  if ('newOnly' in changes) body.new_only = changes.newOnly
  const answer = await call(fetchFn, server, `${WATCHES}/${watch.id}`, {
    method: 'PATCH',
    body,
  })
  if (!succeeded(answer)) return failure(answer)
  return { ok: true, watch: slimWatch(answer.data) || watch }
}

/** Stop following an artist or watching a playlist. Nothing is deleted. */
export async function removeWatch(fetchFn, server, watch) {
  const answer = await call(fetchFn, server, `${WATCHES}/${watch.id}`, {
    method: 'DELETE',
  })
  // Gone already is as good as removed.
  if (!succeeded(answer) && answer.status !== 404) return failure(answer)
  return {
    ok: true,
    kind: watch.kind === 'artist' ? 'unfollowed' : 'unwatched',
    name: watch.name,
  }
}

/**
 * How far the queue *jobs* of a download are (see `progressOf` in
 * lib.js), or `null` when Downtify can't be asked just now.
 */
export async function queueProgress(fetchFn, server, jobs) {
  const answer = await call(fetchFn, server, '/api/queue')
  if (!succeeded(answer) || !Array.isArray(answer.data)) return null
  return progressOf(answer.data, jobs)
}

/**
 * What Downtify already has of *page*, for the mark on the button:
 * `following` (the artist), `watching` (the playlist), `in_library`
 * (every song of the album, or the song), or `null` for none of these
 * and when it can't be told. Nothing is changed by asking.
 */
export async function knownState(fetchFn, server, page) {
  if (page.kind === 'artist' || page.kind === 'playlist') {
    const watch = await findWatch(fetchFn, server, page)
    if (!watch) return null
    return page.kind === 'artist' ? 'following' : 'watching'
  }
  const found = await call(
    fetchFn,
    server,
    `/api/url/resolve?url=${encodeURIComponent(page.url)}`
  )
  if (!succeeded(found)) return null
  const tracks = Array.isArray(found.data.tracks) ? found.data.tracks : []
  if (!tracks.length) return null
  const looked = await call(fetchFn, server, '/api/library/lookup', {
    method: 'POST',
    body: { songs: tracks, detailed: true },
  })
  if (!succeeded(looked) || !Array.isArray(looked.data.matches)) return null
  const have = new Set(looked.data.matches.map((match) => match.input_index))
  return have.size >= tracks.length ? 'in_library' : null
}

/**
 * Whether *server* is a Downtify this browser is signed in to:
 * `{reachable, gate, downtify, signedIn, username}`. `gate` is a proxy's
 * sign-in in the way; a server with sign-in turned off counts as signed
 * in.
 */
export async function signInState(fetchFn, server) {
  const answer = await call(fetchFn, server, '/api/auth/status')
  const data = answer.data
  const downtify = succeeded(answer) && typeof data.signed_in === 'boolean'
  return {
    reachable: answer.gate || answer.status > 0,
    gate: answer.gate,
    downtify,
    signedIn: downtify && (data.signed_in || data.auth_disabled === true),
    username: downtify ? String(data.user?.username || '') : '',
  }
}
