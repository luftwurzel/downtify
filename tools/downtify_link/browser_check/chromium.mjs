// The browser check's way into a Chromium browser: a throwaway profile
// without a window, the test copy loaded with --load-extension, and each
// tab driven over the debugging port.
import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

import { MUSIC_SITES, originPattern } from '../lib.js'

export const DEFAULT_BINARY = '/Applications/Vivaldi.app/Contents/MacOS/Vivaldi'
const DEBUG_PORT = 9377

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Starts the browser with the extension in *copy* (whose manifest it
 * completes) allowed to reach *base*. Gives `{label, pages, originScheme,
 * open, allow, stop}`: `pages` is where the extension's own pages are,
 * `open(url)` opens a tab and returns a function that evaluates an
 * expression in it, with `.click(selector)` for a click as a person makes
 * it and `.scheme('dark')` for how the tab sees the browser. `allow()` is
 * for the browser's question about site access, which never comes here
 * (see below). There is no `.picture()` as in firefox.mjs: a Vivaldi
 * without a window never answers a request for one.
 */
export async function start({
  binary = DEFAULT_BINARY,
  work,
  copy,
  base,
  language,
}) {
  // Nobody can click "Allow" in a browser without a window, so the copy
  // is allowed in its manifest what the settings page would ask for: the
  // stand-in's address, and the two music sites the mark on the button
  // needs. A key gives it a known id.
  const publicKey = execFileSync('sh', [
    '-c',
    'openssl genrsa 2048 2>/dev/null | openssl rsa -pubout -outform DER 2>/dev/null',
  ])
  const extensionId = [
    ...crypto.createHash('sha256').update(publicKey).digest().subarray(0, 16),
  ]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .replace(/[0-9a-f]/g, (digit) =>
      String.fromCharCode(97 + parseInt(digit, 16))
    )
  const manifestFile = path.join(copy, 'manifest.json')
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
  manifest.key = publicKey.toString('base64')
  manifest.host_permissions = [originPattern(base), ...MUSIC_SITES]
  fs.writeFileSync(manifestFile, JSON.stringify(manifest))

  const browser = spawn(
    binary,
    [
      '--headless=new',
      `--user-data-dir=${path.join(work, 'profile')}`,
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--load-extension=${copy}`,
      '--disable-features=DisableLoadExtensionCommandLineSwitch',
      '--no-first-run',
      '--no-default-browser-check',
      // The interface language, where one is asked for.
      ...(language ? [`--lang=${language}`] : []),
      'about:blank',
    ],
    { stdio: 'ignore' }
  )

  async function version() {
    for (let tries = 0; tries < 60; tries++) {
      await sleep(500)
      try {
        const found = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`)
        return (await found.json()).Browser
      } catch {
        // Not up yet.
      }
    }
    throw new Error(`${binary} did not open its debugging port`)
  }

  // Tabs are opened over the HTTP endpoint and each one is driven over its
  // own connection with Runtime.evaluate: in a Vivaldi without a window,
  // Target.createTarget and the Page domain never answer.
  async function open(url) {
    const made = await fetch(
      `http://127.0.0.1:${DEBUG_PORT}/json/new?${encodeURIComponent(url)}`,
      { method: 'PUT' }
    )
    const target = await made.json()
    await sleep(2000)
    const socket = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.onopen = resolve
      socket.onerror = reject
    })
    let last = 0
    const waiting = new Map()
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data)
      waiting.get(message.id)?.(message)
      waiting.delete(message.id)
    }
    const command = (method, params) =>
      new Promise((resolve, reject) => {
        const id = ++last
        const timer = setTimeout(
          () => reject(new Error(`The browser did not answer ${method}`)),
          30000
        )
        waiting.set(id, (message) => {
          clearTimeout(timer)
          const failed =
            message.error?.message ||
            message.result?.exceptionDetails?.exception?.description ||
            message.result?.exceptionDetails?.text
          if (failed) reject(new Error(failed))
          else resolve(message.result)
        })
        socket.send(JSON.stringify({ id, method, params }))
      })
    const evaluate = async (expression) => {
      const { result } = await command('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
        // A click made here counts as yours, as Save needs it to.
        userGesture: true,
      })
      return result.value
    }
    evaluate.click = (selector) =>
      evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`)
    /** Has the tab see a browser set to 'dark' or 'light'. */
    evaluate.scheme = (value) =>
      command('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value }],
      })
    return evaluate
  }

  async function stop() {
    browser.kill('SIGTERM')
    await sleep(1000)
    browser.kill('SIGKILL')
  }

  try {
    return {
      label: await version(),
      pages: `chrome-extension://${extensionId}`,
      originScheme: 'chrome-extension',
      open,
      allow: async () => false,
      stop,
    }
  } catch (error) {
    await stop()
    throw error
  }
}
