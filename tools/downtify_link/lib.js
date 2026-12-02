// Downtify Link: the parts that need no browser, so they can be tested
// with `node --test` (see tests/).
//
// No text for the user is written here. What the popup and the settings
// say comes from the message files in _locales/: the functions below take
// the translator `t(key, ...values)` (see i18n.js), or name a message by
// its key.

/** How often a new watch is checked unless the settings say otherwise. */
export const FOLLOW_INTERVAL_MINUTES = 360

/**
 * The check intervals Downtify's own Monitor page offers, in minutes.
 * Each has a message, `every<minutes>`.
 */
export const WATCH_INTERVALS = [
  15, 30, 60, 180, 360, 720, 1440, 4320, 10080, 20160, 43200,
]

/** The id of the one header rule this extension keeps (see headerRule). */
export const HEADER_RULE_ID = 1

/**
 * The languages of the texts, as Downtify's own language menu lists them:
 * each under its own name. `code` is what the settings keep; the message
 * file is in `_locales/` under the code with `_` for `-`.
 */
export const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'pt-BR', name: 'Português (BR)' },
  { code: 'el', name: 'Ελληνικά' },
  { code: 'fr', name: 'Français' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'hu', name: 'Magyar' },
  { code: 'bg', name: 'Български' },
  { code: 'de', name: 'Deutsch' },
  { code: 'ko', name: '한국어' },
  { code: 'ru', name: 'Русский' },
  { code: 'zh-CN', name: '简体中文' },
  { code: 'zh-TW', name: '繁體中文' },
]

export const THEMES = ['auto', 'light', 'dark']

/** What a click on a playlist page does: ask, or one of the two. */
export const PLAYLIST_ACTIONS = ['ask', 'download', 'watch']

/** The two sites whose pages and links the button reads. */
export const MUSIC_SITES = [
  'https://open.spotify.com/*',
  'https://music.youtube.com/*',
]

const SPOTIFY = 'open.spotify.com'
const YOUTUBE_MUSIC = 'music.youtube.com'

const SPOTIFY_ID = /^[0-9A-Za-z]{22}$/
// open.spotify.com/intl-de/artist/… is the same page as /artist/….
const LOCALE_PREFIX = /^intl-[a-z]{2,3}(-[a-z0-9]{2,4})?$/i
const SPOTIFY_KINDS = new Set(['artist', 'album', 'track', 'playlist'])

// YouTube Music, as `providers.parse_youtube_url` reads it: an artist is
// a channel or a page under their handle (`/@name`, which has no pattern
// here: Downtify takes what stands there); an album a "browse" page or, opened from a shared link, a
// playlist whose id starts OLAK5uy_; a song the player (`watch?v=`), also
// with a list around it; a playlist `playlist?list=` or `browse/VL…`.
const YOUTUBE_CHANNEL = /^UC[A-Za-z0-9_-]{22}$/
const YOUTUBE_ALBUM = /^MPREb_[A-Za-z0-9_-]+$/
const YOUTUBE_ALBUM_LIST = /^OLAK5uy_[A-Za-z0-9_-]+$/
const YOUTUBE_VIDEO = /^[A-Za-z0-9_-]{6,}$/
const YOUTUBE_LIST = /^[A-Za-z0-9_-]+$/

// "RD…" lists are endless radio mixes, nothing to download or watch;
// "RDCLAK5uy_…" ones are YouTube Music's own curated playlists.
function isRadioMix(list) {
  return list.startsWith('RD') && !list.startsWith('RDCLAK5uy_')
}

function spotifyPage(url) {
  const parts = url.pathname.split('/').filter(Boolean)
  if (LOCALE_PREFIX.test(parts[0] || '')) parts.shift()
  const [kind, id] = parts
  if (!SPOTIFY_KINDS.has(kind) || !SPOTIFY_ID.test(id || '')) return null
  return { kind, id, url: `https://${SPOTIFY}/${kind}/${id}` }
}

function youtubePlaylist(list) {
  if (YOUTUBE_ALBUM_LIST.test(list)) {
    return {
      kind: 'album',
      id: list,
      url: `https://${YOUTUBE_MUSIC}/playlist?list=${list}`,
    }
  }
  if (!YOUTUBE_LIST.test(list) || isRadioMix(list)) return null
  return {
    kind: 'playlist',
    id: list,
    url: `https://${YOUTUBE_MUSIC}/playlist?list=${list}`,
  }
}

/**
 * An artist's page under their handle, `/@name`, with or without a
 * sub-page. Downtify resolves the handle itself, so the link is sent as
 * the page has it. The id is the handle in lower case: a handle is the
 * same in any case.
 */
function youtubeHandlePage(handle) {
  // Downtify reads a handle up to an "&".
  if (handle.length < 2 || handle.includes('&')) return null
  let name
  try {
    name = decodeURIComponent(handle)
  } catch {
    return null
  }
  return {
    kind: 'artist',
    id: name.toLowerCase(),
    url: `https://${YOUTUBE_MUSIC}/${handle}`,
  }
}

function youtubeMusicPage(url) {
  const [section = '', id = ''] = url.pathname.split('/').filter(Boolean)
  if (section === 'channel' && YOUTUBE_CHANNEL.test(id)) {
    return { kind: 'artist', id, url: `https://${YOUTUBE_MUSIC}/channel/${id}` }
  }
  if (section.startsWith('@')) return youtubeHandlePage(section)
  if (section === 'browse' && YOUTUBE_ALBUM.test(id)) {
    return { kind: 'album', id, url: `https://${YOUTUBE_MUSIC}/browse/${id}` }
  }
  if (section === 'browse' && id.startsWith('VL')) {
    return youtubePlaylist(id.slice(2))
  }
  if (section === 'watch' && !id) {
    // The song that plays, whatever list it plays from.
    const video = url.searchParams.get('v') || ''
    if (!YOUTUBE_VIDEO.test(video)) return null
    return {
      kind: 'track',
      id: video,
      url: `https://${YOUTUBE_MUSIC}/watch?v=${video}`,
    }
  }
  if (section === 'playlist' && !id) {
    return youtubePlaylist(url.searchParams.get('list') || '')
  }
  return null
}

/**
 * What a Spotify or YouTube Music web player address shows: `{kind, id,
 * url}`, `kind` being `artist`, `album`, `track` or `playlist`; `null` for
 * anything else. `url` is the plain link Downtify takes, without language
 * prefix or tracking.
 */
export function musicPage(address) {
  let url
  try {
    url = new URL(String(address || ''))
  } catch {
    return null
  }
  if (url.protocol !== 'https:') return null
  if (url.hostname === SPOTIFY) return spotifyPage(url)
  if (url.hostname === YOUTUBE_MUSIC) return youtubeMusicPage(url)
  return null
}

/**
 * A Downtify address as typed, down to `http://host:port`, or '' when it
 * isn't a web address. "192.168.1.20:8000" gets `http://` in front; a
 * pasted page link loses its path.
 */
export function cleanAddress(address) {
  let text = String(address || '').trim()
  if (!text) return ''
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `http://${text}`
  try {
    const url = new URL(text)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''
    return url.hostname ? url.origin : ''
  } catch {
    return ''
  }
}

/**
 * The host permission that lets the extension reach *base*: its scheme and
 * host, without the port. Firefox takes no port in such a pattern (one
 * with a port is accepted there and then matches nothing), and to a
 * Chromium browser a pattern without one means every port of that host.
 */
export function originPattern(base) {
  const url = new URL(base)
  return `${url.protocol}//${url.hostname}/*`
}

/**
 * Ready-made sets of header names for the settings page: what a known
 * proxy with its own sign-in takes a key in. `label` is the product's (or
 * the header's) name, the same in every language. Pangolin's are the
 * defaults of its shareable links, which a deployment can rename;
 * Cloudflare Access takes a service token in these two; `Authorization`
 * is what HTTP basic sign-in ("Basic …") and bearer tokens travel in.
 */
export const HEADER_PRESETS = [
  {
    id: 'pangolin',
    label: 'Pangolin',
    names: ['P-Access-Token-Id', 'P-Access-Token'],
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare Access',
    names: ['CF-Access-Client-Id', 'CF-Access-Client-Secret'],
  },
  {
    id: 'authorization',
    label: 'Authorization',
    names: ['Authorization'],
  },
]

// Headers a browser sets itself and silently leaves out when an extension
// asks for them, and Content-Type, which the requests set themselves.
const RESERVED_HEADERS = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'connection',
  'content-length',
  'content-type',
  'cookie',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'referer',
  'set-cookie',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'via',
])
const RESERVED_PREFIXES = ['proxy-', 'sec-']
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
const HEADER_VALUE = /^[\t\x20-\x7e\x80-\xff]+$/

function headerProblem(name, value) {
  const lower = name.toLowerCase()
  if (!HEADER_NAME.test(name)) {
    return name ? ['headerBadName', name] : ['headerNoName']
  }
  if (
    RESERVED_HEADERS.has(lower) ||
    RESERVED_PREFIXES.some((prefix) => lower.startsWith(prefix))
  ) {
    return ['headerReserved', name]
  }
  if (!value) return ['headerNoValue', name]
  if (!HEADER_VALUE.test(value)) return ['headerBadValue', name]
  return null
}

/**
 * The extra headers as typed on the settings page, checked: `{headers,
 * problem}`. `headers` is the rows to save, trimmed and without the empty
 * ones. `problem` is null when all can be used; else it names what is
 * wrong with the first row that can't, as a message key and its values
 * (say it with `t(...problem)`), and `headers` is then empty.
 */
export function checkHeaders(rows) {
  const headers = []
  const seen = new Set()
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = String(row?.name ?? '').trim()
    const value = String(row?.value ?? '').trim()
    if (!name && !value) continue
    let problem = headerProblem(name, value)
    if (!problem && seen.has(name.toLowerCase())) {
      problem = ['headerTwice', name]
    }
    if (problem) return { headers: [], problem }
    seen.add(name.toLowerCase())
    headers.push({ name, value })
  }
  return { headers, problem: null }
}

/**
 * *rows* with a preset's headers added: an empty row for each of its
 * names that isn't there yet.
 */
export function withPreset(rows, presetId) {
  const preset = HEADER_PRESETS.find((item) => item.id === presetId)
  if (!preset) return rows
  const there = new Set(
    rows.map((row) =>
      String(row.name || '')
        .trim()
        .toLowerCase()
    )
  )
  const kept = rows.filter((row) => row.name || row.value)
  const added = preset.names
    .filter((name) => !there.has(name.toLowerCase()))
    .map((name) => ({ name, value: '' }))
  return [...kept, ...added]
}

/**
 * The saved extra headers as `{name: value}`: what goes with every
 * request to Downtify, for a proxy with its own sign-in in front of it.
 */
export function extraHeaders(settings) {
  const { headers } = checkHeaders(settings?.headers)
  return Object.fromEntries(headers.map(({ name, value }) => [name, value]))
}

/** Where and how to reach Downtify, from the saved settings. */
export function serverFrom(settings) {
  return {
    base: cleanAddress(settings?.downtify_url),
    headers: extraHeaders(settings),
  }
}

/**
 * How the button behaves and looks, from the saved settings, with what
 * was never set (or can't be) filled in:
 *
 * - `language`: `auto` (the browser's) or a code of LANGUAGES
 * - `theme`: `auto` (the browser's or the system's), `light` or `dark`
 * - `newOnly`: follow an artist for new releases only
 * - `interval`: minutes between checks of a new watch
 * - `playlistAction`: `ask`, `download` or `watch`
 * - `confirm`: ask before a click acts
 * - `showState`: mark the button on pages Downtify already has
 */
export function preferences(settings) {
  const saved = settings || {}
  const pick = (value, known, fallback) =>
    known.includes(value) ? value : fallback
  return {
    language: pick(
      saved.language,
      LANGUAGES.map((language) => language.code),
      'auto'
    ),
    theme: pick(saved.theme, THEMES, 'auto'),
    newOnly: saved.follow_new_only === true,
    interval: pick(
      saved.follow_interval,
      WATCH_INTERVALS,
      FOLLOW_INTERVAL_MINUTES
    ),
    playlistAction: pick(saved.playlist_action, PLAYLIST_ACTIONS, 'ask'),
    confirm: saved.confirm === true,
    showState: saved.show_state === true,
  }
}

/**
 * *text* with *values* in place of `$1`, `$2`… and `$$` as a dollar sign:
 * what a browser does with a message, for a language chosen in the
 * settings (see i18n.js).
 */
export function fill(text, values = []) {
  return String(text).replace(/\$(\$|[1-9])/g, (_, what) =>
    what === '$' ? '$' : String(values[Number(what) - 1] ?? '')
  )
}

/**
 * The rule that takes the `Origin` header off this extension's own
 * requests to Downtify.
 *
 * Downtify lets a signed-in browser change things only from its own
 * pages: it refuses a request whose `Origin` is another site's, and a
 * browser stamps `chrome-extension://…` (Firefox: `moz-extension://…`)
 * on everything an extension posts. Without the header, Downtify treats
 * the request like one from an app. The rule covers this extension's
 * requests to this one address and nothing else. *extensionHost* is the
 * host of the extension's own pages: its id in Chromium browsers, a
 * random id of the installation in Firefox.
 */
export function headerRule(base, extensionHost) {
  return {
    id: HEADER_RULE_ID,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [{ header: 'origin', operation: 'remove' }],
    },
    condition: {
      urlFilter: `|${base}/`,
      initiatorDomains: [extensionHost],
      resourceTypes: ['xmlhttprequest'],
    },
  }
}

// ── What a click does ───────────────────────────────────────────────────

/**
 * What the button does for *page*: `follow` (an artist), `download` (an
 * album, a song, or a playlist once), `watch` (a playlist, kept up to
 * date) or `choose` (a playlist, and the settings say to ask which).
 */
export function actionFor(page, prefs) {
  if (page.kind === 'artist') return 'follow'
  if (page.kind !== 'playlist') return 'download'
  return prefs.playlistAction === 'ask' ? 'choose' : prefs.playlistAction
}

/**
 * The body of `POST /api/monitor/playlists`: an artist followed, or a
 * playlist watched. "New releases only" means something for an artist
 * alone.
 */
export function followBody(page, prefs) {
  const body = { url: page.url, interval_minutes: prefs.interval }
  if (page.kind === 'artist') body.new_only = prefs.newOnly
  return body
}

/**
 * The body of `POST /api/download/batch` for the songs of *page*, as the
 * web page's "Download" on a pasted link sends it. An album's or a single
 * song's are left out by the server when the library has them. A
 * playlist's songs carry its link, which gives it its folder and list
 * file; there the server sorts out itself what it already has, so that
 * the list stays whole.
 */
export function batchBody(tracks, page) {
  const playlist = page?.kind === 'playlist' ? page.url : ''
  const songs = tracks.map((song, index) => ({
    ...song,
    ...(playlist ? { downtify_playlist_url: playlist } : {}),
    downtify_track_order: index,
  }))
  if (playlist) return { songs, playlist_url: playlist }
  return {
    songs,
    playlist_url: '',
    generate_m3u: false,
    skip_if_in_library: true,
  }
}

/** What the popup needs of a watch row Downtify sent. */
export function slimWatch(row) {
  if (!row || typeof row !== 'object' || !Number.isInteger(row.id)) return null
  return {
    id: row.id,
    kind: row.kind === 'artist' ? 'artist' : 'playlist',
    name: String(row.name || ''),
    interval: Number(row.interval_minutes) || FOLLOW_INTERVAL_MINUTES,
    newOnly: row.new_only === true,
  }
}

/** A name as Downtify's own pages compare names: trimmed, no upper case. */
function fold(text) {
  return String(text || '')
    .trim()
    .toLocaleLowerCase()
}

/**
 * Who an artist is to Downtify, from what it answered about their page
 * (`GET /api/artists/top_songs/url`): `{channel, name}`, or `null` when
 * that names no one. `channel` is the YouTube Music channel of that page
 * and empty for a Spotify page, where Downtify can only give the name.
 */
export function artistOf(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const id = String(data.artist_id || '')
  const channel =
    data.source === 'youtube' && YOUTUBE_CHANNEL.test(id) ? id : ''
  const name = String(data.name || '').trim()
  return channel || name ? { channel, name } : null
}

/**
 * Whether Downtify has to say who the artist of *page* is before they
 * can be looked for among *watches* (see `watchFor`): for any artist
 * page, but not while no artist is followed.
 */
export function needsArtist(page, watches) {
  if (page.kind !== 'artist') return false
  return (Array.isArray(watches) ? watches : []).some(
    (row) => row && row.kind === 'artist'
  )
}

/**
 * Whether *watches* are those of more than one user: an admin is sent
 * everyone's, and only their own are theirs to change.
 */
export function severalOwners(watches) {
  const rows = (Array.isArray(watches) ? watches : []).filter(Boolean)
  return new Set(rows.map((row) => row.user_id)).size > 1
}

/**
 * The watch among Downtify's *watches* that is for *page*, or `null`.
 *
 * A watch is kept under the playlist's id or, for an artist, a YouTube
 * Music channel id, and remembers the link it was added with. So a
 * playlist, and an artist on the page they were followed from or their
 * channel's own, is found by what the page itself says.
 *
 * An artist's other pages say nothing the watch has: their Spotify page,
 * the one under their handle, and that of another channel, of which
 * YouTube Music has more than one for many artists. For those, pass who
 * Downtify says the *artist* is (see `artistOf`). The channel settles it,
 * and failing that the name does, as in Downtify's own pages
 * (`findWatch` in the frontend's watchMatch.js). A namesake of a
 * followed artist therefore counts as followed, there as here.
 */
export function watchFor(page, watches, artist = null) {
  if (page.kind !== 'artist' && page.kind !== 'playlist') return null
  const rows = (Array.isArray(watches) ? watches : []).filter(
    (row) => row && row.kind === page.kind
  )
  for (const row of rows) {
    const added = musicPage(row.url)
    if (
      row.spotify_id === page.id ||
      (added && added.kind === page.kind && added.id === page.id)
    ) {
      return slimWatch(row)
    }
  }
  if (page.kind !== 'artist' || !artist) return null
  const name = fold(artist.name)
  return slimWatch(
    (artist.channel && rows.find((row) => row.spotify_id === artist.channel)) ||
      (name && rows.find((row) => fold(row.name) === name))
  )
}

/**
 * How far the queue jobs *jobs* (ids from a batch) are, from the rows of
 * `GET /api/queue`: `{total, done, failed, percent, finished}`. A job
 * that is no longer in the queue was cleared from it, which only happens
 * to finished ones.
 */
export function progressOf(rows, jobs) {
  const byId = new Map()
  for (const row of Array.isArray(rows) ? rows : []) {
    const id = String(row?.song?.song_id || row?.song?.url || '')
    if (id) byId.set(id, row)
  }
  let done = 0
  let failed = 0
  let parts = 0
  for (const job of jobs) {
    const row = byId.get(String(job))
    if (!row || row.status === 'done') {
      done += 1
      parts += 100
    } else if (row.status === 'error') {
      failed += 1
      parts += 100
    } else {
      parts += Math.min(Math.max(Number(row.progress) || 0, 0), 100)
    }
  }
  const total = jobs.length
  return {
    total,
    done,
    failed,
    percent: total ? Math.floor(parts / total) : 100,
    finished: done + failed === total,
  }
}

/** The message in a Downtify error answer, or ''. */
export function errorDetail(data) {
  const detail = data && typeof data === 'object' ? data.detail : ''
  return typeof detail === 'string' ? detail.trim() : ''
}

/**
 * What went wrong, from an answer `{status, data, gate}`. `gate` means
 * something other than Downtify answered: a redirect, or a page where
 * Downtify sends JSON - a proxy asking for its own sign-in first. A
 * failure Downtify gave a reason for carries it as `detail`, in the
 * server's words.
 */
export function failure({ status, data, gate }) {
  if (gate) return { ok: false, kind: 'gate' }
  if (!status) return { ok: false, kind: 'unreachable' }
  if (status === 401) return { ok: false, kind: 'signed_out' }
  return { ok: false, kind: 'failed', status, detail: errorDetail(data) }
}

// ── What the popup shows ────────────────────────────────────────────────
//
// A view is `{tone, title, detail, action, choices}`, in the words of the
// translator *t*. `tone` is `busy`, `good`, `note` or `bad`. `action` is a
// link: `{label, href}`, `{label, options: true}` for this extension's
// settings, or `{label, help: true}` for their "What the button does".
// `choices` are buttons, `[{label, what}]`, `what` being what `actionFor`
// names.

/** The interval's label: "Every 6 hours". */
export function intervalLabel(minutes, t) {
  return WATCH_INTERVALS.includes(minutes)
    ? t(`every${minutes}`)
    : t('everyMinutes', minutes)
}

const ASK = {
  follow: ['askFollow', 'doFollow'],
  download_album: ['askAlbum', 'doDownload'],
  download_track: ['askTrack', 'doDownload'],
  download_playlist: ['askPlaylistDownload', 'doDownload'],
  watch: ['askPlaylistWatch', 'doWatch'],
}

/**
 * What the popup asks before it acts: which of the two for a playlist
 * (`what` is `choose`), or whether to go ahead at all.
 */
export function ask(page, what, t) {
  if (what === 'choose') {
    return {
      tone: 'note',
      title: t('askPlaylist'),
      detail: t('askPlaylistDetail'),
      choices: [
        { label: t('doDownload'), what: 'download' },
        { label: t('doWatch'), what: 'watch' },
      ],
    }
  }
  const [title, button] =
    ASK[what === 'download' ? `download_${page.kind}` : what]
  return {
    tone: 'note',
    title: t(title),
    choices: [{ label: t(button), what }],
  }
}

const WORKING = {
  follow: 'workingArtist',
  watch: 'workingWatch',
  download_album: 'workingAlbum',
  download_track: 'workingTrack',
  download_playlist: 'workingPlaylist',
}

/** What the popup shows while Downtify works on *page*. */
export function working(page, what, t) {
  const key = WORKING[what === 'download' ? `download_${page.kind}` : what]
  return { tone: 'busy', title: t(key) }
}

const UNNAMED = {
  album: 'thisAlbum',
  track: 'thisSong',
  playlist: 'thisPlaylist',
}

function queued(result, base, t) {
  const name = result.name || t(UNNAMED[result.what] || 'thisAlbum')
  if (!result.queued) {
    return {
      tone: 'note',
      title: t('inLibraryTitle', name),
      detail: t('inLibraryDetail'),
    }
  }
  // Counts stand after a colon, each on its own line: no language needs
  // a plural form for that.
  const counts = []
  if (result.what !== 'track') counts.push(t('queuedCount', result.queued))
  if (result.owned) counts.push(t('ownedCount', result.owned))
  return {
    tone: 'good',
    title: result.artist
      ? t('downloadingTitleBy', name, result.artist)
      : t('downloadingTitle', name),
    detail: counts.join('\n'),
    action: { label: t('openQueue'), href: `${base}/queue` },
  }
}

/** What the popup shows for a result (see downtify.js for the kinds). */
export function describe(result, base, t) {
  const settings = { label: t('settings'), options: true }
  const artists = { label: t('openWatches'), href: `${base}/monitor/artists` }
  const playlists = {
    label: t('openWatches'),
    href: `${base}/monitor/playlists`,
  }
  switch (result?.kind) {
    case 'followed':
      return {
        tone: 'good',
        title: result.name
          ? t('followedTitle', result.name)
          : t('followedTitleNoName'),
        detail: t('followedDetail'),
        action: artists,
      }
    case 'already_following':
      return {
        tone: 'note',
        title: result.name
          ? t('alreadyFollowingName', result.name)
          : t('alreadyFollowingTitle'),
        detail: t('alreadyFollowingDetail'),
        action: artists,
      }
    case 'watching':
      return {
        tone: 'good',
        title: result.name
          ? t('watchingTitle', result.name)
          : t('watchingTitleNoName'),
        detail: t('watchingDetail'),
        action: playlists,
      }
    case 'already_watching':
      return {
        tone: 'note',
        title: result.name
          ? t('alreadyWatchingName', result.name)
          : t('alreadyWatchingTitle'),
        detail: t('alreadyWatchingDetail'),
        action: playlists,
      }
    case 'unfollowed':
      return {
        tone: 'note',
        title: result.name
          ? t('unfollowedTitle', result.name)
          : t('unfollowedTitleNoName'),
        detail: t('unfollowedDetail'),
        choices: [{ label: t('followAgain'), what: 'follow' }],
      }
    case 'unwatched':
      return {
        tone: 'note',
        title: result.name
          ? t('unwatchedTitle', result.name)
          : t('unwatchedTitleNoName'),
        detail: t('unfollowedDetail'),
        choices: [{ label: t('watchAgain'), what: 'watch' }],
      }
    case 'queued':
      return queued(result, base, t)
    case 'no_songs':
      return { tone: 'bad', title: t('failedTitle'), detail: t('noSongs') }
    case 'unreachable':
      return {
        tone: 'bad',
        title: t('unreachableTitle'),
        detail: t('unreachableDetail', base),
        action: settings,
      }
    case 'gate':
      return {
        tone: 'bad',
        title: t('gateTitle'),
        detail: t('gateDetail'),
        action: settings,
      }
    case 'signed_out':
      return {
        tone: 'bad',
        title: t('signedOutTitle'),
        detail: t('signedOutDetail'),
        action: { label: t('openDowntify'), href: base },
      }
    default:
      return {
        tone: 'bad',
        title: t('failedTitle'),
        detail:
          result?.detail ||
          (result?.status
            ? t('failedStatus', result.status)
            : t('failedNoReason')),
      }
  }
}

/**
 * The popup's lines under a download that is under way, from
 * `progressOf`: `{title, detail, tone}`. The title changes once
 * everything is through.
 */
export function describeProgress(progress, result, t) {
  const lines = [t('progressLine', progress.done, progress.total)]
  if (progress.failed) lines.push(t('progressFailed', progress.failed))
  if (result.owned) lines.push(t('ownedCount', result.owned))
  const name = result.name || t(UNNAMED[result.what] || 'thisAlbum')
  let title = result.artist
    ? t('downloadingTitleBy', name, result.artist)
    : t('downloadingTitle', name)
  if (progress.finished) {
    title = result.artist
      ? t('downloadedTitleBy', name, result.artist)
      : t('downloadedTitle', name)
  }
  return {
    title,
    detail: lines.join('\n'),
    tone: progress.finished && progress.failed ? 'note' : 'good',
  }
}

/**
 * What the button's mark says on a page Downtify already has: the
 * tooltip's message for a state `knownState` gave (downtify.js).
 */
export function stateTitle(state, t) {
  switch (state) {
    case 'following':
      return t('stateFollowing')
    case 'watching':
      return t('stateWatching')
    case 'in_library':
      return t('stateInLibrary')
    default:
      return t('actionTitle')
  }
}

/**
 * What the popup shows on a page it has nothing to do for: what the
 * button is for, and a way to the longer explanation on the settings
 * page (`{label, help: true}`).
 */
export function notAMusicPage(t) {
  return {
    tone: 'note',
    title: t('notMusicTitle'),
    detail: t('notMusicDetail'),
    action: { label: t('whatItDoes'), help: true },
  }
}

/** What the popup shows before the address is set. */
export function notSetUp(t) {
  return {
    tone: 'note',
    title: t('notSetUpTitle'),
    detail: t('notSetUpDetail'),
    action: { label: t('settings'), options: true },
  }
}
