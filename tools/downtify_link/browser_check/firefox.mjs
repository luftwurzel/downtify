// The browser check's way into Firefox: a throwaway profile without a
// window, the test copy installed as a temporary add-on, and the tabs
// driven over Marionette, Firefox's own remote control (a plain socket;
// no geckodriver or web-ext needed).
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

import { firefoxManifest } from '../packaging.mjs'

export const DEFAULT_BINARY = '/Applications/Firefox.app/Contents/MacOS/firefox'
const MARIONETTE_PORT = 9378

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// A profile that behaves like a fresh one of yours: Marionette's own
// "recommended" test settings stay off, since they loosen what this check
// is about (cookies, tracking protection). Only what phones home or opens
// first-run pages is switched off.
const PREFERENCES = {
  'marionette.port': MARIONETTE_PORT,
  'remote.prefs.recommended': false,
  'browser.shell.checkDefaultBrowser': false,
  'browser.aboutwelcome.enabled': false,
  'browser.startup.page': 0,
  'browser.startup.homepage_override.mstone': 'ignore',
  'startup.homepage_welcome_url': 'about:blank',
  'startup.homepage_welcome_url.additional': '',
  'datareporting.policy.dataSubmissionEnabled': false,
  'datareporting.healthreport.uploadEnabled': false,
  'toolkit.telemetry.reportingpolicy.firstRun': false,
  'app.update.auto': false,
  'app.normandy.enabled': false,
  'extensions.update.enabled': false,
  'network.captive-portal-service.enabled': false,
  'network.connectivity-service.enabled': false,
}

/** One Marionette connection: `send(command, parameters)` → its result. */
function marionette(socket) {
  let buffer = Buffer.alloc(0)
  let last = 0
  const waiting = new Map()
  let greeted
  const greeting = new Promise((resolve) => (greeted = resolve))
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk])
    // Each message is "<length>:<json>".
    for (;;) {
      const colon = buffer.indexOf(0x3a)
      if (colon < 0) return
      const end = colon + 1 + Number(buffer.subarray(0, colon).toString())
      if (buffer.length < end) return
      const message = JSON.parse(buffer.subarray(colon + 1, end).toString())
      buffer = buffer.subarray(end)
      if (!Array.isArray(message)) {
        greeted(message)
        continue
      }
      const [, id, error, result] = message
      waiting.get(id)?.(error, result)
      waiting.delete(id)
    }
  })
  const send = (command, parameters = {}) =>
    new Promise((resolve, reject) => {
      const id = ++last
      const timer = setTimeout(
        () => reject(new Error(`Firefox did not answer ${command}`)),
        60000
      )
      waiting.set(id, (error, result) => {
        clearTimeout(timer)
        if (error) reject(new Error(error.message || error.error))
        else resolve(result)
      })
      const text = JSON.stringify([0, id, command, parameters])
      socket.write(`${Buffer.byteLength(text)}:${text}`)
    })
  return { greeting, send }
}

async function connect(binary) {
  for (let tries = 0; tries < 120; tries++) {
    await sleep(500)
    try {
      const socket = await new Promise((resolve, reject) => {
        const made = net.connect(MARIONETTE_PORT, '127.0.0.1')
        made.once('connect', () => resolve(made))
        made.once('error', reject)
      })
      return socket
    } catch {
      // Not up yet.
    }
  }
  throw new Error(`${binary} did not open its Marionette port`)
}

/**
 * Starts Firefox with the extension in *copy* (whose manifest it turns
 * into the Firefox one). Gives the same as chromium.mjs: `{label, pages,
 * originScheme, open, allow, stop}`. Unlike there, the extension is not
 * allowed any address beforehand: Save on its settings page asks, and
 * `allow()` answers Firefox's question like a click on "Allow" would.
 * `open(url, {front: true})` loads the page into the tab in front, the
 * only one that takes a real click or gives a `.picture()`.
 */
export async function start({ binary = DEFAULT_BINARY, work, copy, language }) {
  const manifestFile = path.join(copy, 'manifest.json')
  const manifest = firefoxManifest(
    JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  )
  fs.writeFileSync(manifestFile, JSON.stringify(manifest))

  const profile = path.join(work, 'profile')
  fs.mkdirSync(profile)
  const preferences = {
    ...PREFERENCES,
    // The interface language, where one is asked for. Firefox only takes
    // one it has the texts for: its own, or a language pack's.
    ...(language ? { 'intl.locale.requested': language } : {}),
  }
  fs.writeFileSync(
    path.join(profile, 'user.js'),
    Object.entries(preferences)
      .map(
        ([name, value]) =>
          `user_pref(${JSON.stringify(name)}, ${JSON.stringify(value)});\n`
      )
      .join('')
  )
  // Its own instance and profile: a Firefox of yours that is open is left
  // alone. The variable lets the check ask this one instance, and no
  // other, for what only Firefox itself knows (the add-on's page address).
  const browser = spawn(
    binary,
    [
      '--headless',
      '--marionette',
      '--no-remote',
      '--new-instance',
      '--profile',
      profile,
    ],
    {
      stdio: 'ignore',
      env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
    }
  )
  let socket
  async function stop() {
    socket?.destroy()
    browser.kill('SIGTERM')
    await sleep(1000)
    browser.kill('SIGKILL')
  }

  try {
    socket = await connect(binary)
    const { greeting, send } = marionette(socket)
    await greeting
    const session = await send('WebDriver:NewSession', {})
    const script = async (text, args = []) =>
      (await send('WebDriver:ExecuteScript', { script: text, args })).value

    /** Runs *text* (a function body) with Firefox's own privileges. */
    async function chrome(text, args = []) {
      await send('Marionette:SetContext', { value: 'chrome' })
      try {
        return await script(text, args)
      } finally {
        await send('Marionette:SetContext', { value: 'content' })
      }
    }

    const { value: addonId } = await send('Addon:Install', {
      path: copy,
      temporary: true,
    })
    const host = await chrome(
      'return WebExtensionPolicy.getByID(arguments[0]).mozExtensionHostname',
      [addonId]
    )

    const front = (await send('WebDriver:GetWindowHandle')).value

    async function open(url, { front: inFront = false } = {}) {
      let handle = front
      if (!inFront) {
        // Three things Firefox without a window is particular about: a
        // new tab must be asked for from the tab in front (from another
        // one the tab is made, but the answer never comes); the handle
        // NewWindow answers with is that tab's, not the new one's, so the
        // new one is looked up; and nothing may be brought to the front,
        // since a switch that asks for the focus is never answered either.
        await send('WebDriver:SwitchToWindow', { handle: front, focus: false })
        const before = await send('WebDriver:GetWindowHandles')
        await send('WebDriver:NewWindow', { type: 'tab', focus: false })
        const after = await send('WebDriver:GetWindowHandles')
        handle = after.find((other) => !before.includes(other))
      }
      const here = { handle, focus: false }
      await send('WebDriver:SwitchToWindow', here)
      await send('WebDriver:Navigate', { url })
      await sleep(1000)
      const evaluate = async (expression) => {
        await send('WebDriver:SwitchToWindow', here)
        return script(`return (${expression})`)
      }
      // A click as a person makes it, which is what Firefox wants before
      // it lets a page ask for a permission. Only the tab in front can be
      // clicked in.
      evaluate.click = async (selector) => {
        await send('WebDriver:SwitchToWindow', here)
        const found = await send('WebDriver:FindElement', {
          using: 'css selector',
          value: selector,
        })
        await send('WebDriver:ElementClick', {
          id: Object.values(found.value)[0],
        })
      }
      /** Has pages see a browser set to 'dark' or 'light'. */
      evaluate.scheme = (value) =>
        chrome(
          `Services.prefs.setIntPref(
            'layout.css.prefers-color-scheme.content-override',
            arguments[0]
          )`,
          [value === 'dark' ? 0 : 1]
        )
      /** The whole page as a PNG. Only the tab in front is painted. */
      evaluate.picture = async () => {
        await send('WebDriver:SwitchToWindow', here)
        const taken = await send('WebDriver:TakeScreenshot', { full: true })
        return Buffer.from(taken.value, 'base64')
      }
      return evaluate
    }

    /**
     * Answers the question Firefox asks when the extension wants access
     * to a site, as a click on "Allow" would. Says whether there was one.
     */
    async function allow() {
      for (let tries = 0; tries < 20; tries++) {
        const answered = await chrome(`
          const win = Services.wm.getMostRecentWindow('navigator:browser')
          const asked = win.PopupNotifications.getNotification(
            'addon-webext-permissions',
            win.gBrowser.selectedBrowser
          )
          if (!asked) return false
          const shown = win.PopupNotifications.panel.firstElementChild
          if (shown?.button) shown.button.click()
          else asked.mainAction.callback({})
          return true
        `)
        if (answered) return true
        await sleep(250)
      }
      return false
    }

    const { capabilities } = session
    return {
      label: `Firefox/${capabilities.browserVersion}`,
      pages: `moz-extension://${host}`,
      originScheme: 'moz-extension',
      open,
      allow,
      stop,
    }
  } catch (error) {
    await stop()
    throw error
  }
}
