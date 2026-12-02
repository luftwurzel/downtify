// Downtify Link: the part that runs without a page being open. It
// listens for what the browser reports and leaves the work to tasks.js:
// the entry in the menu of a link, and the mark on the button.
import { MENU_ID, markTab, sendLink, setUpMenu } from './tasks.js'

chrome.runtime.onInstalled.addListener(setUpMenu)
chrome.runtime.onStartup.addListener(setUpMenu)

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID) sendLink(info.linkUrl, tab)
})

// The menu entry is in the language of the settings.
chrome.storage.onChanged.addListener((changes, area) => {
  const { settings } = changes
  if (area !== 'local' || !settings) return
  if (settings.oldValue?.language !== settings.newValue?.language) setUpMenu()
})

// The mark on the button follows the tab. A tab's address is only told
// for Spotify and YouTube Music, and only after the settings asked the
// browser for that; markTab does nothing while the mark is switched off.
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.url || change.status === 'complete') markTab(tabId, tab.url)
})
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => null)
  if (tab) markTab(tabId, tab.url)
})
