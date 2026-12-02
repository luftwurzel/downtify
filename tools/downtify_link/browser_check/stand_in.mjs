// The stand-in server of the browser check: Downtify's rules for a
// signed-in browser (downtify/auth.py), the few endpoints the button
// uses, and on request a proxy with its own sign-in in front of it.
//
// Downtify's rules: a session cookie that is HttpOnly and SameSite=Lax,
// 401 without it, and "Cross-site request refused" when a request that
// changes something carries another site's Origin or Referer.
import http from 'node:http'

function sameOrigin(req) {
  const origin = req.headers.origin || req.headers.referer
  if (!origin) return true
  const match = /^[a-z][a-z0-9+.-]*:\/\/([^/]+)/i.exec(origin)
  return !!match && match[1].toLowerCase() === req.headers.host.toLowerCase()
}

// Downtify resolves an artist's handle to their channel, however the
// handle is written, so two spellings of one are the same artist.
const sameLink = (one, other) =>
  /\.com\/@/.test(one)
    ? one.toLowerCase() === other.toLowerCase()
    : one === other

// One artist the stand-in knows under three addresses, as Downtify does.
// YouTube Music has two channels for them: the one a search for the name
// finds, which their Spotify link is followed through, and the one their
// handle leads to. Downtify tells artists apart by the channel alone.
export const ONE_ARTIST = {
  // As YouTube Music writes the name, and as Spotify does.
  name: 'one artist',
  onSpotify: 'One Artist',
  channel: 'UCfM3zsQsOnfWNUppiycmBuw',
  handleChannel: 'UC0C-w0YjGpqDXGB8IHb662A',
  links: [
    'https://music.youtube.com/channel/UCfM3zsQsOnfWNUppiycmBuw',
    'https://music.youtube.com/@one-artist',
    'https://open.spotify.com/artist/2ye2Wgw4gimLv2eAKyk1NB',
  ],
}

/** The channel Downtify would keep *link*'s artist under, and the name. */
function followedAs(link, next) {
  const [channel, handle, spotify] = ONE_ARTIST.links
  if (link === channel || link === spotify) {
    return { key: ONE_ARTIST.channel, name: ONE_ARTIST.name }
  }
  if (sameLink(handle, link)) {
    return { key: ONE_ARTIST.handleChannel, name: ONE_ARTIST.name }
  }
  return { key: `UC-stand-in-${next}`, name: 'Stand-in Artist' }
}

/**
 * Who the artist behind *link* is, as `GET /api/artists/top_songs/url`
 * says it: YouTube Music gives the page's channel, Spotify its own id,
 * and either the name as it writes it. Every other artist has a name of
 * their own, and a handle the stand-in has not heard of is no one's.
 */
function artistBehind(link) {
  const [, handle, onSpotify] = ONE_ARTIST.links
  const spotify = /open\.spotify\.com\/artist\/([A-Za-z0-9]+)/.exec(link)
  const channel = /\/channel\/(UC[A-Za-z0-9_-]{22})/.exec(link)
  const answer = (source, id, name) => ({
    status: 200,
    body: {
      source,
      artist_id: id,
      name: name || `Artist ${id}`,
      cover_url: '',
      songs: [],
    },
  })
  if (spotify) {
    return answer(
      'spotify',
      spotify[1],
      link === onSpotify ? ONE_ARTIST.onSpotify : ''
    )
  }
  if (sameLink(handle, link)) {
    return answer('youtube', ONE_ARTIST.handleChannel, ONE_ARTIST.name)
  }
  if (channel) {
    const theirs = [ONE_ARTIST.channel, ONE_ARTIST.handleChannel]
    return answer(
      'youtube',
      channel[1],
      theirs.includes(channel[1]) ? ONE_ARTIST.name : ''
    )
  }
  return {
    status: 404,
    body: { detail: 'No YouTube Music artist found for this handle' },
  }
}

// What a link is, as far as the stand-in cares.
function linkKind(link) {
  if (/\/artist\/|\/channel\/|\.com\/@/.test(link)) return 'artist'
  if (/\/track\/|\/watch\?/.test(link)) return 'track'
  if (/\/album\/|\/browse\/MPREb_|list=OLAK5uy_/.test(link)) return 'album'
  return 'playlist'
}

const FOUND = {
  album: {
    kind: 'album',
    name: 'Stand-in Album',
    subtitle: 'Stand-in Artist',
    tracks: [{ song_id: 'a' }, { song_id: 'b' }, { song_id: 'c' }],
  },
  track: {
    kind: 'track',
    name: 'Stand-in Song',
    subtitle: 'Stand-in Artist',
    tracks: [{ song_id: 's' }],
  },
  playlist: {
    kind: 'playlist',
    name: 'Stand-in Playlist',
    subtitle: '',
    tracks: [{ song_id: 'p1' }, { song_id: 'p2' }],
  },
}

const WATCH = /^\/api\/monitor\/playlists\/(\d+)$/

/**
 * Starts the stand-in on a free port.
 *
 * - `requests` is what it was asked, except how far the queue is, which
 *   a popup with a download under way keeps asking: those are counted in
 *   `polls`.
 * - `watches` are the artists followed and playlists watched; `library`
 *   the ids of the songs it "has"; `queue` its download jobs by song id.
 *   A job is through at once unless `slow` is set; `advance(id, status,
 *   progress)` then moves it.
 * - `proxy` (set it to `{id, token}`, or back to null) makes it also play
 *   a proxy like Pangolin: a request without that access token in its
 *   headers is sent to a sign-in page on another site.
 */
export async function standIn() {
  const stand = {
    base: '',
    requests: [],
    polls: 0,
    proxy: null,
    watches: [],
    library: new Set(['b']),
    queue: new Map(),
    slow: false,
  }
  let lastWatch = 0

  stand.advance = (id, status, progress = 0) => {
    stand.queue.set(id, { song: { song_id: id }, status, progress })
  }

  function turnedAway(req) {
    if (!stand.proxy) return null
    const allowed =
      req.headers['p-access-token-id'] === stand.proxy.id &&
      req.headers['p-access-token'] === stand.proxy.token
    if (allowed) return null
    const port = req.headers.host.split(':')[1]
    return {
      status: 302,
      body: '',
      location: `http://localhost:${port}/proxy-sign-in`,
    }
  }

  function watches(req, url, body) {
    if (req.method === 'GET') return { status: 200, body: stand.watches }
    if (req.method !== 'POST') return null
    const kind = linkKind(body.url)
    // Downtify keeps an artist under a channel id of its own finding,
    // and refuses only what it has under that id already.
    const artist = followedAs(body.url, lastWatch + 1)
    const there = (watch) =>
      sameLink(watch.url, body.url) ||
      (kind === 'artist' && watch.spotify_id === artist.key)
    if (stand.watches.some(there)) {
      return {
        status: 409,
        body: { detail: 'This artist is already being watched' },
      }
    }
    const watch = {
      id: ++lastWatch,
      kind: kind === 'artist' ? 'artist' : 'playlist',
      spotify_id: kind === 'artist' ? artist.key : 'list-id',
      name: kind === 'artist' ? artist.name : 'Stand-in Playlist',
      url: body.url,
      interval_minutes: body.interval_minutes,
      enabled: true,
      new_only: body.new_only === true,
    }
    stand.watches.push(watch)
    return { status: 200, body: watch }
  }

  function oneWatch(req, id, body) {
    const watch = stand.watches.find((item) => item.id === id)
    if (!watch) return { status: 404, body: { detail: 'Watch not found' } }
    if (req.method === 'PATCH') {
      Object.assign(watch, body)
      return { status: 200, body: watch }
    }
    if (req.method === 'DELETE') {
      stand.watches.splice(stand.watches.indexOf(watch), 1)
      return { status: 200, body: { deleted: true, id } }
    }
    return null
  }

  function batch(body) {
    const owned = []
    const jobs = []
    body.songs.forEach((song, index) => {
      if (body.skip_if_in_library && stand.library.has(song.song_id)) {
        owned.push({ input_index: index, song_id: song.song_id })
        return
      }
      jobs.push(song.song_id)
      if (stand.slow) stand.advance(song.song_id, 'queued')
      else stand.advance(song.song_id, 'done', 100)
    })
    return {
      status: 200,
      body: { job_ids: jobs, count: jobs.length, already_in_library: owned },
    }
  }

  function lookup(body) {
    const matches = []
    body.songs.forEach((song, index) => {
      if (stand.library.has(song.song_id)) {
        matches.push({ input_index: index, match: 'id', row: {} })
      }
    })
    return { status: 200, body: { matches } }
  }

  function api(req, url, body) {
    const { pathname } = url
    const one = WATCH.exec(pathname)
    if (pathname === '/api/monitor/playlists') return watches(req, url, body)
    if (one) return oneWatch(req, Number(one[1]), body)
    if (req.method === 'GET' && pathname === '/api/url/resolve') {
      const kind = linkKind(url.searchParams.get('url') || '')
      const found = FOUND[kind]
      return found
        ? { status: 200, body: found }
        : { status: 400, body: { detail: 'Not a link to download' } }
    }
    if (req.method === 'GET' && pathname === '/api/artists/top_songs/url') {
      return artistBehind(url.searchParams.get('url') || '')
    }
    if (req.method === 'POST' && pathname === '/api/download/batch') {
      return batch(body)
    }
    if (req.method === 'GET' && pathname === '/api/queue') {
      return { status: 200, body: [...stand.queue.values()] }
    }
    if (req.method === 'POST' && pathname === '/api/library/lookup') {
      return lookup(body)
    }
    return null
  }

  function answer(req, raw) {
    const url = new URL(req.url, `http://${req.headers.host}`)
    const signedIn = /(^|;\s*)downtify_session=ok(;|$)/.test(
      req.headers.cookie || ''
    )
    const page = (text, cookie) => ({
      status: 200,
      body: `<h1>${text}</h1>`,
      cookie,
    })
    if (url.pathname === '/sign-in') {
      return page(
        'signed in',
        'downtify_session=ok; HttpOnly; SameSite=Lax; Path=/'
      )
    }
    if (url.pathname === '/sign-out') {
      return page('signed out', 'downtify_session=; Max-Age=0; Path=/')
    }
    if (url.pathname === '/api/auth/status') {
      return {
        status: 200,
        body: {
          signed_in: signedIn,
          auth_disabled: false,
          user: signedIn ? { username: 'tester' } : null,
        },
      }
    }
    if (!url.pathname.startsWith('/api/')) return page('stand-in')
    if (!signedIn) return { status: 401, body: { detail: 'Sign in required' } }
    if (req.method !== 'GET' && !sameOrigin(req)) {
      return { status: 403, body: { detail: 'Cross-site request refused' } }
    }
    return (
      api(req, url, raw ? JSON.parse(raw) : null) || {
        status: 404,
        body: { detail: 'Not found' },
      }
    )
  }

  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      const out = turnedAway(req) || answer(req, raw)
      const path = req.url.split('?')[0]
      if (path === '/api/queue') {
        stand.polls += 1
      } else if (path !== '/favicon.ico') {
        // A browser asks for a page's icon by itself; that is no request
        // of the extension's.
        stand.requests.push({
          method: req.method,
          path,
          query: new URL(req.url, stand.base).searchParams.get('url'),
          origin: req.headers.origin ?? null,
          referer: req.headers.referer ?? null,
          cookie: /downtify_session=ok/.test(req.headers.cookie || ''),
          proxyToken: 'p-access-token' in req.headers,
          body: raw ? JSON.parse(raw) : null,
          status: out.status,
        })
      }
      const json = typeof out.body !== 'string'
      res.writeHead(out.status, {
        'content-type': json ? 'application/json' : 'text/html',
        ...(out.cookie ? { 'set-cookie': out.cookie } : {}),
        ...(out.location ? { location: out.location } : {}),
      })
      res.end(json ? JSON.stringify(out.body) : out.body)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  stand.base = `http://127.0.0.1:${server.address().port}`
  stand.close = () =>
    new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections()
    })
  return stand
}
