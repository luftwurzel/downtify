---
icon: lucide/mouse-pointer-click
---

# Downtify Link

Following an artist you just found, or getting the album you are looking at, means copying its link, switching to Downtify and pasting it there. **Downtify Link** is an optional browser extension that does it from the page itself: open an artist, album, song or playlist in the Spotify web player (`open.spotify.com`) or in YouTube Music (`music.youtube.com`), click the button, and your Downtify server follows the artist or downloads what the page shows.

It runs in Chromium browsers and in Firefox 128 and later (it was tried in Vivaldi and in Firefox), and it works with the Downtify sign-in your browser already has. Nothing has to be turned on in Downtify for it.

## What a click does

| Page | What happens | What the popup then offers |
| ---- | ------------ | -------------------------- |
| An artist | Downtify follows the artist, as if you had pasted the link on the [Monitor](playlist-monitor.md) page: albums, singles and EPs, checked every 6 hours. | **New releases only**, **Check** (how often) and **Unfollow**, plus **Open Monitor**. |
| An album | Downtify downloads the album. Songs your library already has are left out. | How far the download is: a bar, the songs done and the ones that failed, and **Open queue**. |
| A song | Downtify downloads the song, unless your library already has it. | The same. |
| A playlist | The popup asks: **Download** gets its songs once, **Watch** has Downtify keep the playlist up to date. | After **Watch**: **Check** and **Stop watching**. After **Download**: the progress. |
| Anything else | Nothing happens and nothing is sent: a search, a podcast, another website. | A link to **What the button does** on the extension's settings page. |

- **New releases only** and **Check** change the watch in Downtify itself; they are the options of its Monitor page. An artist followed without **New releases only** starts downloading everything they have released at once. To never get that, turn on **Follow artists for new releases only** in the extension's settings first.
- **Unfollow** and **Stop watching** end the watch and delete nothing. The popup then offers **Follow again** or **Watch again**.
- An artist or playlist that Downtify already follows or watches is not added twice: the popup says so and shows the same options.
- The progress is read from Downtify's [queue](download-queue.md) while the popup is open. Closing the popup changes nothing about the download.

### On a link, with a right-click

**Send to Downtify** in the menu of a link to an artist, album, song or playlist on the two sites does the same without opening the page. Where the browser lets an extension open its popup from there, the popup shows how it went. Otherwise the button gets a mark (`✓` or `!`) and its tooltip says it.

### The mark on the button

With **Mark the button on pages Downtify already has** turned on in the extension's settings, the button carries a `✓` on the page of an artist you follow, a playlist you watch, and an album or song that is in your library in full. It is off unless you turn it on, because it changes what the extension may see and send:

- The browser asks you to let the extension see `open.spotify.com` and `music.youtube.com`. Without that, an extension only learns a tab's address when you click its button.
- For each artist, album, song or playlist page of the two sites you open, the extension asks your Downtify server, and no one else, whether it has it. To answer, Downtify may look the page up at Spotify or YouTube Music, as it does for a link you paste. Asking changes nothing, and an answer is kept for 5 minutes.

Turning it off takes the marks away and gives the site access back.

### Keyboard shortcut

`Alt+Shift+D` does the same as a click on the button, unless something else in your browser already has that combination. The extension's settings show the shortcut in use, and **Change shortcut** opens the browser's own page for extension shortcuts.

## Set it up

The extension is in the Downtify repository, in the folder [`tools/downtify_link`](https://github.com/henriquesebastiao/downtify/tree/main/tools/downtify_link). Download the repository (**Code → Download ZIP** on GitHub) or clone it, and keep that folder somewhere it can stay.

1. Load it into the browser:
    - **A Chromium browser** (Vivaldi, Brave, Edge, Chromium, Chrome): open the extensions page, turn on **Developer mode**, choose **Load unpacked** and pick the folder with `manifest.json` in it. The browser remembers the extension by its folder: if you move the folder, load it again.
    - **Firefox**: Firefox wants a manifest of its own, which the pack script writes. With [Node.js](https://nodejs.org/) installed, run `node pack.mjs` in the folder, then open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and pick `dist/downtify-link-<version>-firefox.zip`.
2. Open the extension's settings: click the button and then **Settings**. Enter the address you open Downtify with in this browser, such as `http://192.168.1.20:8000`, click **Save** and allow access to that address when the browser asks.
3. Be signed in to Downtify in the same browser. **Connection** on the settings page shows `Ready, signed in as …` when everything fits.

The button acts as the account that browser is signed in with: what it follows shows up among that user's watches, and what it downloads counts as theirs. An admin is shown everyone's watches in Downtify; the button goes only by the account's own.

::: info Firefox keeps an unsigned add-on only until it closes
A release Firefox keeps only add-ons Mozilla has signed. A temporary add-on is gone when Firefox closes, and its settings with it. For a lasting install, have the zip signed with your own account at addons.mozilla.org ("On your own", which keeps it off the public listing).
:::

`node pack.mjs` also writes a zip for Chromium browsers and, when it finds a Chromium browser to pack it with (Vivaldi on a Mac, or the one named with `BROWSER=/path/to/binary`), a `.crx` file to drag onto the extensions page. The folder's own `README.md` has the details.

## Settings

Everything is on the extension's settings page.

- **Connection**: the **Downtify address**, and under it whether your server answers there and this browser is signed in. **Save** keeps the address and the extra headers, **Check again** asks the server anew, and **Open Downtify** opens it in a tab.
    - **Extra request headers (optional)** is folded away until you open it or have some: see [Behind a proxy with its own sign-in](#behind-a-proxy-with-its-own-sign-in).
- **What a click does**, kept as you change it, without **Save**:
    - **Follow artists for new releases only** leaves out what an artist has released so far. The popup can change it for each artist.
    - **Check followed artists and watched playlists** sets how often, for watches added from here on. The choices are those of the Monitor page, from **Every 15 minutes** to **Every month**.
    - **On a playlist's page**: **Ask each time**, **Download its songs once**, or **Watch it: download now, and later what is added**.
    - **Ask before the button acts**: the popup then says what it is about to do and waits for your click.
    - **Mark the button on pages Downtify already has**: see [The mark on the button](#the-mark-on-the-button).
    - **Keyboard shortcut**: the one in use, and a way to change it.
- **Appearance**:
    - **Language**: the extension speaks the browser's language when it is one of [Downtify's own](internationalization.md), and English otherwise. Pick another one here; each is listed under its own name, as in Downtify.
    - **Theme**: **As the browser or the system**, **Light** or **Dark**.
- **What the button does** explains the table above in your language. The popup links to it from a page the button has no use for.

## Behind a proxy with its own sign-in

If a proxy in front of Downtify wants its own sign-in before it lets a request through (Pangolin, Cloudflare Access, a proxy with HTTP basic sign-in), the extension's requests stop there. **Connection** then says `Something else answers at …`.

Under **Extra request headers (optional)**, which unfolds when that happens, enter the names and values the proxy takes from a program. They are sent with every request to the Downtify address and nowhere else. **Add a header** adds an empty row, and a preset fills in the names for you to add the values:

| Preset | Headers | Where the values come from |
| ------ | ------- | -------------------------- |
| **Preset: Pangolin** | `P-Access-Token-Id`, `P-Access-Token` | A shareable link for the Downtify resource: its access token ID and access token. |
| **Preset: Cloudflare Access** | `CF-Access-Client-Id`, `CF-Access-Client-Secret` | A service token. |
| **Preset: Authorization** | `Authorization` | A proxy with HTTP basic sign-in (`Basic …`). |

- These headers get a request through the proxy. They don't sign it in to Downtify: that is still the browser's own sign-in.
- Downtify itself reads `Authorization: Bearer …` as a [paired app's](mobile-apps.md) key, so a bearer token for a proxy only works when the proxy keeps it to itself.
- Headers the browser sets itself (`Cookie`, `Origin`, `Referer`, `Host` and the like) are refused when you save, because the browser would silently leave them out.
- The values are kept in the browser's profile with the extension's other settings, not encrypted, like the browser's own cookies. They are shown as dots unless **Show values** is on.

## What it sends, and how it signs in

- **It sends only to your Downtify.** A click sends the address of the artist, album, song or playlist page to the Downtify address you entered, and to no one else. Without a click it sends nothing, unless you turned on the mark on the button.
- **It has no password and no key.** Its requests carry the Downtify sign-in your browser already has. Adding, changing or removing a watch is something Downtify lets only a signed-in browser do; a paired app's key is refused.
- **It takes one header off its own requests.** Downtify refuses a signed-in browser's request that comes from another site, which it tells by the `Origin` header, and a browser puts the extension's own address there. So the extension keeps one rule that removes `Origin` from its own requests to the Downtify address. The rule covers no other site, no other extension and no other address.
- **It never follows a redirect.** A proxy's sign-in page or redirect is not taken for an answer from Downtify, and the extra headers never travel to another address.

These are the requests it makes, all of them part of the [API](../api-reference.md) the web interface uses:

| When | Requests |
| ---- | -------- |
| Following an artist, watching a playlist | `POST /api/monitor/playlists`, for an artist after finding out whether they are followed already |
| Finding a watch that is already there | `GET /api/monitor/playlists`. For an artist also `GET /api/artists/top_songs/url`, which says who the page's artist is, and `GET /api/auth/status` where the list holds other users' watches too |
| **New releases only**, **Check** | `PATCH /api/monitor/playlists/<id>` |
| **Unfollow**, **Stop watching** | `DELETE /api/monitor/playlists/<id>` |
| Downloading an album, a song or a playlist | `GET /api/url/resolve`, then `POST /api/download/batch` |
| The progress | `GET /api/queue`, every 1.5 seconds while the popup shows a download |
| The mark on the button | Finding the watch, as above, or `GET /api/url/resolve` and `POST /api/library/lookup` |
| **Connection** on the settings page | `GET /api/auth/status` |

## Which pages count

| Site | Artist | Album | Song | Playlist |
| ---- | ------ | ----- | ---- | -------- |
| Spotify | `/artist/<id>` and its sub-pages | `/album/<id>` | `/track/<id>` | `/playlist/<id>` |
| YouTube Music | `/channel/UC…`, and `/@name` with its sub-pages | `/browse/MPREb_…` and `/playlist?list=OLAK5uy_…` | `/watch?v=…`: the song that plays | `/playlist?list=…` and `/browse/VL…`, but no radio mix |

Spotify addresses count with or without `/intl-xx`.

Downtify keeps an artist under one YouTube Music channel and tells artists apart by nothing else. An artist has more pages than that one: their Spotify page, and often a second YouTube Music channel, the one their `/@name` page leads to. So before the button follows an artist, and for the mark, the extension asks Downtify who the artist of the page is. It takes them for followed when their channel or their name is that of an artist you follow, which is how Downtify's own pages decide it. The popup then says they are followed already and offers the same options, and no artist is followed twice.

- An artist with the same name as one you follow counts as that one. To follow them too, paste their link on the [Monitor](playlist-monitor.md) page.
- Where Spotify and YouTube Music write an artist's name differently, the Spotify page is not recognised, and Downtify decides by the channel alone: it either refuses, and the popup says the artist is followed already, without the options, or it follows them once more.

## When something is in the way

| The popup or **Connection** says | What it means |
| -------------------------------- | ------------- |
| `Tell me where Downtify is` | No address is saved yet. Open **Settings** and enter it. |
| `Click Save and allow access to this address.` | The browser has not been allowed to reach the address. Click **Save** and choose **Allow**. |
| `Sign in to Downtify first` | This browser is not signed in to Downtify under that address. **Open Downtify** takes you there. |
| `Something else answers at this address` | A proxy's sign-in page or a redirect came back. Sign in at the proxy in this browser, or add its access token as [extra headers](#behind-a-proxy-with-its-own-sign-in). |
| `Can't reach Downtify` | No answer. Check that the server is on and the address is the one you open Downtify with. |
