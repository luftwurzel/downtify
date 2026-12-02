// What differs between the packages pack.mjs writes. Kept apart from it so
// the tests can check it without packing anything.
//
// There is one code base for every browser: nothing in it is written for
// one of them only. What a browser needs differently is in its manifest,
// and that difference is made here.

/** The name every package starts with. */
export const PACKAGE_NAME = 'downtify-link'

/**
 * The packages, each named after the browsers it is for:
 * `{id, browsers, label, extension}`. `label` is the part of the file
 * name that says so.
 */
export const PACKAGES = [
  {
    id: 'crx',
    // And any other Chromium browser that takes a .crx from outside a
    // store; Vivaldi is the one it was tried in.
    browsers: 'Vivaldi',
    label: 'vivaldi',
    extension: 'crx',
  },
  {
    id: 'chrome',
    // And any other Chromium browser, loaded unpacked.
    browsers: 'Google Chrome',
    label: 'chrome',
    extension: 'zip',
  },
  {
    id: 'firefox',
    browsers: 'Firefox',
    label: 'firefox',
    extension: 'zip',
  },
]

/** A package's file name: `downtify-link-1.0.0-firefox.zip`. */
export function packageFile(id, version) {
  const { label, extension } = PACKAGES.find((item) => item.id === id)
  return `${PACKAGE_NAME}-${version}-${label}.${extension}`
}

/** The files a browser needs; tests and scripts stay out of a package. */
export const PACKAGED_FILES = [
  'manifest.json',
  '_locales',
  'theme.css',
  'early.js',
  'i18n.js',
  'lib.js',
  'downtify.js',
  'access.js',
  'tasks.js',
  'background.js',
  'popup.html',
  'popup.js',
  'options.html',
  'options.js',
  'icons',
]

/**
 * The id Firefox knows the add-on by. Like the key of a .crx it decides
 * whether a later package replaces the installed one, so keep it.
 */
export const GECKO_ID = 'downtify-link@downtify'

// The first Firefox that asks for site access when you click Save
// (`optional_host_permissions`) instead of wanting it at install time.
export const GECKO_MIN_VERSION = '128.0'

/**
 * The manifest for Firefox: the same extension, with the id Firefox wants
 * in place of what only Chromium reads. Its background part is the same
 * file, started as a script: Firefox has no service workers for
 * extensions.
 */
export function firefoxManifest(manifest, id = GECKO_ID) {
  const {
    minimum_chrome_version: _chromiumOnly,
    background,
    ...shared
  } = manifest
  const { service_worker: script, ...kept } = background || {}
  return {
    ...shared,
    ...(script ? { background: { scripts: [script], ...kept } } : {}),
    browser_specific_settings: {
      gecko: { id, strict_min_version: GECKO_MIN_VERSION },
    },
  }
}
