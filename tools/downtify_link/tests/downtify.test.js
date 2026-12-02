import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  changeWatch,
  download,
  findWatch,
  follow,
  knownState,
  queueProgress,
  removeWatch,
  run,
  signInState,
} from '../downtify.js'
import { preferences } from '../lib.js'

const BASE = 'http://192.168.1.20:8000'
const SERVER = { base: BASE, headers: {} }
const ARTIST = {
  kind: 'artist',
  id: '6XyY86QOPPrYVGvF9ch6wz',
  url: 'https://open.spotify.com/artist/6XyY86QOPPrYVGvF9ch6wz',
}
const ALBUM = {
  kind: 'album',
  id: '4Gfnly5CzMJQqkUFfoHaP3',
  url: 'https://open.spotify.com/album/4Gfnly5CzMJQqkUFfoHaP3',
}
const TRACK = {
  kind: 'track',
  id: '11dFghVXANMlKmJXsNCbNl',
  url: 'https://open.spotify.com/track/11dFghVXANMlKmJXsNCbNl',
}
const PLAYLIST = {
  kind: 'playlist',
  id: '37i9dQZF1DXcBWIGoYBM5M',
  url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
}
// The settings while nothing was chosen.
const PREFS = preferences({})
// A watch as Downtify sends it, and as the popup keeps it.
const ARTIST_ROW = {
  id: 7,
  kind: 'artist',
  spotify_id: 'UC9lueRypS3Y8yab0QJWfKeA',
  name: 'Týr',
  url: ARTIST.url,
  interval_minutes: 360,
  new_only: false,
}
const ARTIST_WATCH = {
  id: 7,
  kind: 'artist',
  name: 'Týr',
  interval: 360,
  newOnly: false,
}
const PLAYLIST_ROW = {
  id: 8,
  kind: 'playlist',
  spotify_id: PLAYLIST.id,
  name: 'Today',
  url: PLAYLIST.url,
  interval_minutes: 60,
}
const PLAYLIST_WATCH = {
  id: 8,
  kind: 'playlist',
  name: 'Today',
  interval: 60,
  newOnly: false,
}

/**
 * A stand-in for the server: answers each request with the next of
 * *answers* (`[status, body]`, or an Error to fail the connection) and
 * keeps what was asked in `.calls`.
 */
function server(...answers) {
  const calls = []
  const fetchFn = async (url, init) => {
    calls.push({ url, ...init, body: init.body && JSON.parse(init.body) })
    const answer = answers.shift()
    if (answer instanceof Error) throw answer
    const [status, body, type = 'basic'] = answer
    return {
      status,
      type,
      json: async () => {
        if (body === undefined) throw new SyntaxError('not JSON')
        return body
      },
    }
  }
  fetchFn.calls = calls
  return fetchFn
}

test('following posts the artist link with the browser sign-in', async () => {
  // An artist is looked for first: see "an artist is looked for before".
  const fetchFn = server([200, []], [200, ARTIST_ROW])
  const result = await follow(fetchFn, SERVER, ARTIST, PREFS)
  assert.deepEqual(result, {
    ok: true,
    kind: 'followed',
    name: 'Týr',
    watch: ARTIST_WATCH,
  })
  assert.equal(fetchFn.calls.length, 2)
  const [looked, call] = fetchFn.calls
  assert.equal(looked.method, 'GET')
  assert.equal(looked.url, `${BASE}/api/monitor/playlists`)
  assert.equal(call.url, `${BASE}/api/monitor/playlists`)
  assert.equal(call.method, 'POST')
  assert.equal(call.credentials, 'include')
  assert.equal(call.referrerPolicy, 'no-referrer')
  assert.equal(call.redirect, 'manual')
  assert.deepEqual(call.headers, { 'Content-Type': 'application/json' })
  assert.deepEqual(call.body, {
    url: ARTIST.url,
    interval_minutes: 360,
    new_only: false,
  })
})

test('following goes by the settings', async () => {
  const fetchFn = server([200, []], [200, { ...ARTIST_ROW, new_only: true }])
  const result = await follow(fetchFn, SERVER, ARTIST, {
    ...PREFS,
    newOnly: true,
    interval: 1440,
  })
  assert.equal(result.watch.newOnly, true)
  assert.deepEqual(fetchFn.calls[1].body, {
    url: ARTIST.url,
    interval_minutes: 1440,
    new_only: true,
  })
})

test('a playlist is watched the same way', async () => {
  const fetchFn = server([200, PLAYLIST_ROW])
  assert.deepEqual(await follow(fetchFn, SERVER, PLAYLIST, PREFS), {
    ok: true,
    kind: 'watching',
    name: 'Today',
    watch: PLAYLIST_WATCH,
  })
  assert.equal(fetchFn.calls[0].url, `${BASE}/api/monitor/playlists`)
  assert.deepEqual(fetchFn.calls[0].body, {
    url: PLAYLIST.url,
    interval_minutes: 360,
  })
})

test('a playlist watched already is no error, and is looked up', async () => {
  const playlist = server([409, { detail: 'x' }], [200, [PLAYLIST_ROW]])
  assert.deepEqual(await follow(playlist, SERVER, PLAYLIST, PREFS), {
    ok: true,
    kind: 'already_watching',
    name: 'Today',
    watch: PLAYLIST_WATCH,
  })
  assert.equal(playlist.calls[1].method, 'GET')
  assert.equal(playlist.calls[1].url, `${BASE}/api/monitor/playlists`)

  // The list has no such watch, or can't be read.
  for (const list of [
    [200, []],
    [500, { detail: 'x' }],
  ]) {
    const unknown = server([409, { detail: 'x' }], list)
    assert.deepEqual(await follow(unknown, SERVER, PLAYLIST, PREFS), {
      ok: true,
      kind: 'already_watching',
      name: '',
      watch: null,
    })
  }
})

// Downtify tells artists apart by their channel alone, and would add one
// it has under another channel a second time. Its own pages look first,
// and so does the button.
test('an artist is looked for before they are followed', async () => {
  const known = server([200, [PLAYLIST_ROW, ARTIST_ROW]])
  assert.deepEqual(await follow(known, SERVER, ARTIST, PREFS), {
    ok: true,
    kind: 'already_following',
    name: 'Týr',
    watch: ARTIST_WATCH,
  })
  assert.deepEqual(
    known.calls.map((call) => call.method),
    ['GET']
  )

  // Downtify knows better: it has the artist under a name of its own.
  const refused = server(
    [200, []],
    [409, { detail: 'This artist is already being watched' }]
  )
  assert.deepEqual(await follow(refused, SERVER, ARTIST, PREFS), {
    ok: true,
    kind: 'already_following',
    name: '',
    watch: null,
  })
  assert.equal(refused.calls.length, 2)

  // The popup looked before it asked: not once more.
  const asked = server([200, ARTIST_ROW])
  assert.equal(
    (await follow(asked, SERVER, ARTIST, PREFS, true)).kind,
    'followed'
  )
  assert.equal(asked.calls.length, 1)
  assert.equal(asked.calls[0].method, 'POST')

  // What stops the look stops the click, and nothing is posted.
  const away = server([500, { detail: 'x' }])
  assert.deepEqual(await follow(away, SERVER, ARTIST, PREFS), {
    ok: false,
    kind: 'failed',
    status: 500,
    detail: 'x',
  })
  assert.equal(away.calls.length, 1)
})

test('following says when the browser is signed out or the server away', async () => {
  assert.deepEqual(
    await follow(
      server([401, { detail: 'Sign in required' }]),
      SERVER,
      ARTIST,
      PREFS
    ),
    { ok: false, kind: 'signed_out' }
  )
  assert.deepEqual(
    await follow(
      server(new TypeError('Failed to fetch')),
      SERVER,
      ARTIST,
      PREFS
    ),
    { ok: false, kind: 'unreachable' }
  )
  assert.deepEqual(
    await follow(
      server([200, []], [502, { detail: 'Spotify did not answer' }]),
      SERVER,
      ARTIST,
      PREFS
    ),
    {
      ok: false,
      kind: 'failed',
      status: 502,
      detail: 'Spotify did not answer',
    }
  )
})

test('a watch is found among those Downtify keeps', async () => {
  const fetchFn = server([200, [PLAYLIST_ROW, ARTIST_ROW]])
  assert.deepEqual(await findWatch(fetchFn, SERVER, ARTIST), ARTIST_WATCH)
  assert.equal(fetchFn.calls[0].method, 'GET')
  assert.equal(fetchFn.calls[0].url, `${BASE}/api/monitor/playlists`)
  assert.equal(await findWatch(server([200, []]), SERVER, ARTIST), null)
  assert.equal(
    await findWatch(server([401, { detail: 'x' }]), SERVER, ARTIST),
    null
  )
  assert.equal(
    await findWatch(server(new TypeError('offline')), SERVER, ARTIST),
    null
  )
})

// Downtify keeps an artist under a YouTube Music channel, and YouTube
// Music has more than one for many artists. Followed from one page, their
// other pages say nothing the watch has: Downtify is asked who they are.
const HANDLE = {
  kind: 'artist',
  id: '@tyr',
  url: 'https://music.youtube.com/@tyr',
}
const BY_CHANNEL = {
  ...ARTIST_ROW,
  url: `https://music.youtube.com/channel/${ARTIST_ROW.spotify_id}`,
}
const OTHER_CHANNEL = 'UCfM3zsQsOnfWNUppiycmBuw'
const WHO = `${BASE}/api/artists/top_songs/url?url=`
const ON_YOUTUBE = [
  200,
  { source: 'youtube', artist_id: BY_CHANNEL.spotify_id, name: 'Týr' },
]

test('an artist followed from another of their pages is found through Downtify', async () => {
  let fetchFn = server([200, [PLAYLIST_ROW, BY_CHANNEL]], ON_YOUTUBE)
  assert.deepEqual(await findWatch(fetchFn, SERVER, HANDLE), ARTIST_WATCH)
  assert.equal(fetchFn.calls.length, 2)
  assert.equal(fetchFn.calls[1].method, 'GET')
  assert.equal(fetchFn.calls[1].url, WHO + encodeURIComponent(HANDLE.url))

  // The handle leads to the artist's other channel: by the name.
  fetchFn = server(
    [200, [BY_CHANNEL]],
    [200, { source: 'youtube', artist_id: OTHER_CHANNEL, name: 'týr' }]
  )
  assert.deepEqual(await findWatch(fetchFn, SERVER, HANDLE), ARTIST_WATCH)

  // A Spotify page: by the name, however it is written.
  fetchFn = server(
    [200, [BY_CHANNEL]],
    [200, { source: 'spotify', artist_id: ARTIST.id, name: 'TÝR' }]
  )
  assert.deepEqual(await findWatch(fetchFn, SERVER, ARTIST), ARTIST_WATCH)
  assert.equal(fetchFn.calls[1].url, WHO + encodeURIComponent(ARTIST.url))

  // The page of a channel that is not the watch's own.
  const channel = {
    kind: 'artist',
    id: OTHER_CHANNEL,
    url: `https://music.youtube.com/channel/${OTHER_CHANNEL}`,
  }
  fetchFn = server(
    [200, [BY_CHANNEL]],
    [200, { source: 'youtube', artist_id: OTHER_CHANNEL, name: 'Týr' }]
  )
  assert.deepEqual(await findWatch(fetchFn, SERVER, channel), ARTIST_WATCH)

  // Someone else, or Downtify can't say.
  for (const answer of [
    [200, { source: 'spotify', artist_id: ARTIST.id, name: 'Tyr' }],
    [200, { source: 'youtube', artist_id: OTHER_CHANNEL }],
    [404, { detail: 'No YouTube Music artist found for @tyr' }],
    [502, { detail: 'x' }],
    new TypeError('offline'),
  ]) {
    const unknown = server([200, [BY_CHANNEL]], answer)
    assert.equal(await findWatch(unknown, SERVER, HANDLE), null)
    assert.equal(unknown.calls.length, 2)
  }
})

test('Downtify is not asked who an artist is when that would tell nothing', async () => {
  // Found by the link it was added with.
  let fetchFn = server([200, [ARTIST_ROW]])
  assert.deepEqual(await findWatch(fetchFn, SERVER, ARTIST), ARTIST_WATCH)
  assert.equal(fetchFn.calls.length, 1)
  // No artist is followed at all.
  fetchFn = server([200, [PLAYLIST_ROW]])
  assert.equal(await findWatch(fetchFn, SERVER, HANDLE), null)
  assert.equal(fetchFn.calls.length, 1)
  // A playlist is kept under its own id.
  fetchFn = server([200, [BY_CHANNEL]])
  assert.equal(await findWatch(fetchFn, SERVER, PLAYLIST), null)
  assert.equal(fetchFn.calls.length, 1)
})

test('the mark and a click know such an artist too', async () => {
  const marked = server([200, [BY_CHANNEL]], ON_YOUTUBE)
  assert.equal(await knownState(marked, SERVER, HANDLE), 'following')
  assert.deepEqual(
    marked.calls.map((call) => call.method),
    ['GET', 'GET']
  )
  // A click follows no one a second time, and the popup gets the watch,
  // to offer what can be changed about it.
  const again = server([200, [BY_CHANNEL]], ON_YOUTUBE)
  assert.deepEqual(await follow(again, SERVER, HANDLE, PREFS), {
    ok: true,
    kind: 'already_following',
    name: 'Týr',
    watch: ARTIST_WATCH,
  })
  assert.deepEqual(
    again.calls.map((call) => call.method),
    ['GET', 'GET']
  )
  // Someone Downtify does not follow yet: asked who they are, then followed.
  const fresh = server(
    [200, [BY_CHANNEL]],
    [200, { source: 'youtube', artist_id: OTHER_CHANNEL, name: 'Other' }],
    [200, { ...ARTIST_ROW, id: 9, name: 'Other' }]
  )
  assert.equal((await follow(fresh, SERVER, HANDLE, PREFS)).kind, 'followed')
  assert.deepEqual(
    fresh.calls.map((call) => call.method),
    ['GET', 'GET', 'POST']
  )
})

// An admin is sent everyone's watches. Another user's is not theirs to be
// told about, and not theirs to end from the popup.
test("only the signed-in user's watches count", async () => {
  const theirs = { ...ARTIST_ROW, id: 3, user_id: 2 }
  const mine = { ...ARTIST_ROW, user_id: 1 }
  const me = [200, { signed_in: true, user: { id: 1, username: 'fabian' } }]
  let fetchFn = server([200, [theirs, mine]], me)
  assert.deepEqual(await findWatch(fetchFn, SERVER, ARTIST), ARTIST_WATCH)
  assert.equal(fetchFn.calls[1].url, `${BASE}/api/auth/status`)

  // Only the other user follows the artist: Downtify is asked who the
  // page's artist is, and then to follow them for this user.
  fetchFn = server([200, [theirs, { ...PLAYLIST_ROW, user_id: 1 }]], me, [
    200,
    mine,
  ])
  assert.equal((await follow(fetchFn, SERVER, ARTIST, PREFS)).kind, 'followed')
  assert.deepEqual(
    fetchFn.calls.map((call) => call.method),
    ['GET', 'GET', 'POST']
  )

  // Who is signed in can't be told: no one's watch is taken for theirs.
  fetchFn = server([200, [theirs, mine]], [500, { detail: 'x' }])
  assert.equal(await findWatch(fetchFn, SERVER, ARTIST), null)

  // One user's list: nothing to ask.
  fetchFn = server([200, [mine]])
  assert.deepEqual(await findWatch(fetchFn, SERVER, ARTIST), ARTIST_WATCH)
  assert.equal(fetchFn.calls.length, 1)
})

test('a watch is changed with what Downtify calls it', async () => {
  const fetchFn = server(
    [200, { ...ARTIST_ROW, interval_minutes: 1440 }],
    [200, { ...ARTIST_ROW, new_only: true }]
  )
  assert.deepEqual(
    await changeWatch(fetchFn, SERVER, ARTIST_WATCH, { interval: 1440 }),
    { ok: true, watch: { ...ARTIST_WATCH, interval: 1440 } }
  )
  assert.deepEqual(
    await changeWatch(fetchFn, SERVER, ARTIST_WATCH, { newOnly: true }),
    { ok: true, watch: { ...ARTIST_WATCH, newOnly: true } }
  )
  const [interval, newOnly] = fetchFn.calls
  assert.equal(interval.method, 'PATCH')
  assert.equal(interval.url, `${BASE}/api/monitor/playlists/7`)
  assert.deepEqual(interval.body, { interval_minutes: 1440 })
  assert.deepEqual(newOnly.body, { new_only: true })

  assert.deepEqual(
    await changeWatch(
      server([404, { detail: 'Watch not found' }]),
      SERVER,
      ARTIST_WATCH,
      { interval: 60 }
    ),
    { ok: false, kind: 'failed', status: 404, detail: 'Watch not found' }
  )
})

test('a watch is ended, and gone already counts as ended', async () => {
  const fetchFn = server([200, { deleted: true, id: 7 }])
  assert.deepEqual(await removeWatch(fetchFn, SERVER, ARTIST_WATCH), {
    ok: true,
    kind: 'unfollowed',
    name: 'Týr',
  })
  assert.equal(fetchFn.calls[0].method, 'DELETE')
  assert.equal(fetchFn.calls[0].url, `${BASE}/api/monitor/playlists/7`)
  assert.equal(fetchFn.calls[0].body, undefined)

  assert.deepEqual(
    await removeWatch(
      server([404, { detail: 'Watch not found' }]),
      SERVER,
      PLAYLIST_WATCH
    ),
    { ok: true, kind: 'unwatched', name: 'Today' }
  )
  assert.deepEqual(
    await removeWatch(
      server([403, { detail: 'Not your watch' }]),
      SERVER,
      ARTIST_WATCH
    ),
    { ok: false, kind: 'failed', status: 403, detail: 'Not your watch' }
  )
})

test('an album is looked up, then its songs are queued', async () => {
  const fetchFn = server(
    [
      200,
      {
        kind: 'album',
        name: 'Hel',
        subtitle: 'Týr',
        tracks: [{ song_id: 'a' }, { song_id: 'b' }, { song_id: 'c' }],
      },
    ],
    [
      200,
      {
        job_ids: ['a', 'c'],
        count: 2,
        already_in_library: [{ input_index: 1, song_id: 'b' }],
      },
    ]
  )
  const result = await download(fetchFn, SERVER, ALBUM)
  assert.deepEqual(result, {
    ok: true,
    kind: 'queued',
    what: 'album',
    name: 'Hel',
    artist: 'Týr',
    queued: 2,
    owned: 1,
    jobs: ['a', 'c'],
  })
  const [lookup, batch] = fetchFn.calls
  assert.equal(
    lookup.url,
    `${BASE}/api/url/resolve?url=${encodeURIComponent(ALBUM.url)}`
  )
  assert.equal(lookup.method, 'GET')
  assert.equal(lookup.credentials, 'include')
  assert.equal(lookup.body, undefined)
  assert.equal(batch.url, `${BASE}/api/download/batch`)
  assert.equal(batch.method, 'POST')
  assert.deepEqual(batch.body, {
    songs: [
      { song_id: 'a', downtify_track_order: 0 },
      { song_id: 'b', downtify_track_order: 1 },
      { song_id: 'c', downtify_track_order: 2 },
    ],
    playlist_url: '',
    generate_m3u: false,
    skip_if_in_library: true,
  })
})

test('a song is downloaded like an album of one', async () => {
  const fetchFn = server(
    [
      200,
      {
        kind: 'track',
        name: 'Ragnars kvæði',
        subtitle: 'Týr',
        tracks: [{ song_id: 's' }],
      },
    ],
    [200, { job_ids: ['s'], count: 1, already_in_library: [] }]
  )
  assert.deepEqual(await download(fetchFn, SERVER, TRACK), {
    ok: true,
    kind: 'queued',
    what: 'track',
    name: 'Ragnars kvæði',
    artist: 'Týr',
    queued: 1,
    owned: 0,
    jobs: ['s'],
  })
  assert.equal(
    fetchFn.calls[0].url,
    `${BASE}/api/url/resolve?url=${encodeURIComponent(TRACK.url)}`
  )
  assert.deepEqual(fetchFn.calls[1].body.songs, [
    { song_id: 's', downtify_track_order: 0 },
  ])
  assert.equal(fetchFn.calls[1].body.skip_if_in_library, true)
})

test('a playlist is downloaded as a playlist', async () => {
  const fetchFn = server(
    [
      200,
      {
        kind: 'playlist',
        name: 'Today',
        subtitle: '',
        tracks: [{ song_id: 'a' }, { song_id: 'b' }],
      },
    ],
    [200, { job_ids: ['a', 'b'], count: 2 }]
  )
  const result = await download(fetchFn, SERVER, PLAYLIST)
  assert.equal(result.what, 'playlist')
  assert.equal(result.queued, 2)
  assert.equal(result.owned, 0)
  assert.deepEqual(result.jobs, ['a', 'b'])
  assert.deepEqual(fetchFn.calls[1].body, {
    songs: [
      {
        song_id: 'a',
        downtify_playlist_url: PLAYLIST.url,
        downtify_track_order: 0,
      },
      {
        song_id: 'b',
        downtify_playlist_url: PLAYLIST.url,
        downtify_track_order: 1,
      },
    ],
    playlist_url: PLAYLIST.url,
  })
})

test('an album the library has in full queues nothing', async () => {
  const fetchFn = server(
    [200, { name: 'Hel', subtitle: 'Týr', tracks: [{ song_id: 'a' }] }],
    [200, { job_ids: [], count: 0, already_in_library: [{ song_id: 'a' }] }]
  )
  const result = await download(fetchFn, SERVER, ALBUM)
  assert.equal(result.queued, 0)
  assert.equal(result.owned, 1)
  assert.deepEqual(result.jobs, [])
})

test('what cannot be read is not queued', async () => {
  const missing = server([404, { detail: 'Album not found' }])
  assert.deepEqual(await download(missing, SERVER, ALBUM), {
    ok: false,
    kind: 'failed',
    status: 404,
    detail: 'Album not found',
  })
  assert.equal(missing.calls.length, 1)

  for (const found of [{ name: 'Hel', tracks: [] }, { name: 'Hel' }]) {
    const empty = server([200, found])
    assert.deepEqual(await download(empty, SERVER, ALBUM), {
      ok: false,
      kind: 'no_songs',
    })
    assert.equal(empty.calls.length, 1)
  }
})

test('a refused download is reported with the server reason', async () => {
  const fetchFn = server(
    [200, { name: 'Hel', tracks: [{ song_id: 'a' }] }],
    [507, { detail: 'Out of space: 1 GB used, 0 left' }]
  )
  assert.deepEqual(await download(fetchFn, SERVER, ALBUM), {
    ok: false,
    kind: 'failed',
    status: 507,
    detail: 'Out of space: 1 GB used, 0 left',
  })
})

test('what was chosen decides between watching and downloading', async () => {
  const artist = server([200, []], [200, ARTIST_ROW])
  assert.equal(
    (await run(artist, SERVER, ARTIST, 'follow', PREFS)).kind,
    'followed'
  )
  assert.equal(artist.calls[1].method, 'POST')
  assert.match(artist.calls[1].url, /\/api\/monitor\/playlists$/)
  // The popup looked before it asked.
  const asked = server([200, ARTIST_ROW])
  assert.equal(
    (await run(asked, SERVER, ARTIST, 'follow', PREFS, true)).kind,
    'followed'
  )
  assert.equal(asked.calls.length, 1)

  const watched = server([200, PLAYLIST_ROW])
  assert.equal(
    (await run(watched, SERVER, PLAYLIST, 'watch', PREFS)).kind,
    'watching'
  )
  assert.match(watched.calls[0].url, /\/api\/monitor\/playlists$/)

  const once = server(
    [200, { name: 'Today', tracks: [{ song_id: 'a' }] }],
    [200, { job_ids: ['a'], count: 1 }]
  )
  assert.equal(
    (await run(once, SERVER, PLAYLIST, 'download', PREFS)).kind,
    'queued'
  )
  assert.match(once.calls[0].url, /\/api\/url\/resolve\?/)
})

test('the progress of a download is read from the queue', async () => {
  const fetchFn = server([
    200,
    [
      { song: { song_id: 'a' }, status: 'done', progress: 100 },
      { song: { song_id: 'b' }, status: 'downloading', progress: 50 },
    ],
  ])
  assert.deepEqual(await queueProgress(fetchFn, SERVER, ['a', 'b']), {
    total: 2,
    done: 1,
    failed: 0,
    percent: 75,
    finished: false,
  })
  assert.equal(fetchFn.calls[0].method, 'GET')
  assert.equal(fetchFn.calls[0].url, `${BASE}/api/queue`)
  // No answer just now is not "everything is through".
  for (const answer of [
    new TypeError('offline'),
    [401, { detail: 'Sign in required' }],
    [200, { detail: 'not a list' }],
    [200, undefined],
  ]) {
    assert.equal(await queueProgress(server(answer), SERVER, ['a']), null)
  }
})

test('the mark is for what Downtify follows or watches', async () => {
  const watches = [200, [ARTIST_ROW, PLAYLIST_ROW]]
  const asked = server(watches)
  assert.equal(await knownState(asked, SERVER, ARTIST), 'following')
  assert.equal(asked.calls.length, 1)
  assert.equal(asked.calls[0].method, 'GET')
  assert.equal(await knownState(server(watches), SERVER, PLAYLIST), 'watching')
  assert.equal(await knownState(server([200, []]), SERVER, ARTIST), null)
  assert.equal(
    await knownState(server(new TypeError('offline')), SERVER, ARTIST),
    null
  )
})

test('the mark is for an album or song the library has in full', async () => {
  const album = [
    200,
    { name: 'Hel', tracks: [{ song_id: 'a' }, { song_id: 'b' }] },
  ]
  const whole = server(album, [
    200,
    { matches: [{ input_index: 0 }, { input_index: 1 }] },
  ])
  assert.equal(await knownState(whole, SERVER, ALBUM), 'in_library')
  const [lookup, library] = whole.calls
  assert.equal(
    lookup.url,
    `${BASE}/api/url/resolve?url=${encodeURIComponent(ALBUM.url)}`
  )
  assert.equal(library.url, `${BASE}/api/library/lookup`)
  assert.equal(library.method, 'POST')
  assert.deepEqual(library.body, {
    songs: [{ song_id: 'a' }, { song_id: 'b' }],
    detailed: true,
  })

  // One song of two, or the same one found twice, is not the album.
  for (const matches of [
    [{ input_index: 0 }],
    [{ input_index: 0 }, { input_index: 0 }],
    [],
  ]) {
    const part = server(album, [200, { matches }])
    assert.equal(await knownState(part, SERVER, ALBUM), null)
  }
  const song = server(
    [200, { name: 'Ragnars kvæði', tracks: [{ song_id: 's' }] }],
    [200, { matches: [{ input_index: 0 }] }]
  )
  assert.equal(await knownState(song, SERVER, TRACK), 'in_library')

  // Whatever can't be told is no mark; nothing is ever changed by asking.
  const unread = server([404, { detail: 'Album not found' }])
  assert.equal(await knownState(unread, SERVER, ALBUM), null)
  assert.equal(unread.calls.length, 1)
  const empty = server([200, { name: 'Hel', tracks: [] }])
  assert.equal(await knownState(empty, SERVER, ALBUM), null)
  assert.equal(empty.calls.length, 1)
  const refused = server(album, [403, { detail: 'x' }])
  assert.equal(await knownState(refused, SERVER, ALBUM), null)
  const odd = server(album, [200, { matches: 'none' }])
  assert.equal(await knownState(odd, SERVER, ALBUM), null)
})

test('the extra headers go with every request', async () => {
  const proxied = {
    base: 'https://music.example.com',
    headers: { 'P-Access-Token-Id': 'id', 'P-Access-Token': 'token' },
  }
  const fetchFn = server(
    [200, { name: 'Hel', tracks: [{ song_id: 'a' }] }],
    [200, { job_ids: ['a'], count: 1 }],
    [200, []],
    [200, ARTIST_ROW],
    [200, { signed_in: true, user: { username: 'fabian' } }],
    [200, [ARTIST_ROW]],
    [200, ARTIST_ROW],
    [200, { deleted: true, id: 7 }],
    [200, []]
  )
  await download(fetchFn, proxied, ALBUM)
  await follow(fetchFn, proxied, ARTIST, PREFS)
  await signInState(fetchFn, proxied)
  await findWatch(fetchFn, proxied, ARTIST)
  await changeWatch(fetchFn, proxied, ARTIST_WATCH, { interval: 60 })
  await removeWatch(fetchFn, proxied, ARTIST_WATCH)
  await queueProgress(fetchFn, proxied, ['a'])
  assert.equal(fetchFn.calls.length, 9)
  for (const call of fetchFn.calls) {
    assert.match(call.url, /^https:\/\/music\.example\.com\/api\//)
    assert.equal(call.headers['P-Access-Token-Id'], 'id')
    assert.equal(call.headers['P-Access-Token'], 'token')
    assert.equal(call.credentials, 'include')
    assert.equal(call.redirect, 'manual')
  }
  assert.deepEqual(fetchFn.calls[0].headers, proxied.headers)
  assert.deepEqual(fetchFn.calls[1].headers, {
    ...proxied.headers,
    'Content-Type': 'application/json',
  })
  // The saved headers themselves are left as they were.
  assert.deepEqual(Object.keys(proxied.headers).length, 2)
})

test("a proxy's sign-in in the way is not taken for Downtify", async () => {
  // A redirect the browser was told not to follow, as an extension sees it.
  const redirected = server([0, undefined, 'opaqueredirect'])
  assert.deepEqual(await follow(redirected, SERVER, ARTIST, PREFS), {
    ok: false,
    kind: 'gate',
  })
  // The same as other clients see it.
  assert.deepEqual(
    await follow(server([302, undefined]), SERVER, ARTIST, PREFS),
    { ok: false, kind: 'gate' }
  )
  // A sign-in page answered with 200, or a proxy's own 401.
  assert.deepEqual(
    await follow(server([200, undefined]), SERVER, ARTIST, PREFS),
    { ok: false, kind: 'gate' }
  )
  assert.deepEqual(
    await follow(server([401, undefined]), SERVER, ARTIST, PREFS),
    { ok: false, kind: 'gate' }
  )
  const album = server([200, undefined])
  assert.deepEqual(await download(album, SERVER, ALBUM), {
    ok: false,
    kind: 'gate',
  })
  assert.equal(album.calls.length, 1)
  assert.deepEqual(
    await removeWatch(server([200, undefined]), SERVER, ARTIST_WATCH),
    { ok: false, kind: 'gate' }
  )
  // A proxy's error page while Downtify is down stays an error.
  assert.deepEqual(
    await follow(server([502, undefined]), SERVER, ARTIST, PREFS),
    { ok: false, kind: 'failed', status: 502, detail: '' }
  )
  const state = await signInState(
    server([0, undefined, 'opaqueredirect']),
    SERVER
  )
  assert.deepEqual(state, {
    reachable: true,
    gate: true,
    downtify: false,
    signedIn: false,
    username: '',
  })
})

test('the sign-in check tells the cases apart', async () => {
  const signedIn = await signInState(
    server([200, { signed_in: true, user: { username: 'fabian' } }]),
    SERVER
  )
  assert.deepEqual(signedIn, {
    reachable: true,
    gate: false,
    downtify: true,
    signedIn: true,
    username: 'fabian',
  })

  const signedOut = await signInState(
    server([200, { signed_in: false, user: null }]),
    SERVER
  )
  assert.equal(signedOut.downtify, true)
  assert.equal(signedOut.signedIn, false)

  const open = await signInState(
    server([200, { signed_in: false, auth_disabled: true }]),
    SERVER
  )
  assert.equal(open.signedIn, true)

  // Something else answers on that address with JSON of its own.
  const other = await signInState(server([200, { hello: 'world' }]), SERVER)
  assert.deepEqual(other, {
    reachable: true,
    gate: false,
    downtify: false,
    signedIn: false,
    username: '',
  })

  const away = await signInState(server(new TypeError('offline')), SERVER)
  assert.equal(away.reachable, false)
  assert.equal(away.signedIn, false)
})
