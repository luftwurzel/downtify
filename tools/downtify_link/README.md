# Downtify Link

A browser extension with one button. Click it on a page of the Spotify web
player (`open.spotify.com`) or of YouTube Music (`music.youtube.com`), and
your Downtify server follows the artist or downloads what the page shows. The
extension runs outside Downtify and needs no change to it.

The user guide is the
[Downtify Link](https://downtify.henriquesebastiao.com/features/downtify-link/)
page of the documentation. This file goes into more detail, and covers packing
and the tests.

## What a click does

| Page | What happens | What the popup then offers |
| ---- | ------------ | -------------------------- |
| An artist | Downtify follows the artist, as if you had pasted the link under Monitor → Artists: albums, singles and EPs, checked every 6 hours. | **New releases only**, **Check** (how often) and **Unfollow**, plus a link to Monitor. |
| An album | Downtify downloads the album. Songs your library already has are left out. | How far the download is: a bar, the songs done and the ones that failed, and a link to the queue. |
| A song | Downtify downloads the song, unless your library has it. | The same. |
| A playlist | The popup asks: **Download** gets its songs once, **Watch** has Downtify keep the playlist up to date. | After **Watch**: **Check** and **Stop watching**. After **Download**: the progress. |
| Anything else | Nothing happens and nothing is sent: a search, a podcast, another website. | A link to **What the button does** on the settings page. |

The settings page explains the same in your language, under **What the button
does**.

- **New releases only** and **Check** change the watch in Downtify itself;
  they are the options of its Monitor page. Switching **New releases only** on
  later skips what is already out; switching it off downloads what was skipped
  at the next check. An artist followed without it starts downloading the back
  catalogue at once, so to never get one, turn on **Follow artists for new
  releases only** in the settings first.
- **Unfollow** and **Stop watching** end the watch and delete nothing. The
  popup then offers **Follow again** or **Watch again**.
- An artist or playlist that Downtify already follows or watches is not added
  twice: the popup says so and shows the same options.
- The progress is read from Downtify's queue while the popup is open. Closing
  the popup changes nothing about the download.

### On a link, with a right-click

**Send to Downtify** in the menu of a link to an artist, album, song or
playlist on the two sites does the same without opening the page. Where the
browser lets an extension open its popup from there, the popup shows how it
went; otherwise the button gets a mark (`✓` or `!`) and its tooltip says it.

### The mark on the button

With **Mark the button on pages Downtify already has** turned on in the
settings, the button carries a `✓` on the page of an artist you follow, a
playlist you watch, and an album or song that is in your library in full; the
tooltip says which. It is off unless you turn it on, because it changes what
the extension may see and send:

- The browser asks you to let the extension see `open.spotify.com` and
  `music.youtube.com`. Without that, an extension only learns a tab's address
  when you click its button.
- For each artist, album, song or playlist page of the two sites you open,
  the extension asks your Downtify server (and no one else) whether it has
  it. To answer, Downtify may look the page up at Spotify or YouTube Music,
  as it does for a link you paste. Nothing is changed by asking, and an
  answer is kept for 5 minutes.

Turning it off takes the marks away and gives the site access back.

### Keyboard shortcut

`Alt+Shift+D` does the same as a click on the button, unless something else
in your browser already has that combination. The settings show the shortcut
in use; **Change shortcut** opens the browser's own page for extension
shortcuts.

## Languages, light and dark

Both follow the browser unless you choose otherwise under **Appearance** in
the settings.

- **Language.** The popup, the settings page, the menu entry and the
  tooltips are in the browser's language when it is one of Downtify's:
  Bulgarian, Chinese (Simplified and Traditional), English, French, German,
  Greek, Hungarian, Korean, Portuguese (Brazil), Russian, Spanish and Turkish.
  A regional variant gets its language (`de-AT` reads German); any other
  language gets English. **Language** in the settings picks one of them
  instead; the list is Downtify's own, each language under its own name. The
  extension's name and description in the browser's lists of extensions stay
  in the browser's language, which no extension can change. This page quotes
  the English texts.
- **Light or dark.** Left on **As the browser or the system**, both pages
  follow what the browser reports (`prefers-color-scheme`): the system's
  light or dark mode, or the browser's own setting for how websites appear.
  **Theme** in the settings fixes **Light** or **Dark**.

To add a language, copy `_locales/en/messages.json` into a folder named as
browsers name the language (`nl`, `pt_PT`), translate each `message` (the
`description` lines are notes for you and can go), keep the `$1` and `$2`
where they are needed and set `langCode` to the language's code (`nl`,
`pt-PT`). Add the language to `LANGUAGES` in `lib.js` and to the list in
`tests/locales.test.js`; `node --test tests/` then checks that no text is
missing.

## Install

A Chromium browser loads this folder as it is: open the extensions page, turn
on **Developer mode**, choose **Load unpacked** and pick the folder with
`manifest.json` in it. The browser remembers an unpacked extension by its
folder. If you move the folder, load it again and enter the settings once
more. Firefox needs its package from below.

There is a package for each kind of browser, named after it. `node pack.mjs`
writes them into `dist/`, without the tests, and removes the packages of other
versions from there:

```bash
node pack.mjs
```

| Browser | Package | How to install it |
| ------- | ------- | ----------------- |
| Vivaldi, and other Chromium browsers that take a `.crx` from outside a store | `downtify-link-<version>-vivaldi.crx` | Open the extensions page (`vivaldi://extensions`), turn on **Developer mode** and drag the file onto the page. The browser copies it into its profile. |
| Google Chrome, and any other Chromium browser | `downtify-link-<version>-chrome.zip` | Chrome only takes a `.crx` from its own store. Unzip the file to a folder you keep, open `chrome://extensions`, turn on **Developer mode** and choose **Load unpacked**. The same zip is what the Chrome Web Store takes as an upload. |
| Firefox 128 and later | `downtify-link-<version>-firefox.zip` | Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick the zip. It stays until Firefox closes. See [Firefox](#firefox). |

Packing needs Node.js and `zip`. The `.crx` is made by a Chromium browser's
own packer, in a profile of its own: Vivaldi on a Mac unless
`BROWSER=/path/to/binary node pack.mjs` names another. Where there is no such
browser, the two zips are written and the `.crx` is left out.

Then, in any browser:

1. Open the extension's settings (its **Details** → **Extension options**, or
   click the button and then **Settings**). Enter the address you open
   Downtify with in this browser, such as `http://192.168.1.20:8000`, click
   **Save** and allow access to that address when the browser asks.
2. Be signed in to Downtify in the same browser. **Connection** on the
   settings page shows `Ready, signed in as …` when everything fits.

The `.crx` is signed with `dist/key.pem`, which the first run makes. Keep that
file and keep it private: the key decides the extension's id. To update, raise
`version` in `manifest.json`, pack again and drag the new `.crx` onto the
extensions page. Signed with the same key, it replaces the installed extension
and keeps its settings. A browser installs a package over one with a lower
version only, never over a higher one.

To the browser, a packed and an unpacked copy are two extensions with their
own settings. Remove the one you don't use, or you get two buttons.

### One code base, three packages

Nothing in the code is written for one browser only, so there are no
per-browser folders. What a browser needs differently is three lines of its
manifest, and `packaging.mjs` makes them when packing: Firefox gets an add-on
id (`downtify-link@downtify`) and its background part as a script, where a
Chromium browser has a service worker and a line naming the oldest Chrome
that will do.

### Firefox

The Firefox package was checked in Firefox 161 with a profile as Firefox
makes it (Total Cookie Protection on): Firefox sends the Downtify sign-in
along with the extension's request and lets the extension take off the
`Origin` header, so everything under
[How it reaches Downtify](#how-it-reaches-downtify) holds there too. When you
click **Save**, Firefox asks in a small panel at the address bar whether the
add-on may access the Downtify address; choose **Allow**. It asks the same way
for the two music sites when you turn on the mark on the button.

A release Firefox keeps only add-ons Mozilla has signed; an unsigned one can
be loaded as a temporary add-on, as in the table. For a lasting install, have
it signed at addons.mozilla.org with your own account ("On your own", which
keeps it off the public listing). Mozilla asks every new add-on to state what
data it sends where (`browser_specific_settings.gecko.data_collection_permissions`
in the manifest). `pack.mjs` leaves that statement to whoever submits it: the
extension sends the address of an artist, album, song or playlist page, and
any extra headers you set, to the Downtify address you entered, and nothing
anywhere else. `GECKO_ID=name@domain node pack.mjs` packs it under another
add-on id.

## Settings

- **Connection**: where your Downtify is, and whether the button gets through
  to it. **Save** keeps the address and the extra headers.
  - **Downtify address**: the address you open Downtify with in this
    browser. Saving asks the browser for permission to reach that one
    server.
  - **Extra request headers (optional)**, folded away until you open it or
    have some: names and values of your choice, sent with every request to
    that address and nowhere else. They are for a proxy in front of Downtify
    that wants its own sign-in before it lets a request through. **Add a
    header** adds an empty row; a **Preset** button fills in the names a known
    proxy takes, for you to add the values. Values are shown as dots unless
    **Show values** is on.
    - **Preset: Pangolin** adds `P-Access-Token-Id` and `P-Access-Token`. In
      Pangolin, make a shareable link for the Downtify resource and enter the
      access token ID and the access token it shows. These are Pangolin's
      default names; if your Pangolin was set up with other names, change them
      in the rows.
    - **Preset: Cloudflare Access** adds `CF-Access-Client-Id` and
      `CF-Access-Client-Secret`, for a service token of Cloudflare Access.
    - **Preset: Authorization** adds `Authorization`, for a proxy with HTTP
      basic sign-in (`Basic …`). Downtify itself reads
      `Authorization: Bearer …` as a paired app's key, so a bearer token for a
      proxy only works when the proxy keeps it to itself.
    - A name may hold letters, digits and hyphens. Headers the browser sets
      itself are refused when you save, because a browser would silently leave
      them out: `Cookie`, `Origin`, `Referer`, `Host`, `Content-Type`,
      everything starting with `Sec-` or `Proxy-`, and a few more.
    - The headers are kept in the browser's profile with the extension's other
      settings, not encrypted, like the browser's own cookies. A token in them
      lets through the proxy; it is no Downtify sign-in.
  - The line above **Save** says whether Downtify answers at the address and
    whether this browser is signed in there. `Something else answers at …`
    means a proxy's sign-in page or a redirect came back in place of
    Downtify: sign in at the proxy in this browser, or add its access token
    as extra headers, which unfold when that happens. **Check again** asks
    anew, and **Open Downtify** opens it in a tab.
- **What a click does**, kept as you change it, without **Save**:
  - **Follow artists for new releases only**: leaves out what an artist has
    released so far. The popup can change it for each artist.
  - **Check followed artists and watched playlists**: how often, for watches
    added from here on. The choices are those of Downtify's Monitor page,
    from every 15 minutes to every month.
  - **On a playlist's page**: **Ask each time**, **Download its songs once**
    or **Watch it**.
  - **Ask before the button acts**: the popup then says what it is about to
    do and waits for your click. A link sent from the right-click menu is not
    asked about again, except a playlist that is still to be decided.
  - **Mark the button on pages Downtify already has**: see
    [The mark on the button](#the-mark-on-the-button).
  - **Keyboard shortcut**: the one in use, and a way to change it.
- **Appearance**: **Language** and **Theme**, see
  [Languages, light and dark](#languages-light-and-dark).
- **What the button does**: what a click does on which page, and what is sent
  where. The popup links here from a page the button has no use for.
- The line at the bottom names the extension's version and links to the
  [Downtify project on GitHub](https://github.com/henriquesebastiao/downtify).

## How it reaches Downtify

It has no password or key of its own, and none is entered into it. It sends
its requests with the Downtify sign-in your browser already has (the session
cookie), because Downtify lets only a signed-in browser add a watch; a paired
app's key may not. So the browser must be signed in to Downtify under the same
address the settings name, and the button acts as that user.

Downtify also refuses a signed-in browser's request that comes from another
site, which it tells by the `Origin` header, and a browser puts
`chrome-extension://…` (Firefox: `moz-extension://…`) there for an extension.
So the extension keeps one rule that takes that header off its own requests
to the Downtify address (`headerRule` in `lib.js`). The rule covers nothing
else: no other site, no other extension, no other address.

The permission it asks for on **Save** names the server without its port
(`http://192.168.1.20/*` for `http://192.168.1.20:8000`). Firefox takes no
port in such a permission: it accepts one, reports the permission as given,
and then lets no request through. The extension still only ever sends to the
full address you entered, and the header rule is for that address with its
port.

Behind a proxy with its own sign-in, the extra headers get the request
through the proxy, and the cookie then signs it in to Downtify as before. A
request the proxy turns away comes back as a redirect or as a sign-in page;
the extension does not follow redirects (so the extra headers never travel to
another address) and takes neither for an answer from Downtify.

What it asks Downtify for:

| When | Requests |
| ---- | -------- |
| Following an artist, watching a playlist | `POST /api/monitor/playlists` with the link, the interval and, for an artist, `new_only`. An artist is looked for first (next row) |
| The watch that is already there | `GET /api/monitor/playlists`. For an artist also `GET /api/artists/top_songs/url`, which says who the page's artist is, and `GET /api/auth/status` where the list holds other users' watches too (an admin's): only the account's own count |
| **New releases only**, **Check** | `PATCH /api/monitor/playlists/<id>` |
| **Unfollow**, **Stop watching** | `DELETE /api/monitor/playlists/<id>` |
| Downloading an album or a song | `GET /api/url/resolve` for the songs, then `POST /api/download/batch` with `skip_if_in_library` |
| Downloading a playlist | The same two, the songs sent with the playlist's link, as Downtify's own page sends them: it gets its folder and list file |
| The progress | `GET /api/queue`, every 1.5 seconds while the popup shows a download |
| The mark on the button | The watch that is already there, as above, or `GET /api/url/resolve` and `POST /api/library/lookup` |
| **Connection** on the settings page | `GET /api/auth/status` |

Which pages and links count:

| Site | Artist | Album | Song | Playlist |
| ---- | ------ | ----- | ---- | -------- |
| Spotify | `/artist/<id>` and its sub-pages | `/album/<id>` | `/track/<id>` | `/playlist/<id>` |
| YouTube Music | `/channel/UC…`, and `/@name` with its sub-pages | `/browse/MPREb_…` and `/playlist?list=OLAK5uy_…` | `/watch?v=…`, the song that plays, whatever list it plays from | `/playlist?list=…` and `/browse/VL…`, but no radio mix (`RD…`) |

Spotify addresses count with or without `/intl-xx`.

Downtify keeps an artist under one YouTube Music channel id and tells
artists apart by nothing else: `POST /api/monitor/playlists` refuses only a
channel it has already. An artist has more pages than that one: their Spotify
page (followed through the YouTube Music artist of the same name), and often
a second YouTube Music channel, the one their handle (`/@name`) leads to. A
click there would follow the artist once more.

So an artist is looked for before they are followed, and the same look
decides the mark. The page they were followed from and their channel's own
are found by the watch itself. On any other artist page the extension asks
Downtify who the artist is (`GET /api/artists/top_songs/url`, only while at
least one artist is followed) and takes them for followed when the channel,
or failing that the name, is that of a watch. That is the rule of Downtify's
own pages (`findWatch` in `frontend/src/lib/watchMatch.js`), with its limits:

- An artist with the same name as one you follow counts as that one. Their
  link pasted on the Monitor page follows them all the same.
- Where the two sites write an artist's name differently, the Spotify page is
  not recognised and the server decides by the channel: it refuses, and the
  popup says the artist is followed already, without the options, or it
  follows them once more.

## Files

- `lib.js`: everything that needs no browser: reading the page address, the
  settings and their defaults, the extra headers and their presets, the
  request bodies, what the popup shows.
- `_locales/<language>/messages.json`: every text, one file per language;
  `i18n.js` looks them up, in the browser's language or the one chosen, and
  fills them into the pages (`data-i18n`). It also sets the theme.
- `theme.css`, `early.js`: the colours, light and dark, and the few lines
  that put a chosen theme in place before a page is painted.
- `downtify.js`: the requests to Downtify.
- `access.js`: the saved settings, the permissions, the header rule.
- `popup.html`, `popup.js`: the button's popup. Opening it is the action.
- `options.html`, `options.js`: the settings page.
- `background.js`, `tasks.js`: what happens away from the popup: the menu
  entry on links and the mark on the button. `background.js` only listens
  for the browser's events.
- `icons/`: Downtify's own round icon.
- `pack.mjs`: packs these into `dist/` (see [Install](#install));
  `packaging.mjs` holds what differs between the packages.

## Tests

```bash
node --test tests/
```

runs the offline tests of `lib.js`, `downtify.js`, `packaging.mjs` and the
message files (every language has every text, with the same placeholders,
and the languages to choose from are Downtify's). They need Node.js and
nothing installed; `make test` in the repository runs them with the rest.

```bash
node browser_check/run.mjs
```

```bash
node browser_check/run.mjs firefox
```

check the whole extension in a real browser, Vivaldi or Firefox: a stand-in
server with Downtify's sign-in rules is started (and, for some steps, a
proxy's in front of it), then a throwaway browser profile without a window,
and the popup and the settings page are taken through their states: follow,
change and unfollow, the downloads and their progress, the playlist question,
every setting, another language, light and dark. Neither your own browser
profile nor a real Downtify is touched, a browser of yours that is open is
left alone, and no page of Spotify or YouTube Music is opened. A run takes a
few minutes.

- The check expects the texts of the language the browser speaks. A second
  word asks for a language: `node browser_check/run.mjs chromium ko`. Firefox
  only speaks the languages it has installed.
- `CHECK_PICTURES=/some/folder` keeps pictures of the settings page and of
  the popup in several of its states, dark and light (Firefox only; a Vivaldi
  without a window takes none).
- The check looks for Vivaldi or Firefox where a Mac has them.
  `BROWSER=/path/to/binary` names another browser of the same kind, or the
  same one elsewhere. A Chromium browser must still take `--load-extension`,
  which Google Chrome 137 and later don't.
- In Firefox the check answers the real questions about site access that
  **Save** and the mark on the button raise. A Chromium browser without a
  window can't show them, so its test copy is allowed the stand-in's address
  and the two music sites beforehand.
- The popup is opened as a page that is told which tab it is over, and the
  menu entry and the mark are driven by calling what the background part
  calls. A click on the real toolbar button, the real right-click menu and
  the keyboard shortcut are the browser's own doing and are not part of the
  check.
- `CHECK_DEBUG=1` prints where a failed step failed and the last requests
  the stand-in saw.
