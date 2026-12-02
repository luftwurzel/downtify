import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  actionFor,
  artistOf,
  ask,
  batchBody,
  checkHeaders,
  cleanAddress,
  describe,
  describeProgress,
  extraHeaders,
  failure,
  fill,
  followBody,
  HEADER_PRESETS,
  headerRule,
  intervalLabel,
  musicPage,
  needsArtist,
  notAMusicPage,
  notSetUp,
  originPattern,
  preferences,
  progressOf,
  serverFrom,
  severalOwners,
  slimWatch,
  stateTitle,
  WATCH_INTERVALS,
  watchFor,
  withPreset,
  working,
} from '../lib.js'
import { translator } from './messages.js'

// The English texts, as the browser would give them.
const t = translator('en')

const ARTIST = '6XyY86QOPPrYVGvF9ch6wz'
const ALBUM = '4Gfnly5CzMJQqkUFfoHaP3'
const CHANNEL = 'UC9lueRypS3Y8yab0QJWfKeA'
const BROWSE = 'MPREb_4pL8gzRtw1p'
const ALBUM_LIST = 'OLAK5uy_kS5ohPbfKZuoWVhN2SAPsuVvdZZ-mQpcM'
const TRACK = '11dFghVXANMlKmJXsNCbNl'
const PLAYLIST = '37i9dQZF1DXcBWIGoYBM5M'
const LIST = 'PLrAXtmErZgOeiKm4sgNOknGvNjby9efdf'
const CURATED = 'RDCLAK5uy_kmPRjHDECIcuVwnKsx2Ng7fyNgFKWNJFs'
const BASE = 'http://192.168.1.20:8000'
// What the settings give while nothing was chosen.
const DEFAULTS = preferences({})

test('a Spotify artist page is the artist, whatever the language or sub-page', () => {
  const want = {
    kind: 'artist',
    id: ARTIST,
    url: `https://open.spotify.com/artist/${ARTIST}`,
  }
  for (const address of [
    `https://open.spotify.com/artist/${ARTIST}`,
    `https://open.spotify.com/artist/${ARTIST}?si=abc123`,
    `https://open.spotify.com/intl-de/artist/${ARTIST}`,
    `https://open.spotify.com/intl-pt-br/artist/${ARTIST}/`,
    `https://open.spotify.com/artist/${ARTIST}/discography/all`,
  ]) {
    assert.deepEqual(musicPage(address), want, address)
  }
})

test('a Spotify album page is the album', () => {
  assert.deepEqual(
    musicPage(
      `https://open.spotify.com/intl-de/album/${ALBUM}?highlight=spotify:track:1`
    ),
    { kind: 'album', id: ALBUM, url: `https://open.spotify.com/album/${ALBUM}` }
  )
})

test('a YouTube Music channel page is the artist', () => {
  const want = {
    kind: 'artist',
    id: CHANNEL,
    url: `https://music.youtube.com/channel/${CHANNEL}`,
  }
  for (const address of [
    `https://music.youtube.com/channel/${CHANNEL}`,
    `https://music.youtube.com/channel/${CHANNEL}?si=abc`,
    `https://music.youtube.com/channel/${CHANNEL}/`,
  ]) {
    assert.deepEqual(musicPage(address), want, address)
  }
})

test('a YouTube Music page under an @handle is the artist', () => {
  const want = {
    kind: 'artist',
    id: '@haematom',
    url: 'https://music.youtube.com/@haematom',
  }
  for (const address of [
    'https://music.youtube.com/@haematom',
    'https://music.youtube.com/@haematom/',
    'https://music.youtube.com/@haematom?si=abc',
    'https://music.youtube.com/@haematom/releases',
  ]) {
    assert.deepEqual(musicPage(address), want, address)
  }
  // A handle is the same in any case, so its id is in lower case. The
  // link keeps the handle as the page spells it.
  assert.deepEqual(musicPage('https://music.youtube.com/@Haematom'), {
    kind: 'artist',
    id: '@haematom',
    url: 'https://music.youtube.com/@Haematom',
  })
  // One in another script arrives percent-encoded and is sent on that way.
  assert.deepEqual(musicPage('https://music.youtube.com/@t%C3%BDr'), {
    kind: 'artist',
    id: '@týr',
    url: 'https://music.youtube.com/@t%C3%BDr',
  })
  for (const address of [
    'https://music.youtube.com/@',
    // Downtify reads a handle up to an "&", so one with it is not sent.
    'https://music.youtube.com/@a&b',
    'https://music.youtube.com/@%E0%A4%A',
    'https://open.spotify.com/@haematom',
  ]) {
    assert.equal(musicPage(address), null, address)
  }
})

test('a YouTube Music album page is the album, in both of its forms', () => {
  assert.deepEqual(musicPage(`https://music.youtube.com/browse/${BROWSE}`), {
    kind: 'album',
    id: BROWSE,
    url: `https://music.youtube.com/browse/${BROWSE}`,
  })
  assert.deepEqual(
    musicPage(`https://music.youtube.com/playlist?list=${ALBUM_LIST}&si=abc`),
    {
      kind: 'album',
      id: ALBUM_LIST,
      url: `https://music.youtube.com/playlist?list=${ALBUM_LIST}`,
    }
  )
})

test('a song page is the song, on both sites', () => {
  assert.deepEqual(
    musicPage(`https://open.spotify.com/intl-de/track/${TRACK}?si=abc`),
    { kind: 'track', id: TRACK, url: `https://open.spotify.com/track/${TRACK}` }
  )
  // The player of YouTube Music: the song that plays, whatever list it
  // plays from.
  const want = {
    kind: 'track',
    id: 'dQw4w9WgXcQ',
    url: 'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
  }
  for (const address of [
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    `https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=${ALBUM_LIST}`,
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVMdQw4w9WgXcQ&si=x',
  ]) {
    assert.deepEqual(musicPage(address), want, address)
  }
})

test('a playlist page is the playlist, on both sites', () => {
  assert.deepEqual(
    musicPage(`https://open.spotify.com/playlist/${PLAYLIST}?si=abc`),
    {
      kind: 'playlist',
      id: PLAYLIST,
      url: `https://open.spotify.com/playlist/${PLAYLIST}`,
    }
  )
  const want = {
    kind: 'playlist',
    id: LIST,
    url: `https://music.youtube.com/playlist?list=${LIST}`,
  }
  for (const address of [
    `https://music.youtube.com/playlist?list=${LIST}`,
    `https://music.youtube.com/playlist?list=${LIST}&si=abc`,
    `https://music.youtube.com/browse/VL${LIST}`,
  ]) {
    assert.deepEqual(musicPage(address), want, address)
  }
  // One of YouTube Music's own playlists, whose id looks like a radio's.
  assert.equal(
    musicPage(`https://music.youtube.com/playlist?list=${CURATED}`).kind,
    'playlist'
  )
})

test('other pages are nothing to act on', () => {
  for (const address of [
    '',
    undefined,
    'not an address',
    'https://open.spotify.com/',
    'https://open.spotify.com/search/tyr',
    `https://open.spotify.com/show/${ALBUM}`,
    `https://open.spotify.com/episode/${ALBUM}`,
    `https://open.spotify.com/user/${ALBUM}`,
    'https://open.spotify.com/artist/too-short',
    `https://open.spotify.com/artist/${ARTIST}x`,
    `http://open.spotify.com/artist/${ARTIST}`,
    `https://example.com/artist/${ARTIST}`,
    `https://open.spotify.com.example.com/artist/${ARTIST}`,
    `chrome://extensions/`,
    'https://music.youtube.com/',
    'https://music.youtube.com/watch',
    'https://music.youtube.com/watch?v=',
    // An endless radio mix, a library page, a list with no id.
    'https://music.youtube.com/playlist?list=RDAMVMdQw4w9WgXcQ',
    'https://music.youtube.com/browse/VLRDAMVMdQw4w9WgXcQ',
    'https://music.youtube.com/playlist',
    'https://music.youtube.com/browse/FEmusic_liked_albums',
    'https://music.youtube.com/channel/not-a-channel',
    // The same channel on plain YouTube is a video channel, not an artist page.
    `https://www.youtube.com/channel/${CHANNEL}`,
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    `http://music.youtube.com/channel/${CHANNEL}`,
  ]) {
    assert.equal(musicPage(address), null, String(address))
  }
})

test('an address is cut down to scheme, host and port', () => {
  assert.equal(cleanAddress('192.168.1.20:8000'), BASE)
  assert.equal(cleanAddress(` ${BASE}/ `), BASE)
  assert.equal(cleanAddress(`${BASE}/monitor/artists?x=1`), BASE)
  assert.equal(cleanAddress('localhost:8000'), 'http://localhost:8000')
  assert.equal(
    cleanAddress('https://music.example.com/'),
    'https://music.example.com'
  )
})

test('what is not a web address is refused', () => {
  for (const address of ['', '   ', null, 'ftp://host/x', 'http://', '::']) {
    assert.equal(cleanAddress(address), '', String(address))
  }
})

test('the permission asked for is that one host, without a port', () => {
  // Firefox takes no port in a host permission.
  assert.equal(originPattern(BASE), 'http://192.168.1.20/*')
  assert.equal(
    originPattern('https://music.example.com'),
    'https://music.example.com/*'
  )
  assert.equal(originPattern('http://localhost:8000'), 'http://localhost/*')
  assert.equal(originPattern('http://[::1]:8000'), 'http://[::1]/*')
})

test('the header rule covers only our own requests to that address', () => {
  const rule = headerRule(BASE, 'abcdefghijklmnopabcdefghijklmnop')
  assert.deepEqual(rule.action, {
    type: 'modifyHeaders',
    requestHeaders: [{ header: 'origin', operation: 'remove' }],
  })
  assert.deepEqual(rule.condition, {
    urlFilter: `|${BASE}/`,
    initiatorDomains: ['abcdefghijklmnopabcdefghijklmnop'],
    resourceTypes: ['xmlhttprequest'],
  })
})

test('the settings fill in what was never chosen, and drop nonsense', () => {
  assert.deepEqual(DEFAULTS, {
    language: 'auto',
    theme: 'auto',
    newOnly: false,
    interval: 360,
    playlistAction: 'ask',
    confirm: false,
    showState: false,
  })
  assert.deepEqual(preferences(undefined), DEFAULTS)
  assert.deepEqual(
    preferences({
      language: 'pt-BR',
      theme: 'dark',
      follow_new_only: true,
      follow_interval: 1440,
      playlist_action: 'watch',
      confirm: true,
      show_state: true,
    }),
    {
      language: 'pt-BR',
      theme: 'dark',
      newOnly: true,
      interval: 1440,
      playlistAction: 'watch',
      confirm: true,
      showState: true,
    }
  )
  assert.deepEqual(
    preferences({
      language: 'tlh',
      theme: 'pink',
      follow_new_only: 'yes',
      follow_interval: 7,
      playlist_action: 'delete',
      confirm: 1,
      show_state: 'on',
    }),
    DEFAULTS
  )
})

test('a text takes its values like a browser fills them in', () => {
  assert.equal(fill('Following $1', ['Týr']), 'Following Týr')
  assert.equal(fill('$2 before $1', ['a', 'b']), 'b before a')
  assert.equal(fill('$1 costs $$5', ['It']), 'It costs $5')
  assert.equal(fill('$1 and $2', ['only']), 'only and ')
  // What is filled in is not read again.
  assert.equal(fill('Following $1', ['A$AP $1']), 'Following A$AP $1')
  assert.equal(fill('Songs done: $1 of $2', [3, 12]), 'Songs done: 3 of 12')
  assert.equal(fill('No values'), 'No values')
})

test('the page decides what a click does', () => {
  assert.equal(actionFor({ kind: 'artist' }, DEFAULTS), 'follow')
  assert.equal(actionFor({ kind: 'album' }, DEFAULTS), 'download')
  assert.equal(actionFor({ kind: 'track' }, DEFAULTS), 'download')
  // A playlist can be had two ways: asked, unless the settings say which.
  assert.equal(actionFor({ kind: 'playlist' }, DEFAULTS), 'choose')
  for (const playlistAction of ['download', 'watch']) {
    assert.equal(
      actionFor({ kind: 'playlist' }, { ...DEFAULTS, playlistAction }),
      playlistAction
    )
    assert.equal(
      actionFor({ kind: 'artist' }, { ...DEFAULTS, playlistAction }),
      'follow'
    )
  }
})

test('a follow is asked for like the web page does', () => {
  const artist = { kind: 'artist', url: 'https://open.spotify.com/artist/x' }
  assert.deepEqual(followBody(artist, DEFAULTS), {
    url: 'https://open.spotify.com/artist/x',
    interval_minutes: 360,
    new_only: false,
  })
  assert.deepEqual(
    followBody(artist, { ...DEFAULTS, newOnly: true, interval: 1440 }),
    {
      url: 'https://open.spotify.com/artist/x',
      interval_minutes: 1440,
      new_only: true,
    }
  )
  // "New releases only" means nothing for a playlist.
  assert.deepEqual(
    followBody(
      { kind: 'playlist', url: 'https://open.spotify.com/playlist/y' },
      { ...DEFAULTS, newOnly: true, interval: 60 }
    ),
    { url: 'https://open.spotify.com/playlist/y', interval_minutes: 60 }
  )
})

test('an album is sent in order, leaving out what the library has', () => {
  const tracks = [{ song_id: 'a' }, { song_id: 'b' }]
  const want = {
    songs: [
      { song_id: 'a', downtify_track_order: 0 },
      { song_id: 'b', downtify_track_order: 1 },
    ],
    playlist_url: '',
    generate_m3u: false,
    skip_if_in_library: true,
  }
  assert.deepEqual(batchBody(tracks, { kind: 'album', url: 'x' }), want)
  assert.deepEqual(batchBody(tracks, { kind: 'track', url: 'x' }), want)
  assert.deepEqual(tracks, [{ song_id: 'a' }, { song_id: 'b' }])
})

test('a playlist is sent as a playlist, so it gets its folder and list', () => {
  const url = `https://open.spotify.com/playlist/${PLAYLIST}`
  assert.deepEqual(
    batchBody([{ song_id: 'a' }, { song_id: 'b' }], { kind: 'playlist', url }),
    {
      songs: [
        { song_id: 'a', downtify_playlist_url: url, downtify_track_order: 0 },
        { song_id: 'b', downtify_playlist_url: url, downtify_track_order: 1 },
      ],
      playlist_url: url,
    }
  )
})

test('an artist followed by an @handle link is found on that page', () => {
  const row = {
    id: 9,
    kind: 'artist',
    spotify_id: CHANNEL,
    name: 'Hämatom',
    url: 'https://music.youtube.com/@Haematom',
    interval_minutes: 360,
  }
  const page = musicPage('https://music.youtube.com/@haematom')
  assert.equal(watchFor(page, [row]).id, 9)
  // Followed by the channel's link, the page under the handle has
  // nothing in common with the watch: only Downtify knows they are one.
  const byChannel = {
    ...row,
    url: `https://music.youtube.com/channel/${CHANNEL}`,
  }
  assert.equal(watchFor(page, [byChannel]), null)
})

// Downtify keeps an artist under a YouTube Music channel, also one
// followed from Spotify, and YouTube Music has more than one channel for
// many artists: the one a search finds, and the one their handle leads to.
// So on a page that is not the one they were followed from, only Downtify
// can say who the artist is: the channel, and failing that the name.
const OTHER_CHANNEL = 'UCfM3zsQsOnfWNUppiycmBuw'
const SABATON = {
  id: 7,
  kind: 'artist',
  spotify_id: CHANNEL,
  name: 'sabaton',
  url: `https://music.youtube.com/channel/${CHANNEL}`,
  interval_minutes: 360,
}
const NAMESAKE = {
  id: 8,
  kind: 'playlist',
  spotify_id: PLAYLIST,
  name: 'Sabaton',
  url: `https://open.spotify.com/playlist/${PLAYLIST}`,
  interval_minutes: 60,
}
const HANDLE_PAGE = musicPage('https://music.youtube.com/@Sabaton')
const SPOTIFY_PAGE = musicPage(
  'https://open.spotify.com/intl-de/artist/3o2dn2O0FCVsWDFSh8qxgG'
)

test('an artist is known again on their other pages by who Downtify says they are', () => {
  const rows = [NAMESAKE, SABATON]
  // By themselves these pages have nothing in common with the watch.
  assert.equal(watchFor(HANDLE_PAGE, rows), null)
  assert.equal(watchFor(SPOTIFY_PAGE, rows), null)
  // The channel settles it, whatever the names are.
  assert.equal(
    watchFor(HANDLE_PAGE, rows, { channel: CHANNEL, name: 'Other' }).id,
    7
  )
  // The handle leads to another channel of the same artist: by the name,
  // as in Downtify's own pages.
  assert.equal(
    watchFor(HANDLE_PAGE, rows, { channel: OTHER_CHANNEL, name: 'sabaton' }).id,
    7
  )
  // A Spotify artist is followed through the YouTube Music artist of the
  // same name, so the name is all there is.
  assert.equal(
    watchFor(SPOTIFY_PAGE, rows, { channel: '', name: ' SABATON ' }).id,
    7
  )
  // Someone else.
  assert.equal(
    watchFor(HANDLE_PAGE, rows, { channel: OTHER_CHANNEL, name: 'Sabato' }),
    null
  )
  assert.equal(watchFor(SPOTIFY_PAGE, rows, { channel: '', name: '' }), null)
  // The channel comes before a name.
  const twice = [{ ...SABATON, id: 9, spotify_id: 'UC-other' }, SABATON]
  assert.equal(
    watchFor(HANDLE_PAGE, twice, { channel: CHANNEL, name: 'sabaton' }).id,
    7
  )
  // A playlist is never known by a name.
  const list = musicPage(`https://open.spotify.com/playlist/${PLAYLIST}`)
  assert.equal(
    watchFor(list, [{ ...NAMESAKE, spotify_id: 'x', url: '' }], {
      channel: '',
      name: 'Sabaton',
    }),
    null
  )
})

test('Downtify is asked who an artist is only where that can tell something', () => {
  assert.equal(needsArtist(HANDLE_PAGE, [SABATON]), true)
  assert.equal(needsArtist(SPOTIFY_PAGE, [NAMESAKE, SABATON]), true)
  // Also for a channel's page: it may be the artist's other channel.
  const channel = musicPage(
    `https://music.youtube.com/channel/${OTHER_CHANNEL}`
  )
  assert.equal(needsArtist(channel, [SABATON]), true)
  // A playlist is kept under its own id.
  const list = musicPage(`https://open.spotify.com/playlist/${PLAYLIST}`)
  assert.equal(needsArtist(list, [SABATON]), false)
  // No artist is followed: there is no one to know again.
  assert.equal(needsArtist(HANDLE_PAGE, []), false)
  assert.equal(needsArtist(HANDLE_PAGE, [NAMESAKE]), false)
  assert.equal(needsArtist(HANDLE_PAGE, null), false)
})

test('who an artist is to Downtify: their channel, and their name', () => {
  assert.deepEqual(
    artistOf({ source: 'youtube', artist_id: CHANNEL, name: 'Sabaton' }),
    { channel: CHANNEL, name: 'Sabaton' }
  )
  // Spotify's own id is no channel.
  assert.deepEqual(
    artistOf({
      source: 'spotify',
      artist_id: '3o2dn2O0FCVsWDFSh8qxgG',
      name: ' Sabaton ',
    }),
    { channel: '', name: 'Sabaton' }
  )
  assert.deepEqual(artistOf({ source: 'spotify', artist_id: CHANNEL }), null)
  assert.equal(artistOf({ source: 'youtube', artist_id: 'x', name: '' }), null)
  assert.equal(artistOf({ detail: 'Not found' }), null)
  assert.equal(artistOf(null), null)
  assert.equal(artistOf([]), null)
})

test("an admin's list holds watches of several users", () => {
  assert.equal(severalOwners([SABATON, NAMESAKE]), false)
  assert.equal(
    severalOwners([
      { ...SABATON, user_id: 1 },
      { ...NAMESAKE, user_id: 1 },
    ]),
    false
  )
  assert.equal(
    severalOwners([
      { ...SABATON, user_id: 1 },
      { ...NAMESAKE, user_id: 2 },
    ]),
    true
  )
  assert.equal(severalOwners([]), false)
  assert.equal(severalOwners(null), false)
})

test('a watch is found by its id or by the link it was added with', () => {
  const rows = [
    {
      id: 3,
      kind: 'playlist',
      spotify_id: PLAYLIST,
      name: 'Today',
      url: `https://open.spotify.com/playlist/${PLAYLIST}?si=x`,
      interval_minutes: 60,
    },
    {
      // A Spotify artist is kept under a YouTube Music channel id.
      id: 4,
      kind: 'artist',
      spotify_id: CHANNEL,
      name: 'Týr',
      url: `https://open.spotify.com/intl-de/artist/${ARTIST}`,
      interval_minutes: 1440,
      new_only: true,
    },
    null,
    { id: 'x', kind: 'artist', spotify_id: 'other' },
  ]
  const page = (address) => musicPage(address)
  assert.deepEqual(
    watchFor(page(`https://open.spotify.com/artist/${ARTIST}`), rows),
    { id: 4, kind: 'artist', name: 'Týr', interval: 1440, newOnly: true }
  )
  assert.equal(
    watchFor(page(`https://music.youtube.com/channel/${CHANNEL}`), rows).id,
    4
  )
  assert.deepEqual(
    watchFor(page(`https://open.spotify.com/playlist/${PLAYLIST}`), rows),
    { id: 3, kind: 'playlist', name: 'Today', interval: 60, newOnly: false }
  )
  // An id means one thing as an artist and another as a playlist.
  assert.equal(
    watchFor({ kind: 'playlist', id: CHANNEL, url: 'x' }, rows),
    null
  )
  assert.equal(
    watchFor(page(`https://open.spotify.com/artist/${ALBUM}`), rows),
    null
  )
  assert.equal(
    watchFor(page(`https://open.spotify.com/album/${ALBUM}`), rows),
    null
  )
  for (const nothing of [undefined, null, {}, 'rows']) {
    assert.equal(
      watchFor(page(`https://open.spotify.com/artist/${ARTIST}`), nothing),
      null
    )
  }
})

test('of a watch row the popup keeps what it shows', () => {
  assert.deepEqual(
    slimWatch({ id: 9, kind: 'artist', name: 'Týr', interval_minutes: 720 }),
    { id: 9, kind: 'artist', name: 'Týr', interval: 720, newOnly: false }
  )
  assert.deepEqual(slimWatch({ id: 9 }), {
    id: 9,
    kind: 'playlist',
    name: '',
    interval: 360,
    newOnly: false,
  })
  for (const row of [null, undefined, 'x', {}, { id: '9' }]) {
    assert.equal(slimWatch(row), null, JSON.stringify(row))
  }
})

test('a download is as far as its jobs in the queue are', () => {
  const row = (id, status, progress = 0) => ({
    song: { song_id: id },
    status,
    progress,
  })
  assert.deepEqual(
    progressOf(
      [
        row('a', 'done', 100),
        row('b', 'downloading', 40),
        row('c', 'queued'),
        row('d', 'error', 30),
        row('someone-elses', 'downloading', 99),
      ],
      ['a', 'b', 'c', 'd']
    ),
    { total: 4, done: 1, failed: 1, percent: 60, finished: false }
  )
  // A job cleared from the queue was a finished one.
  assert.deepEqual(progressOf([row('b', 'done')], ['a', 'b']), {
    total: 2,
    done: 2,
    failed: 0,
    percent: 100,
    finished: true,
  })
  assert.deepEqual(progressOf([row('a', 'error')], ['a']), {
    total: 1,
    done: 0,
    failed: 1,
    percent: 100,
    finished: true,
  })
  // A song without an id is known by its link; progress stays in bounds.
  assert.deepEqual(
    progressOf(
      [{ song: { url: 'https://x/1' }, status: 'downloading', progress: 250 }],
      ['https://x/1']
    ),
    { total: 1, done: 0, failed: 0, percent: 100, finished: false }
  )
  assert.equal(progressOf('no rows', ['a']).finished, true)
  assert.deepEqual(progressOf([], []), {
    total: 0,
    done: 0,
    failed: 0,
    percent: 100,
    finished: true,
  })
})

test("every interval of Downtify's Monitor page has its words", () => {
  assert.deepEqual(
    WATCH_INTERVALS.map((minutes) => intervalLabel(minutes, t)),
    [
      'Every 15 minutes',
      'Every 30 minutes',
      'Every hour',
      'Every 3 hours',
      'Every 6 hours',
      'Every 12 hours',
      'Every day',
      'Every 3 days',
      'Every week',
      'Every 2 weeks',
      'Every month',
    ]
  )
  // A watch set to something else, by Downtify's API.
  assert.equal(intervalLabel(45, t), 'Every 45 minutes')
})

test('extra headers are kept as typed, without the empty rows', () => {
  assert.deepEqual(
    checkHeaders([
      { name: ' P-Access-Token-Id ', value: ' abc123 ' },
      { name: '', value: '  ' },
      { name: 'X-Api-Key', value: 'S3cr3t-_. with spaces' },
    ]),
    {
      headers: [
        { name: 'P-Access-Token-Id', value: 'abc123' },
        { name: 'X-Api-Key', value: 'S3cr3t-_. with spaces' },
      ],
      problem: null,
    }
  )
  for (const rows of [undefined, null, [], [{}], 'no list']) {
    assert.deepEqual(
      checkHeaders(rows),
      { headers: [], problem: null },
      JSON.stringify(rows)
    )
  }
})

test('a header that cannot be sent is named, and nothing is saved', () => {
  // What is wrong, as the settings page says it.
  const problem = (name, value) => {
    const checked = checkHeaders([
      { name: 'X-Fine', value: 'yes' },
      { name, value },
    ])
    assert.deepEqual(checked.headers, [], name)
    return t(...checked.problem)
  }
  assert.equal(problem('', 'secret'), 'A header needs a name.')
  assert.match(problem('My Header', 'x'), /^"My Header" is not a header name/)
  assert.match(problem('Schlüssel', 'x'), /not a header name/)
  assert.match(problem('X-Key:', 'x'), /not a header name/)
  assert.equal(problem('X-Key', ''), 'Give X-Key a value, or remove it.')
  // What would smuggle in a second header, or what a header can't carry.
  assert.match(problem('X-Key', 'geheim\nX-Other: y'), /can't carry/)
  assert.match(problem('X-Key', 'snow ☃'), /can't carry/)
  // The browser's own headers, and the two this extension relies on.
  for (const name of [
    'Cookie',
    'origin',
    'Referer',
    'Host',
    'Sec-Fetch-Site',
  ]) {
    assert.match(problem(name, 'x'), /set by the browser itself/, name)
  }
  assert.match(problem('Content-Type', 'text/plain'), /set by the browser/)
  assert.equal(problem('x-fine', 'again'), 'x-fine is there twice.')
  // The problem itself is a message key and what goes into it.
  assert.deepEqual(checkHeaders([{ name: 'Cookie', value: 'x' }]).problem, [
    'headerReserved',
    'Cookie',
  ])
})

test("a preset adds its headers' names, for you to fill in", () => {
  const pangolin = HEADER_PRESETS.find((preset) => preset.id === 'pangolin')
  assert.deepEqual(pangolin.names, ['P-Access-Token-Id', 'P-Access-Token'])
  assert.equal(t('presetButton', pangolin.label), 'Preset: Pangolin')
  assert.deepEqual(withPreset([], 'pangolin'), [
    { name: 'P-Access-Token-Id', value: '' },
    { name: 'P-Access-Token', value: '' },
  ])
  // What is there stays, a blank row goes, and nothing is added twice.
  const rows = [
    { name: 'X-Mine', value: '1' },
    { name: '', value: '' },
    { name: 'p-access-token', value: 'kept' },
  ]
  assert.deepEqual(withPreset(rows, 'pangolin'), [
    { name: 'X-Mine', value: '1' },
    { name: 'p-access-token', value: 'kept' },
    { name: 'P-Access-Token-Id', value: '' },
  ])
  assert.equal(rows.length, 3)
  assert.equal(withPreset(rows, 'no such preset'), rows)
  assert.deepEqual(
    HEADER_PRESETS.map((preset) => preset.label),
    ['Pangolin', 'Cloudflare Access', 'Authorization']
  )
  assert.deepEqual(withPreset([], 'cloudflare'), [
    { name: 'CF-Access-Client-Id', value: '' },
    { name: 'CF-Access-Client-Secret', value: '' },
  ])
  assert.deepEqual(withPreset([], 'authorization'), [
    { name: 'Authorization', value: '' },
  ])
  // Every preset is made of names that may be sent.
  for (const preset of HEADER_PRESETS) {
    const filled = withPreset([], preset.id).map((row) => ({
      ...row,
      value: 'x',
    }))
    assert.equal(checkHeaders(filled).problem, null, preset.id)
  }
})

test('the saved headers go out as they are, or not at all', () => {
  assert.deepEqual(
    extraHeaders({
      headers: [
        { name: 'P-Access-Token-Id', value: 'id' },
        { name: 'X-Api-Key', value: 'key' },
      ],
    }),
    { 'P-Access-Token-Id': 'id', 'X-Api-Key': 'key' }
  )
  for (const settings of [
    undefined,
    {},
    { headers: [] },
    { headers: 'nonsense' },
    // One header that can't be sent would make every request fail.
    {
      headers: [
        { name: 'X-Ok', value: '1' },
        { name: 'Cookie', value: 'x' },
      ],
    },
  ]) {
    assert.deepEqual(extraHeaders(settings), {}, JSON.stringify(settings))
  }
})

test('the saved settings say where and how to reach Downtify', () => {
  assert.deepEqual(serverFrom({ downtify_url: `${BASE}/` }), {
    base: BASE,
    headers: {},
  })
  assert.deepEqual(
    serverFrom({
      downtify_url: 'https://music.example.com',
      headers: [
        { name: 'P-Access-Token-Id', value: 'id' },
        { name: 'P-Access-Token', value: 'token' },
      ],
    }),
    {
      base: 'https://music.example.com',
      headers: { 'P-Access-Token-Id': 'id', 'P-Access-Token': 'token' },
    }
  )
  assert.deepEqual(serverFrom(undefined), { base: '', headers: {} })
})

test('failures are told apart', () => {
  const answer = (status, data, gate = false) => ({ status, data, gate })
  assert.deepEqual(failure(answer(0, null)), { ok: false, kind: 'unreachable' })
  assert.deepEqual(failure(answer(401, { detail: 'Sign in required' })), {
    ok: false,
    kind: 'signed_out',
  })
  assert.deepEqual(failure(answer(403, { detail: 'This needs an admin' })), {
    ok: false,
    kind: 'failed',
    status: 403,
    detail: 'This needs an admin',
  })
  // FastAPI's validation errors carry a list, not a sentence.
  assert.deepEqual(failure(answer(422, { detail: [{ msg: 'x' }] })), {
    ok: false,
    kind: 'failed',
    status: 422,
    detail: '',
  })
  assert.equal(failure(answer(500, null)).detail, '')
  // Someone else answered: a proxy's sign-in page or redirect.
  assert.deepEqual(failure(answer(0, null, true)), { ok: false, kind: 'gate' })
  assert.deepEqual(failure(answer(200, null, true)), {
    ok: false,
    kind: 'gate',
  })
})

test('the popup says what is happening', () => {
  assert.deepEqual(working({ kind: 'artist' }, 'follow', t), {
    tone: 'busy',
    title: 'Following this artist…',
  })
  const titles = [
    [{ kind: 'album' }, 'download', 'Sending this album to Downtify…'],
    [{ kind: 'track' }, 'download', 'Sending this song to Downtify…'],
    [{ kind: 'playlist' }, 'download', 'Sending this playlist to Downtify…'],
    [{ kind: 'playlist' }, 'watch', 'Having Downtify watch this playlist…'],
  ]
  for (const [page, what, title] of titles) {
    assert.equal(working(page, what, t).title, title)
  }
})

test('before it acts, the popup can ask', () => {
  assert.deepEqual(ask({ kind: 'playlist' }, 'choose', t), {
    tone: 'note',
    title: 'Download or watch this playlist?',
    detail:
      'Download gets its songs once. Watch gets them too, and later the ones that are added.',
    choices: [
      { label: 'Download', what: 'download' },
      { label: 'Watch', what: 'watch' },
    ],
  })
  const asked = [
    [{ kind: 'artist' }, 'follow', 'Follow this artist?', 'Follow'],
    [{ kind: 'album' }, 'download', 'Download this album?', 'Download'],
    [{ kind: 'track' }, 'download', 'Download this song?', 'Download'],
    [{ kind: 'playlist' }, 'download', 'Download this playlist?', 'Download'],
    [{ kind: 'playlist' }, 'watch', 'Watch this playlist?', 'Watch'],
  ]
  for (const [page, what, title, label] of asked) {
    assert.deepEqual(ask(page, what, t), {
      tone: 'note',
      title,
      choices: [{ label, what }],
    })
  }
})

test('a follow is reported with a way to the watches', () => {
  const view = describe({ ok: true, kind: 'followed', name: 'Týr' }, BASE, t)
  assert.equal(view.tone, 'good')
  assert.equal(view.title, 'Following Týr')
  assert.deepEqual(view.action, {
    label: 'Open Monitor',
    href: `${BASE}/monitor/artists`,
  })
  // A name with a dollar sign in it is no placeholder.
  assert.equal(
    describe({ ok: true, kind: 'followed', name: 'A$AP $1' }, BASE, t).title,
    'Following A$AP $1'
  )
  assert.equal(
    describe({ ok: true, kind: 'followed', name: '' }, BASE, t).title,
    'Following this artist'
  )
  const again = describe({ ok: true, kind: 'already_following' }, BASE, t)
  assert.equal(again.tone, 'note')
  assert.equal(again.title, 'Already following this artist')
  assert.equal(
    describe({ ok: true, kind: 'already_following', name: 'Týr' }, BASE, t)
      .title,
    'Already following Týr'
  )
})

test('a watched playlist is reported with a way to the watches', () => {
  const view = describe({ ok: true, kind: 'watching', name: 'Today' }, BASE, t)
  assert.equal(view.tone, 'good')
  assert.equal(view.title, 'Watching Today')
  assert.match(view.detail, /later the ones that are added/)
  assert.deepEqual(view.action, {
    label: 'Open Monitor',
    href: `${BASE}/monitor/playlists`,
  })
  assert.equal(
    describe({ ok: true, kind: 'watching', name: '' }, BASE, t).title,
    'Watching this playlist'
  )
  const again = (name) =>
    describe({ ok: true, kind: 'already_watching', name }, BASE, t)
  assert.equal(again('Today').title, 'Already watching Today')
  assert.equal(again('').title, 'Already watching this playlist')
  assert.equal(again('').tone, 'note')
})

test('an end to a watch can be taken back', () => {
  const artist = describe(
    { ok: true, kind: 'unfollowed', name: 'Týr' },
    BASE,
    t
  )
  assert.deepEqual(artist, {
    tone: 'note',
    title: 'No longer following Týr',
    detail: 'What was downloaded stays in your library.',
    choices: [{ label: 'Follow again', what: 'follow' }],
  })
  assert.equal(
    describe({ ok: true, kind: 'unfollowed', name: '' }, BASE, t).title,
    'No longer following this artist'
  )
  const playlist = describe(
    { ok: true, kind: 'unwatched', name: 'Today' },
    BASE,
    t
  )
  assert.equal(playlist.title, 'No longer watching Today')
  assert.deepEqual(playlist.choices, [{ label: 'Watch again', what: 'watch' }])
  assert.equal(
    describe({ ok: true, kind: 'unwatched', name: '' }, BASE, t).title,
    'No longer watching this playlist'
  )
})

test('a download is reported with its counts', () => {
  const album = {
    ok: true,
    kind: 'queued',
    what: 'album',
    name: 'Hel',
    artist: 'Týr',
  }
  const all = describe({ ...album, queued: 12, owned: 0 }, BASE, t)
  assert.equal(all.title, 'Downloading Hel by Týr')
  assert.equal(all.detail, 'Songs queued: 12')
  assert.deepEqual(all.action, { label: 'Open queue', href: `${BASE}/queue` })

  const some = describe({ ...album, queued: 1, owned: 11 }, BASE, t)
  assert.equal(some.detail, 'Songs queued: 1\nAlready in your library: 11')

  const none = describe({ ...album, queued: 0, owned: 12 }, BASE, t)
  assert.equal(none.tone, 'note')
  assert.equal(none.title, 'Hel is already in your library')
  assert.equal(none.action, undefined)

  // One song needs no count; a playlist has no artist.
  const song = describe(
    { ...album, what: 'track', name: 'Ragnars kvæði', queued: 1, owned: 0 },
    BASE,
    t
  )
  assert.equal(song.title, 'Downloading Ragnars kvæði by Týr')
  assert.equal(song.detail, '')
  const playlist = describe(
    {
      ok: true,
      kind: 'queued',
      what: 'playlist',
      name: 'Today',
      artist: '',
      queued: 50,
      owned: 0,
    },
    BASE,
    t
  )
  assert.equal(playlist.title, 'Downloading Today')
  assert.equal(playlist.detail, 'Songs queued: 50')

  // Without a name, what it is stands in for it.
  const nameless = (what) =>
    describe(
      { ok: true, kind: 'queued', what, name: '', artist: '', queued: 3 },
      BASE,
      t
    ).title
  assert.equal(nameless('album'), 'Downloading This album')
  assert.equal(nameless('track'), 'Downloading This song')
  assert.equal(nameless('playlist'), 'Downloading This playlist')
})

test('a download under way says how far it is', () => {
  const album = { what: 'album', name: 'Hel', artist: 'Týr', owned: 0 }
  const half = { total: 12, done: 5, failed: 0, percent: 47, finished: false }
  assert.deepEqual(describeProgress(half, album, t), {
    title: 'Downloading Hel by Týr',
    detail: 'Songs done: 5 of 12',
    tone: 'good',
  })
  const through = { ...half, done: 12, percent: 100, finished: true }
  assert.deepEqual(describeProgress(through, { ...album, owned: 2 }, t), {
    title: 'Downloaded Hel by Týr',
    detail: 'Songs done: 12 of 12\nAlready in your library: 2',
    tone: 'good',
  })
  // What failed is said, and the end is then no plain success.
  const partly = { ...through, done: 10, failed: 2 }
  assert.deepEqual(
    describeProgress(partly, { what: 'playlist', name: '', artist: '' }, t),
    {
      title: 'Downloaded This playlist',
      detail: 'Songs done: 10 of 12\nFailed: 2',
      tone: 'note',
    }
  )
})

test('the mark on the button says what Downtify already has', () => {
  assert.equal(
    stateTitle('following', t),
    'Downtify already follows this artist'
  )
  assert.equal(
    stateTitle('watching', t),
    'Downtify already watches this playlist'
  )
  assert.equal(stateTitle('in_library', t), 'Already in your Downtify library')
  // Nothing known: the button's usual words.
  assert.equal(stateTitle(null, t), t('actionTitle'))
})

test('problems say what to do', () => {
  const away = describe({ ok: false, kind: 'unreachable' }, BASE, t)
  assert.equal(away.tone, 'bad')
  assert.match(away.detail, /192\.168\.1\.20:8000/)
  assert.deepEqual(away.action, { label: 'Settings', options: true })

  const out = describe({ ok: false, kind: 'signed_out' }, BASE, t)
  assert.equal(out.title, 'Sign in to Downtify first')
  assert.deepEqual(out.action, { label: 'Open Downtify', href: BASE })

  const gate = describe({ ok: false, kind: 'gate' }, BASE, t)
  assert.equal(gate.title, 'Something else answers at this address')
  assert.match(gate.detail, /access token/)
  assert.deepEqual(gate.action, { label: 'Settings', options: true })

  // Downtify's own reason is shown in its words; without one, the status.
  const failed = (extra) =>
    describe({ ok: false, kind: 'failed', ...extra }, BASE, t)
  assert.equal(
    failed({ status: 507, detail: 'Quota full' }).detail,
    'Quota full'
  )
  assert.equal(
    failed({ status: 500, detail: '' }).detail,
    'Downtify answered with error 500.'
  )
  assert.equal(failed({}).detail, 'Downtify gave no reason.')
  assert.equal(failed({}).title, "That didn't work")
  assert.equal(describe(undefined, BASE, t).tone, 'bad')

  const empty = describe({ ok: false, kind: 'no_songs' }, BASE, t)
  assert.equal(empty.tone, 'bad')
  assert.equal(empty.detail, 'Downtify found no songs there.')
})

test('before it can act, the popup says what is missing', () => {
  assert.deepEqual(notSetUp(t), {
    tone: 'note',
    title: 'Tell me where Downtify is',
    detail: 'Enter the address of your Downtify server once.',
    action: { label: 'Settings', options: true },
  })
  const other = notAMusicPage(t)
  assert.equal(other.title, 'Open an artist, album, song or playlist')
  assert.match(other.detail, /follow the artist/)
  assert.deepEqual(other.action, { label: 'What the button does', help: true })
})
