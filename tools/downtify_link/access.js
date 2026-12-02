// Downtify Link: the browser side of reaching Downtify.
import {
  headerRule,
  HEADER_RULE_ID,
  MUSIC_SITES,
  originPattern,
} from './lib.js'

/**
 * The saved settings, `{}` before anything was saved: `{downtify_url,
 * headers: [{name, value}]}`, which `serverFrom` in lib.js turns into
 * where and how to reach Downtify, and how the button behaves and looks
 * (`language`, `theme`, `follow_new_only`, `follow_interval`,
 * `playlist_action`, `confirm`, `show_state`), which `preferences` there
 * reads.
 */
export async function savedSettings() {
  const { settings } = await chrome.storage.local.get('settings')
  return settings || {}
}

/** Whether the browser lets this extension reach *base*. */
export function mayReach(base) {
  return chrome.permissions.contains({ origins: [originPattern(base)] })
}

/**
 * Whether the browser tells this extension the address of a tab on
 * Spotify or YouTube Music without a click on the button: what the mark
 * on the button needs (see tasks.js).
 */
export function maySeeMusicTabs() {
  return chrome.permissions.contains({ origins: MUSIC_SITES })
}

// The save under way on this page, for the next one to wait for.
let saving = Promise.resolve()

/**
 * Keep *changes* with the saved settings. Everything else stays as it
 * is, so the address and the preferences never overwrite each other.
 * Saves go one after the other: each reads what is saved and writes it
 * back with its changes, and two at once would each write back what the
 * other had just changed.
 */
export function saveSettings(changes) {
  const saved = saving.then(async () => {
    const settings = { ...(await savedSettings()), ...changes }
    await chrome.storage.local.set({ settings })
    return settings
  })
  // A save that failed does not hold up the ones after it.
  saving = saved.catch(() => {})
  return saved
}

/**
 * Put the header rule for *base* in place (see `headerRule` in lib.js).
 * It is kept by the browser, so this only replaces it; calling it before
 * each use means a changed address can never leave a stale rule behind.
 */
export function allowChanges(base) {
  const extensionHost = new URL(chrome.runtime.getURL('/')).hostname
  return chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [HEADER_RULE_ID],
    addRules: [headerRule(base, extensionHost)],
  })
}
